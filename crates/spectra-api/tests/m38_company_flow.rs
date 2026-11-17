//! M38 Company Research routes against Postgres, as a viewer: the profile returns the same values
//! as the reference tests (statement, tie-outs, ratios with formulas, D-2 scorecard), a broken
//! statement shows its tie-out failure and difference, a stale company is flagged, a missing line
//! is null, a company with no data gets `no_fundamentals`, a company gone from EDGAR's ticker list
//! says so, and the peer table (listed or chosen by SIC industry) and valuation history work with
//! prices from the workspace dataset. Needs `DATABASE_URL`; without it the tests pass
//! without doing anything.

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use axum::Router;
use http_body_util::BodyExt;
use serde_json::Value;
use spectra_api::auth::{canonical, sign};
use spectra_api::{router, ApiConfig, Secret};
use spectra_core::fixed::Price;
use spectra_core::{Bar, Qty};
use spectra_data::dataset::{compute_dataset_id, SymbolTable};
use spectra_data::fundamentals::{FundamentalRecord, PointInTimeFundamentalsStore};
use spectra_data::{DataStore, Dataset, DatasetInfo};
use spectra_db::fundamentals::{record_load, NewLoad};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use tower::ServiceExt;
use uuid::Uuid;

const SECRET: &str = "test-secret-test-secret-test-secret!";
const DAY: i64 = 86_400_000_000_000;

async fn pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool =
        connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but the database is unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

/// Midnight UTC of a date, in ns.
fn date(y: i32, m: u32, d: u32) -> i64 {
    chrono::NaiveDate::from_ymd_opt(y, m, d)
        .unwrap()
        .and_hms_opt(0, 0, 0)
        .unwrap()
        .and_utc()
        .timestamp_nanos_opt()
        .unwrap()
}

fn fact(
    symbol: &str,
    period: &str,
    metric: &str,
    value: f64,
    known_at: i64,
    revision: u32,
) -> FundamentalRecord {
    FundamentalRecord {
        symbol: symbol.into(),
        period: period.into(),
        fiscal_year: period[..4].parse().unwrap(),
        fiscal_quarter: if period.ends_with("FY") { 0 } else { period[6..].parse().unwrap() },
        metric: metric.into(),
        value,
        currency: "USD".into(),
        publication_ts_ns: known_at,
        restatement_index: revision,
        filing_ref: format!("{symbol}-{period}-{metric}-{revision}"),
    }
}

/// The M37 reference statement: ties out, GM 50%, CR 1.5, QR 1.25, cover 15x, D/E 0.4, EPS 2.2.
fn reference(
    symbol: &str,
    period: &str,
    known_at: i64,
    skip: &[&str],
    set: &[(&str, f64)],
) -> Vec<FundamentalRecord> {
    [
        ("revenue", 50_000_000.0),
        ("gross_profit", 25_000_000.0),
        ("operating_expenses", 10_000_000.0),
        ("operating_income", 15_000_000.0),
        ("interest_expense", 1_000_000.0),
        ("net_income", 11_000_000.0),
        ("eps_diluted", 2.2),
        ("cash_and_equivalents", 15_000_000.0),
        ("current_assets", 30_000_000.0),
        ("inventory", 5_000_000.0),
        ("total_assets", 80_000_000.0),
        ("current_liabilities", 20_000_000.0),
        ("long_term_debt", 20_000_000.0),
        ("total_liabilities", 30_000_000.0),
        ("stockholders_equity", 50_000_000.0),
        ("operating_cash_flow", 14_000_000.0),
        ("capital_expenditures", 4_000_000.0),
    ]
    .iter()
    .filter(|(m, _)| !skip.contains(m))
    .map(|(m, v)| {
        let v = set.iter().find(|(s, _)| s == m).map_or(*v, |(_, v)| *v);
        fact(symbol, period, m, v, known_at, 0)
    })
    .collect()
}

/// P/E of REF at each month-end close in 2024, priced off FY2023 EPS 2.2.
const PES: [f64; 5] = [25.0, 12.0, 15.0, 18.0, 22.0];

struct Fixture {
    app: Router,
    pool: PgPool,
    dir: PathBuf,
    user: Uuid,
    ws: Uuid,
    /// Every REF fact, to rebuild the reference store in the test.
    ref_facts: Vec<FundamentalRecord>,
}

impl Fixture {
    async fn new(pool: PgPool) -> Self {
        let (ws, user) = (spectra_db::new_id(), spectra_db::new_id());
        spectra_db::identity::ensure_identity(&pool, Some(user), ws).await.unwrap();
        sqlx::query(
            "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'viewer') \
             ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = 'viewer'",
        )
        .bind(ws)
        .bind(user)
        .execute(&pool)
        .await
        .unwrap();

        // REF: FY2023 known 15 Feb 2024; Q1 2023 (gross margin 40%) and Q1 2024 (50%); cash in
        // Q1 2024 filed as 14M on 1 May and restated to 15M on 1 Jun 2024.
        let mut ref_facts = reference("REF", "2023-FY", date(2024, 2, 15), &[], &[]);
        ref_facts.extend(reference(
            "REF",
            "2023-Q1",
            date(2023, 5, 1),
            &[],
            &[("gross_profit", 20_000_000.0)],
        ));
        ref_facts.extend(reference(
            "REF",
            "2024-Q1",
            date(2024, 5, 1),
            &[],
            &[("cash_and_equivalents", 14_000_000.0)],
        ));
        ref_facts.push(fact("REF", "2024-Q1", "cash_and_equivalents", 15_000_000.0, date(2024, 6, 1), 1));
        let fix = Self::with_data(pool, ws, user, ref_facts.clone()).await;
        // BRK: total assets 250 above liabilities + equity.
        fix.load(
            "BRK",
            reference("BRK", "2024-Q1", date(2024, 5, 1), &[], &[("total_assets", 80_000_250.0)]),
        )
        .await;
        // OLD: last filed January 2023, no inventory line.
        fix.load("OLD", reference("OLD", "2022-Q3", date(2023, 1, 10), &["inventory"], &[])).await;
        // Company profiles: REF, BRK, NEW1 and NEW2 in SIC 3571; OLD (3572) has left EDGAR's
        // ticker list; FOO (3579) is alone in its industry.
        for (sym, sic) in [
            ("REF", "3571"),
            ("BRK", "3571"),
            ("NEW1", "3571"),
            ("NEW2", "3571"),
            ("OLD", "3572"),
            ("FOO", "3579"),
        ] {
            fix.profile(sym, sic).await;
        }
        spectra_db::fundamentals::mark_not_in_ticker_list(&fix.pool, fix.ws, "OLD").await.unwrap();
        Self { ref_facts, ..fix }
    }

    async fn profile(&self, symbol: &str, sic: &str) {
        let p = spectra_data::edgar::CompanyProfile {
            cik: 1000 + u64::from(symbol.as_bytes()[0]),
            name: format!("{symbol} Corp"),
            sic: Some(sic.into()),
            industry: Some("Electronic Computers".into()),
            sector: spectra_data::edgar::sic_sector(sic),
            exchanges: Some(vec!["Nasdaq".into()]),
            tickers: Some(vec![symbol.into()]),
        };
        spectra_db::fundamentals::upsert_company_profile(&self.pool, self.ws, symbol, &p).await.unwrap();
    }

    async fn with_data(pool: PgPool, ws: Uuid, user: Uuid, ref_facts: Vec<FundamentalRecord>) -> Self {
        let dir = std::env::temp_dir().join(format!("spectra-m38-{}", spectra_db::new_id().simple()));
        std::fs::create_dir_all(&dir).unwrap();
        // REF closes on the 20th of Feb to Jun 2024 at P/E 25, 12, 15, 18, 22 (x 2.2).
        let symbols = SymbolTable::from_symbols(["BRK", "REF"]);
        let inst = symbols.id("REF").unwrap();
        let mut bars: Vec<Bar> = PES
            .iter()
            .enumerate()
            .map(|(i, pe)| {
                let ts_ns = date(2024, 2 + u32::try_from(i).unwrap(), 20);
                let px = Price::from_f64(pe * 2.2).unwrap();
                Bar {
                    ts_ns,
                    known_at_ns: ts_ns,
                    instrument: inst,
                    open: px,
                    high: px,
                    low: px,
                    close: px,
                    volume: Qty::from_units(100).unwrap(),
                }
            })
            .collect();
        bars.sort_by_key(|b| (b.ts_ns, b.instrument));
        let dataset = Dataset {
            info: DatasetInfo {
                id: compute_dataset_id(&bars, &symbols),
                bars_sha256: spectra_core::bars_sha256(&bars),
                ..DatasetInfo::default()
            },
            quality: spectra_data::dataset::assess_quality(
                &bars,
                &symbols,
                &spectra_data::CsvOptions::default(),
            ),
            bars,
            symbols,
        };
        let byte_size = i64::try_from(spectra_data::datastore::encode_dataset(&dataset).len()).unwrap();
        let checksum = DataStore::new(dir.clone()).unwrap().put(&dataset).unwrap();
        spectra_db::datasets::register_version(
            &pool,
            &spectra_db::datasets::NewDatasetVersion {
                workspace_id: ws,
                dataset_name: "M38 prices",
                checksum: &checksum,
                row_count: i64::try_from(dataset.bars.len()).unwrap(),
                byte_size,
                quality_report: serde_json::json!({}),
                created_by: None,
                blob_sha256: None,
                source: None,
            },
        )
        .await
        .unwrap();
        let mut cfg = ApiConfig::new(Secret::new(SECRET));
        cfg.data_dir = Some(dir.clone());
        let fix = Self { app: router(cfg, Some(pool.clone())), pool, dir, user, ws, ref_facts: Vec::new() };
        fix.load("REF", ref_facts).await;
        fix
    }

    async fn load(&self, symbol: &str, records: Vec<FundamentalRecord>) {
        let mut store = PointInTimeFundamentalsStore::new();
        store.ingest(records);
        assert!(store.quarantined_records().is_empty());
        record_load(
            &self.pool,
            &NewLoad {
                workspace_id: self.ws,
                symbol,
                source: "edgar",
                version_id: &store.dataset_version_id(),
                accepted: store.records(),
                quarantined: store.quarantined_records(),
                job_id: None,
                created_by: None,
            },
        )
        .await
        .unwrap();
    }

    async fn get(&self, path: &str) -> (u16, Value) {
        let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
        let (user, ws, req_id) =
            (self.user.to_string(), self.ws.to_string(), spectra_db::new_id().to_string());
        let sig = sign(SECRET.as_bytes(), &canonical("GET", path, &ts, &user, &ws, &req_id, b""));
        let req = Request::builder()
            .method("GET")
            .uri(path)
            .header("X-Spectra-User", user)
            .header("X-Spectra-Workspace", ws)
            .header("X-Request-Id", req_id)
            .header("X-Spectra-Timestamp", ts)
            .header("X-Spectra-Signature", sig)
            .body(Body::empty())
            .unwrap();
        let resp = self.app.clone().oneshot(req).await.unwrap();
        let status = resp.status().as_u16();
        let bytes = resp.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }

    async fn clean_up(&self) {
        for table in ["dataset_versions", "datasets"] {
            let _ = sqlx::query(&format!("DELETE FROM {table} WHERE workspace_id = $1"))
                .bind(self.ws)
                .execute(&self.pool)
                .await;
        }
        let _ = sqlx::query("DELETE FROM workspaces WHERE id = $1").bind(self.ws).execute(&self.pool).await;
        let _ = sqlx::query("DELETE FROM users WHERE id = $1").bind(self.user).execute(&self.pool).await;
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn find<'a>(items: &'a Value, key: &str, value: &str) -> &'a Value {
    items
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i[key] == value)
        .unwrap_or_else(|| panic!("no {key}={value} in {items}"))
}

fn approx(v: &Value, want: f64) {
    let got = v.as_f64().unwrap_or_else(|| panic!("{v} is not a number"));
    assert!((got - want).abs() < 1e-9, "{got} != {want}");
}

#[tokio::test]
async fn profile_matches_the_reference_engine() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    let (status, p) = fix.get("/api/v1/company/profile?symbol=ref&as_of=2024-06-30").await;
    assert_eq!(status, 200, "{p}");
    assert_eq!((p["symbol"].as_str(), p["period"].as_str()), (Some("REF"), Some("2024-Q1")));
    let c = &p["company"];
    assert_eq!(
        (c["name"].as_str(), c["sic"].as_str(), c["sector"].as_str()),
        (Some("REF Corp"), Some("3571"), Some("Manufacturing"))
    );
    assert_eq!(c["listing_status"], "listed");
    assert_eq!(p["known_at"], "2024-06-01T00:00:00Z", "the restatement is the newest value");
    assert_eq!((p["data_age_days"].as_i64(), p["stale"].as_bool()), (Some(29), Some(false)));
    approx(&find(&p["lines"], "field", "cash_and_equivalents")["value"], 15_000_000.0);
    assert_eq!(find(&p["lines"], "field", "cost_of_goods_sold")["derived"], true);
    assert_eq!(p["missing"], serde_json::json!([]));

    // Tie-outs: all pass.
    assert_eq!(p["tie_out"]["status"], "pass");
    approx(&p["tie_out"]["tolerance"], 0.5);
    for c in p["tie_out"]["checks"].as_array().unwrap() {
        assert_eq!(c["status"], "pass", "{c}");
    }

    // Restatement: both values with both dates.
    let cash = find(&p["restatements"], "metric", "cash_and_equivalents");
    let revs = cash["revisions"].as_array().unwrap();
    assert_eq!(revs.len(), 2);
    approx(&revs[0]["value"], 14_000_000.0);
    assert_eq!(revs[0]["known_at"], "2024-05-01T00:00:00Z");
    approx(&revs[1]["value"], 15_000_000.0);
    assert_eq!(revs[1]["known_at"], "2024-06-01T00:00:00Z");

    // Ratios with formulas: the M37 reference values; P/E from FY2023 at the June close 48.4.
    approx(&p["share_price"], 22.0 * 2.2);
    let ratio = |k: &str| find(&p["ratios"], "key", k).clone();
    approx(&ratio("gross_margin")["value"], 0.5);
    approx(&ratio("operating_margin")["value"], 0.3);
    approx(&ratio("net_margin")["value"], 0.22);
    approx(&ratio("current_ratio")["value"], 1.5);
    approx(&ratio("quick_ratio")["value"], 1.25);
    approx(&ratio("interest_coverage")["value"], 15.0);
    approx(&ratio("cash_ratio")["value"], 0.75);
    approx(&ratio("pe_ratio")["value"], 22.0);
    assert_eq!(ratio("pe_ratio")["period"], "2023-FY");
    assert_eq!(ratio("gross_margin")["period"], "2024-Q1");
    assert_eq!(ratio("pe_ratio")["formula"], "Share Price / (Net Income / Diluted Shares)");
    assert_eq!(p["ratios"].as_array().unwrap().len(), 16);
    for r in p["ratios"].as_array().unwrap() {
        assert!(
            !r["formula"].as_str().unwrap().is_empty() && !r["inputs"].as_array().unwrap().is_empty(),
            "{r}"
        );
    }

    // D-2 scorecard: the same results as the engine on the same point-in-time statements.
    let mut store = PointInTimeFundamentalsStore::new();
    store.ingest(fix.ref_facts.clone());
    let as_of = date(2024, 6, 30) + DAY - 1_000;
    let now = spectra_research::statement_as_of(&store, "REF", "2024-Q1", as_of).unwrap();
    let prior = spectra_research::statement_as_of(&store, "REF", "2023-Q1", as_of).unwrap();
    let card = spectra_research::evaluate_health_scorecard_as_of(&now, Some(&prior));
    let sc = &p["scorecard"];
    assert_eq!(
        (sc["passed"].as_u64(), sc["evaluated"].as_u64(), sc["rules"].as_u64()),
        (Some(6), Some(6), Some(6))
    );
    assert_eq!(sc["prior_period"], "2023-Q1");
    let checks = sc["checks"].as_array().unwrap();
    assert_eq!(checks.len(), card.checks.len());
    for (api, engine) in checks.iter().zip(&card.checks) {
        assert_eq!(api["name"], engine.name.as_str());
        assert_eq!(api["outcome"] == "pass", engine.passed);
        approx(&api["value"], engine.value.unwrap());
    }
    let text = serde_json::to_string(sc).unwrap().to_lowercase();
    for word in ["\"buy", "\"sell", " buy ", " sell "] {
        assert!(!text.contains(word), "scorecard has {word:?}");
    }
    fix.clean_up().await;
}

#[tokio::test]
async fn profile_is_point_in_time() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    // Before the restatement: the original cash, no restatement listed, the May close.
    let (status, p) = fix.get("/api/v1/company/profile?symbol=REF&as_of=2024-05-15").await;
    assert_eq!(status, 200, "{p}");
    approx(&find(&p["lines"], "field", "cash_and_equivalents")["value"], 14_000_000.0);
    assert_eq!(p["restatements"], serde_json::json!([]));
    approx(&p["share_price"], 15.0 * 2.2);
    // Before Q1 2024 was filed: FY2023 is the latest period; rule 6 compares it with FY2022,
    // which is unknown, so it is not evaluated.
    let (_, p) = fix.get("/api/v1/company/profile?symbol=REF&as_of=2024-04-01").await;
    assert_eq!(p["period"], "2023-FY");
    let rule6 = &p["scorecard"]["checks"][5];
    assert_eq!(
        (rule6["name"].as_str(), rule6["outcome"].as_str()),
        (Some("Gross margin expansion YoY"), Some("not_evaluated"))
    );
    assert_eq!(p["scorecard"]["prior_period"], Value::Null);
    fix.clean_up().await;
}

#[tokio::test]
async fn broken_statement_shows_the_tie_out_failure_and_difference() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    let (status, p) = fix.get("/api/v1/company/profile?symbol=BRK&as_of=2024-06-30").await;
    assert_eq!(status, 200, "{p}");
    assert_eq!(p["tie_out"]["status"], "fail");
    let bs = find(&p["tie_out"]["checks"], "key", "balance_sheet");
    assert_eq!(bs["status"], "fail");
    approx(&bs["difference"], 250.0);
    approx(&bs["total"], 80_000_250.0);
    approx(&bs["from_lines"], 80_000_000.0);
    fix.clean_up().await;
}

#[tokio::test]
async fn stale_company_is_flagged_and_a_missing_line_is_null() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    let (status, p) = fix.get("/api/v1/company/profile?symbol=OLD&as_of=2024-06-30").await;
    assert_eq!(status, 200, "{p}");
    assert_eq!(p["stale"], true);
    // OLD has left EDGAR's ticker list: the profile says so, and still shows what was filed.
    assert_eq!(p["company"]["listing_status"], "not_in_ticker_list");
    assert!(p["data_age_days"].as_i64().unwrap() > p["stale_after_days"].as_i64().unwrap());
    assert_eq!(find(&p["lines"], "field", "inventory")["value"], Value::Null);
    assert_eq!(p["missing"], serde_json::json!(["inventory"]));
    // Quick ratio needs inventory: null, never computed as if it were 0.
    assert_eq!(find(&p["ratios"], "key", "quick_ratio")["value"], Value::Null);
    // OLD has no bars: no price, so no multiples, and a note saying why.
    assert_eq!(p["share_price"], Value::Null);
    assert!(p["price_note"].as_str().unwrap().contains("OLD"), "{}", p["price_note"]);
    assert_eq!(find(&p["ratios"], "key", "pe_ratio")["value"], Value::Null);
    fix.clean_up().await;
}

#[tokio::test]
async fn company_with_no_data_gets_a_status_not_a_blank() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    let (status, body) = fix.get("/api/v1/company/profile?symbol=NONE&as_of=2024-06-30").await;
    assert_eq!(status, 404, "{body}");
    assert_eq!(body["code"], "no_fundamentals");
    assert!(body["message"].as_str().unwrap().contains("NONE"));
    // REF before anything about it was known.
    let (status, body) = fix.get("/api/v1/company/profile?symbol=REF&as_of=2023-01-01").await;
    assert_eq!((status, body["code"].as_str()), (404, Some("no_fundamentals")));
    let (status, _) = fix.get("/api/v1/company/profile?as_of=2024-06-30").await;
    assert_eq!(status, 422);
    fix.clean_up().await;
}

#[tokio::test]
async fn peer_table_has_the_same_ratios_for_every_company() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    let (status, t) = fix.get("/api/v1/company/peers?symbol=REF&peers=brk,OLD,NONE&as_of=2024-06-30").await;
    assert_eq!(status, 200, "{t}");
    assert_eq!(t["selection"], "user_list");
    let rows = t["rows"].as_array().unwrap();
    let symbols: Vec<_> = rows.iter().map(|r| r["symbol"].as_str().unwrap()).collect();
    assert_eq!(symbols, ["REF", "BRK", "OLD", "NONE"]);
    let keys =
        |r: &Value| r["ratios"].as_array().unwrap().iter().map(|x| x["key"].clone()).collect::<Vec<_>>();
    assert_eq!(keys(&rows[0]), keys(&rows[1]));
    assert_eq!(keys(&rows[0]), keys(&rows[2]));
    assert_eq!(rows[3]["status"], "no_data");
    // The company's row matches its profile.
    let (_, p) = fix.get("/api/v1/company/profile?symbol=REF&as_of=2024-06-30").await;
    assert_eq!(rows[0]["ratios"], p["ratios"]);
    // Validation.
    assert_eq!(fix.get("/api/v1/company/peers?symbol=REF&peers=REF").await.0, 422);
    let many: Vec<String> = (0..21).map(|i| format!("P{i}")).collect();
    assert_eq!(fix.get(&format!("/api/v1/company/peers?symbol=REF&peers={}", many.join(","))).await.0, 422);
    fix.clean_up().await;
}

#[tokio::test]
async fn peers_default_to_the_same_sic_industry() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    // REF's industry 3571 has BRK, NEW1 and NEW2: enough, so no widening.
    let (status, t) = fix.get("/api/v1/company/peers?symbol=REF&as_of=2024-06-30").await;
    assert_eq!(status, 200, "{t}");
    assert_eq!((t["selection"].as_str(), t["sic"].as_str()), (Some("same_industry"), Some("3571")));
    let symbols: Vec<_> =
        t["rows"].as_array().unwrap().iter().map(|r| r["symbol"].as_str().unwrap()).collect();
    assert_eq!(symbols, ["REF", "BRK", "NEW1", "NEW2"]);
    assert_eq!(t["rows"][2]["status"], "no_data", "a peer with no fundamentals says so");
    // FOO (3579) is alone in its industry: widen to major group 35, same industry first. OLD is
    // left out because it is no longer listed.
    let (_, t) = fix.get("/api/v1/company/peers?symbol=FOO&as_of=2024-06-30").await;
    assert_eq!((t["selection"].as_str(), t["sic"].as_str()), (Some("same_major_group"), Some("35")));
    let symbols: Vec<_> =
        t["rows"].as_array().unwrap().iter().map(|r| r["symbol"].as_str().unwrap()).collect();
    assert_eq!(symbols, ["FOO", "BRK", "NEW1", "NEW2", "REF"]);
    // A company with no stored industry cannot get automatic peers.
    let (status, body) = fix.get("/api/v1/company/peers?symbol=ZZZ").await;
    assert_eq!((status, body["code"].as_str()), (422, Some("no_industry")), "{body}");
    fix.clean_up().await;
}

#[tokio::test]
async fn valuation_history_percentile_matches_the_reference_calculation() {
    let Some(pool) = pool().await else { return };
    let fix = Fixture::new(pool).await;
    let (status, h) = fix.get("/api/v1/company/valuation-history?symbol=REF&as_of=2024-06-30").await;
    assert_eq!(status, 200, "{h}");
    assert_eq!((h["multiple"].as_str(), h["window_years"].as_i64()), (Some("pe_ratio"), Some(5)));
    let values: Vec<f64> =
        h["points"].as_array().unwrap().iter().map(|p| p["value"].as_f64().unwrap()).collect();
    assert_eq!(values.len(), PES.len());
    for (got, want) in values.iter().zip(PES) {
        assert!((got - want).abs() < 1e-9);
    }
    // Latest 22 among 25, 12, 15, 18, 22: four are <= 22 -> 80th percentile.
    approx(&h["current"], 22.0);
    approx(&h["percentile"], 80.0);
    approx(&h["percentile"], spectra_research::multiple_percentile(&values, 22.0).unwrap());
    // Point in time: as of 20 Apr only three closes; latest 15 among 25, 12, 15 -> 2/3.
    let (_, h) = fix.get("/api/v1/company/valuation-history?symbol=REF&as_of=2024-04-20").await;
    approx(&h["percentile"], 200.0 / 3.0);
    // Validation.
    assert_eq!(fix.get("/api/v1/company/valuation-history?symbol=REF&multiple=gross_margin").await.0, 422);
    assert_eq!(fix.get("/api/v1/company/valuation-history?symbol=NONE").await.0, 404);
    fix.clean_up().await;
}
