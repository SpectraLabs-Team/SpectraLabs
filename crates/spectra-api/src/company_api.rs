//! Company Research endpoints (M38).
//!
//!  * `GET /api/v1/company/profile`: one company's statement as known at `as_of`, its tie-out
//!    checks, restatements, ratios with formulas, and the D-2 health scorecard.
//!  * `GET /api/v1/company/peers`: the same ratios for the company and its peers: the caller's list,
//!    or companies loaded in the workspace with the same SIC industry (see [`select_peers`]).
//!  * `GET /api/v1/company/valuation-history`: a multiple over five years, with its percentile.
//!
//! Every value is point in time (M34): only rows with `known_at <= as_of` are read, and prices are
//! closes known by then from the workspace's latest dataset. A missing value is null, never zero.
//! Reads need any member (viewers included). Nothing here is a buy or sell call.

use std::collections::HashMap;

use axum::extract::rejection::QueryRejection;
use axum::extract::{Query, State};
use axum::response::Response;
use axum::Extension;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use spectra_data::fundamentals::PointInTimeFundamentalsStore;
use spectra_research::company_profile as cp;
use spectra_research::company_research as cr;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::fundamentals::validate_symbols;
use crate::fundamentals_api::{one_symbol, parse_as_of};
use crate::jobs_api::{context, db_error, to_json};
use crate::{error_response, error_with_code, AppState, Identity};

/// Most peers one request compares.
const MAX_PEERS: usize = 20;
/// Most peers chosen automatically.
const MAX_AUTO_PEERS: usize = 10;
/// Fewer same-industry peers than this widens the selection to the SIC major group.
const MIN_INDUSTRY_PEERS: usize = 3;

/// Query of `GET /api/v1/company/profile`.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ProfileQuery {
    /// Ticker (required).
    pub symbol: Option<String>,
    /// What was known at this time: `YYYY-MM-DD` (end of that day, UTC) or RFC 3339. Default: now.
    pub as_of: Option<String>,
    /// Period, e.g. `2024-Q1` or `2024-FY`. Default: the latest period known at `as_of`.
    pub period: Option<String>,
}

/// Query of `GET /api/v1/company/peers`.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PeersQuery {
    /// Ticker (required).
    pub symbol: Option<String>,
    /// Comma-separated peer tickers, 1 to 20. Default: chosen by SIC industry.
    pub peers: Option<String>,
    /// As in the profile.
    pub as_of: Option<String>,
}

/// Query of `GET /api/v1/company/valuation-history`.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct HistoryQuery {
    /// Ticker (required).
    pub symbol: Option<String>,
    /// `pe_ratio` (default), `pb_ratio`, `ps_ratio`, `ev_to_ebitda` or `price_to_fcf`.
    pub multiple: Option<String>,
    /// As in the profile.
    pub as_of: Option<String>,
}

/// One statement line.
#[derive(Debug, Serialize, ToSchema)]
pub struct LineView {
    pub field: String,
    /// Null when no value was known at `as_of`.
    pub value: Option<f64>,
    /// Computed from other lines (cost of goods sold, free cash flow, diluted shares).
    pub derived: bool,
}

/// One tie-out check.
#[derive(Debug, Serialize, ToSchema)]
pub struct TieOutView {
    pub key: String,
    pub name: String,
    pub formula: String,
    /// `pass`, `fail` or `not_checked` (a line was missing).
    pub status: String,
    pub total: Option<f64>,
    pub from_lines: Option<f64>,
    pub difference: Option<f64>,
    pub missing: Vec<String>,
}

/// All tie-out checks of the statement.
#[derive(Debug, Serialize, ToSchema)]
pub struct TieOutSummary {
    /// `pass` (every check passed), `fail` (any failed) or `incomplete` (none failed, some not checked).
    pub status: String,
    pub tolerance: f64,
    pub checks: Vec<TieOutView>,
}

/// One published revision of a value.
#[derive(Debug, Serialize, ToSchema)]
pub struct RevisionView {
    pub value: f64,
    pub known_at: DateTime<Utc>,
    /// 0 for the first filing.
    pub revision: u32,
}

/// A restated value: the original and every restatement, oldest first.
#[derive(Debug, Serialize, ToSchema)]
pub struct RestatementView {
    pub metric: String,
    pub revisions: Vec<RevisionView>,
}

/// One input of a ratio.
#[derive(Debug, Serialize, ToSchema)]
pub struct InputView {
    pub name: String,
    pub value: Option<f64>,
}

/// A ratio with its formula and inputs.
#[derive(Debug, Serialize, ToSchema)]
pub struct RatioView {
    pub key: String,
    pub label: String,
    /// `valuation`, `profitability`, `leverage` or `liquidity`.
    pub group: String,
    pub formula: String,
    pub inputs: Vec<InputView>,
    /// Null when an input is missing or the ratio is undefined.
    pub value: Option<f64>,
    /// The statement the ratio was computed from. Valuation multiples use the latest full year.
    pub period: Option<String>,
}

/// One scorecard rule.
#[derive(Debug, Serialize, ToSchema)]
pub struct RuleView {
    pub name: String,
    pub description: String,
    pub rule: String,
    /// `pass`, `fail` or `not_evaluated`.
    pub outcome: String,
    /// The value the rule tested.
    pub value: Option<f64>,
    pub inputs: Vec<InputView>,
}

/// The D-2 health scorecard: pass or fail per rule, no buy or sell label.
#[derive(Debug, Serialize, ToSchema)]
pub struct ScorecardView {
    pub passed: u32,
    pub evaluated: u32,
    pub rules: u32,
    /// The prior-year period rule 6 compared with, when one was known.
    pub prior_period: Option<String>,
    pub checks: Vec<RuleView>,
}

/// The company as EDGAR describes it now (M34 company profile).
#[derive(Debug, Serialize, ToSchema)]
pub struct CompanyView {
    pub name: String,
    pub cik: i64,
    /// Four-digit SIC code.
    pub sic: Option<String>,
    /// EDGAR's description of the SIC code.
    pub industry: Option<String>,
    /// SIC division.
    pub sector: Option<String>,
    pub exchanges: Option<Vec<String>>,
    /// `listed`, `no_exchange`, `unknown`, or `not_in_ticker_list` (delisted, acquired or renamed).
    pub listing_status: String,
    pub checked_at: DateTime<Utc>,
}

impl From<spectra_db::fundamentals::CompanyProfileRow> for CompanyView {
    fn from(r: spectra_db::fundamentals::CompanyProfileRow) -> Self {
        Self {
            name: r.name,
            cik: r.cik,
            sic: r.sic,
            industry: r.industry,
            sector: r.sector,
            exchanges: r.exchanges,
            listing_status: r.listing_status,
            checked_at: r.checked_at,
        }
    }
}

/// A company as known at `as_of`.
#[derive(Debug, Serialize, ToSchema)]
pub struct ProfileView {
    pub symbol: String,
    /// Name, industry and listing status; null when the company was loaded before profiles were
    /// stored (refresh it to fill this in).
    pub company: Option<CompanyView>,
    pub period: String,
    pub fiscal_year: u16,
    pub as_of: DateTime<Utc>,
    /// The latest known-at time among the statement's values.
    pub known_at: DateTime<Utc>,
    pub data_age_days: i64,
    pub stale: bool,
    pub stale_after_days: i64,
    pub lines: Vec<LineView>,
    pub missing: Vec<String>,
    pub tie_out: TieOutSummary,
    pub restatements: Vec<RestatementView>,
    pub share_price: Option<f64>,
    pub price_known_at: Option<DateTime<Utc>>,
    /// Why there is no price, when there is none.
    pub price_note: Option<String>,
    pub ratios: Vec<RatioView>,
    pub scorecard: ScorecardView,
}

/// One company's ratios in a peer table.
#[derive(Debug, Serialize, ToSchema)]
pub struct PeerRowView {
    pub symbol: String,
    /// `ok`, or `no_data` when nothing was known at `as_of`.
    pub status: String,
    pub period: Option<String>,
    pub known_at: Option<DateTime<Utc>>,
    pub share_price: Option<f64>,
    pub ratios: Vec<RatioView>,
}

/// The company and its peers, with the same ratios.
#[derive(Debug, Serialize, ToSchema)]
pub struct PeersView {
    pub symbol: String,
    pub as_of: DateTime<Utc>,
    /// How the peers were chosen: `user_list`, `same_industry` (same four-digit SIC) or
    /// `same_major_group` (same first two SIC digits, when the industry has too few).
    pub selection: String,
    /// The SIC code or prefix peers were chosen by, for an automatic selection.
    pub sic: Option<String>,
    pub price_note: Option<String>,
    /// The company first, then each peer in the order asked.
    pub rows: Vec<PeerRowView>,
}

/// One month-end point.
#[derive(Debug, Serialize, ToSchema)]
pub struct ValuationPointView {
    pub date: DateTime<Utc>,
    pub price: f64,
    pub period: String,
    pub value: f64,
}

/// A multiple over the window, with the percentile of its latest value.
#[derive(Debug, Serialize, ToSchema)]
pub struct ValuationHistoryView {
    pub symbol: String,
    pub multiple: String,
    pub as_of: DateTime<Utc>,
    pub window_years: i64,
    pub points: Vec<ValuationPointView>,
    pub current: Option<f64>,
    /// `100 * count(points <= current) / points`.
    pub percentile: Option<f64>,
    pub price_note: Option<String>,
}

fn ts(ns: i64) -> DateTime<Utc> {
    DateTime::from_timestamp_nanos(ns)
}

#[allow(clippy::result_large_err)] // the error is the finished response
fn as_of_ns(text: Option<&str>) -> Result<(DateTime<Utc>, i64), Response> {
    let as_of = parse_as_of(text).map_err(|e| error_response(422, e))?;
    let ns = as_of.timestamp_nanos_opt().ok_or_else(|| error_response(422, "as_of is out of range"))?;
    Ok((as_of, ns))
}

/// The point-in-time store of `symbols`, from rows known at `as_of` only.
#[allow(clippy::result_large_err)] // the error is the finished response
async fn store_for(
    pool: &spectra_db::PgPool,
    ws: Uuid,
    symbols: &[String],
    as_of: DateTime<Utc>,
) -> Result<PointInTimeFundamentalsStore, Response> {
    let rows =
        spectra_db::fundamentals::facts_known_by(pool, ws, symbols, as_of).await.map_err(|e| db_error(&e))?;
    let mut store = PointInTimeFundamentalsStore::new();
    store.ingest(rows.iter().filter_map(spectra_db::fundamentals::FactRow::to_record).collect());
    Ok(store)
}

/// `(known_at_ns, close)` of each symbol known at `as_of_ns`, from the workspace's latest
/// dataset; or why there are none.
async fn closes_for(
    st: &AppState,
    pool: &spectra_db::PgPool,
    ws: Uuid,
    symbols: &[String],
    as_of_ns: i64,
) -> (HashMap<String, Vec<(i64, f64)>>, Option<String>) {
    let default_dir = std::path::PathBuf::from("data");
    let data_dir = st.cfg.data_dir.as_deref().unwrap_or(&default_dir);
    let dataset =
        match crate::dataset_prices::load_dataset(pool, ws, data_dir, None, "company_research").await {
            Ok(d) => d,
            Err(e) => return (HashMap::new(), Some(format!("No price: {e}."))),
        };
    let mut out = HashMap::new();
    for symbol in symbols {
        let Some(id) = dataset.symbols.id(symbol) else { continue };
        let closes: Vec<(i64, f64)> = dataset
            .bars
            .iter()
            .filter(|b| b.instrument == id && b.known_at_ns <= as_of_ns)
            .map(|b| (b.known_at_ns, b.close.to_f64()))
            .collect();
        if !closes.is_empty() {
            out.insert(symbol.clone(), closes);
        }
    }
    let missing: Vec<&str> = symbols.iter().filter(|s| !out.contains_key(*s)).map(String::as_str).collect();
    let note = (!missing.is_empty())
        .then(|| format!("No price known at as_of in the latest dataset for {}.", missing.join(", ")));
    (out, note)
}

fn latest_close(closes: Option<&Vec<(i64, f64)>>) -> Option<(i64, f64)> {
    closes?.iter().copied().max_by_key(|(t, _)| *t)
}

fn ratio_views(lines: Vec<cp::RatioLine>, period: Option<&str>) -> Vec<RatioView> {
    lines
        .into_iter()
        .map(|l| RatioView {
            key: l.key.into(),
            label: l.label.into(),
            group: l.group.into(),
            formula: l.formula.into(),
            inputs: l
                .inputs
                .into_iter()
                .map(|(name, value)| InputView { name: name.into(), value })
                .collect(),
            value: l.value,
            period: period.map(str::to_string),
        })
        .collect()
}

/// Every ratio of `symbol` at `as_of_ns`: profitability, leverage and liquidity from `stmt`;
/// valuation multiples from the latest full-year statement and the price, so a quarter's flows
/// are never priced as a year's.
fn company_ratios(
    store: &PointInTimeFundamentalsStore,
    symbol: &str,
    stmt: &cr::StatementAsOf,
    price: Option<f64>,
    as_of_ns: i64,
) -> Vec<RatioView> {
    let annual = cp::latest_annual_period(store, symbol, as_of_ns)
        .and_then(|p| cr::statement_as_of(store, symbol, &p, as_of_ns).map(|s| (p, s)));
    let valuation = match &annual {
        Some((p, s)) => ratio_views(cp::ratio_lines(s, price), Some(p)),
        // No full year known: the multiples are listed, all missing.
        None => ratio_views(cp::ratio_lines(stmt, None), None),
    };
    let others = ratio_views(cp::ratio_lines(stmt, None), Some(&stmt.items.period));
    valuation
        .into_iter()
        .filter(|r| r.group == "valuation")
        .chain(others.into_iter().filter(|r| r.group != "valuation"))
        .collect()
}

fn outcome(o: cr::RuleOutcome) -> String {
    match o {
        cr::RuleOutcome::Pass => "pass",
        cr::RuleOutcome::Fail => "fail",
        cr::RuleOutcome::NotEvaluated => "not_evaluated",
    }
    .into()
}

fn status(s: cp::CheckStatus) -> &'static str {
    match s {
        cp::CheckStatus::Pass => "pass",
        cp::CheckStatus::Fail => "fail",
        cp::CheckStatus::NotChecked => "not_checked",
    }
}

fn no_data(symbol: &str, as_of: DateTime<Utc>) -> Response {
    error_with_code(
        404,
        "no_fundamentals",
        format!("No fundamentals for {symbol} were known at {as_of}. Load them from SEC EDGAR in Data."),
    )
}

/// Decision 5, the peer rule: companies loaded in this workspace with the same four-digit SIC
/// industry; when fewer than [`MIN_INDUSTRY_PEERS`] match, those with the same SIC major group
/// (first two digits). Companies gone from EDGAR's ticker list are left out; at most
/// [`MAX_AUTO_PEERS`], same industry first, then by symbol. `None` when the company has no stored
/// SIC code.
#[allow(clippy::result_large_err)] // the error is the finished response
async fn select_peers(
    pool: &spectra_db::PgPool,
    ws: Uuid,
    symbol: &str,
) -> Result<Option<(&'static str, Option<String>, Vec<String>)>, Response> {
    use spectra_db::fundamentals::{companies_by_sic, company_profile};
    let Some(sic) = company_profile(pool, ws, symbol).await.map_err(|e| db_error(&e))?.and_then(|p| p.sic)
    else {
        return Ok(None);
    };
    let listed = |rows: Vec<spectra_db::fundamentals::CompanyProfileRow>| -> Vec<spectra_db::fundamentals::CompanyProfileRow> {
        rows.into_iter().filter(|r| r.listing_status != "not_in_ticker_list").collect()
    };
    let industry = listed(companies_by_sic(pool, ws, &sic, symbol).await.map_err(|e| db_error(&e))?);
    if industry.len() >= MIN_INDUSTRY_PEERS {
        let peers = industry.into_iter().take(MAX_AUTO_PEERS).map(|r| r.symbol).collect();
        return Ok(Some(("same_industry", Some(sic), peers)));
    }
    let group = sic[..2].to_string();
    let mut wider = listed(companies_by_sic(pool, ws, &group, symbol).await.map_err(|e| db_error(&e))?);
    wider.sort_by_key(|r| (r.sic.as_deref() != Some(sic.as_str()), r.symbol.clone()));
    let peers = wider.into_iter().take(MAX_AUTO_PEERS).map(|r| r.symbol).collect();
    Ok(Some(("same_major_group", Some(group), peers)))
}

/// A company's statement, tie-out checks, restatements, ratios with formulas and D-2 scorecard,
/// as known at `as_of`.
#[utoipa::path(get, path = "/api/v1/company/profile", tag = "company", params(ProfileQuery),
    responses(
        (status = 200, body = ProfileView),
        (status = 404, description = "Nothing known for the symbol at as_of (code `no_fundamentals`)", body = crate::openapi::ErrorDoc),
        (status = 422, description = "No symbol, or a bad as_of or period", body = crate::openapi::ErrorDoc),
    ))]
pub(crate) async fn profile(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    query: Result<Query<ProfileQuery>, QueryRejection>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(Query(q)) = query else { return error_response(422, "Invalid query string.") };
    let symbol = match one_symbol(q.symbol) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let (as_of, as_of_ns) = match as_of_ns(q.as_of.as_deref()) {
        Ok(t) => t,
        Err(r) => return r,
    };
    let period = q.period.map(|p| p.trim().to_ascii_uppercase()).filter(|p| !p.is_empty());
    if period.as_ref().is_some_and(|p| p.len() > 16) {
        return error_response(422, "period is too long; use e.g. 2024-Q1 or 2024-FY");
    }
    let store = match store_for(&pool, ws, std::slice::from_ref(&symbol), as_of).await {
        Ok(s) => s,
        Err(r) => return r,
    };
    let Some(period) = period.or_else(|| cr::latest_period(&store, &symbol, as_of_ns)) else {
        return no_data(&symbol, as_of);
    };
    let Some(stmt) = cr::statement_as_of(&store, &symbol, &period, as_of_ns) else {
        return no_data(&symbol, as_of);
    };

    let (closes, mut price_note) = closes_for(&st, &pool, ws, std::slice::from_ref(&symbol), as_of_ns).await;
    let price = latest_close(closes.get(&symbol));
    if price.is_some() {
        price_note = None;
    }

    let company = match spectra_db::fundamentals::company_profile(&pool, ws, &symbol).await {
        Ok(c) => c,
        Err(e) => return db_error(&e),
    };
    let checks = cp::tie_out_checks(&stmt, cp::DEFAULT_TIE_OUT_TOLERANCE);
    let tie_status = if checks.iter().any(|c| c.status == cp::CheckStatus::Fail) {
        "fail"
    } else if checks.iter().all(|c| c.status == cp::CheckStatus::Pass) {
        "pass"
    } else {
        "incomplete"
    };

    let prior_period = cr::prior_year_period(&period);
    let prior = prior_period.as_deref().and_then(|p| cr::statement_as_of(&store, &symbol, p, as_of_ns));
    let card = cr::evaluate_health_scorecard_as_of(&stmt, prior.as_ref());

    let data_age_days = cp::data_age_days(stmt.known_at_ns, as_of_ns);
    let view = ProfileView {
        symbol: symbol.clone(),
        company: company.map(CompanyView::from),
        period: period.clone(),
        fiscal_year: stmt.items.fiscal_year,
        as_of,
        known_at: ts(stmt.known_at_ns),
        data_age_days,
        stale: data_age_days > cp::STALE_AFTER_DAYS,
        stale_after_days: cp::STALE_AFTER_DAYS,
        lines: cr::STATEMENT_FIELDS
            .iter()
            .map(|f| LineView {
                field: (*f).into(),
                value: stmt.get(f),
                derived: cp::DERIVED_FIELDS.contains(f),
            })
            .collect(),
        missing: cr::STATEMENT_FIELDS
            .iter()
            .filter(|f| !stmt.found.contains(f))
            .map(|f| (*f).into())
            .collect(),
        tie_out: TieOutSummary {
            status: tie_status.into(),
            tolerance: cp::DEFAULT_TIE_OUT_TOLERANCE,
            checks: checks
                .into_iter()
                .map(|c| TieOutView {
                    key: c.key.into(),
                    name: c.name.into(),
                    formula: c.formula.into(),
                    status: status(c.status).into(),
                    total: c.total,
                    from_lines: c.from_lines,
                    difference: c.difference,
                    missing: c.missing.iter().map(|m| (*m).into()).collect(),
                })
                .collect(),
        },
        restatements: cp::restatements(&store, &symbol, &period, as_of_ns)
            .into_iter()
            .map(|(metric, revs)| RestatementView {
                metric,
                revisions: revs
                    .into_iter()
                    .map(|r| RevisionView {
                        value: r.value,
                        known_at: ts(r.known_at_ns),
                        revision: r.revision,
                    })
                    .collect(),
            })
            .collect(),
        share_price: price.map(|(_, p)| p),
        price_known_at: price.map(|(t, _)| ts(t)),
        price_note,
        ratios: company_ratios(&store, &symbol, &stmt, price.map(|(_, p)| p), as_of_ns),
        scorecard: ScorecardView {
            passed: card.score,
            evaluated: card.evaluated,
            rules: card.max_score,
            prior_period: prior.map(|p| p.items.period),
            checks: card
                .checks
                .into_iter()
                .map(|c| RuleView {
                    name: c.name,
                    description: c.description,
                    rule: c.rule,
                    outcome: outcome(c.outcome),
                    value: c.value,
                    inputs: c
                        .inputs
                        .into_iter()
                        .map(|(name, v)| InputView { name, value: Some(v) })
                        .collect(),
                })
                .collect(),
        },
    };
    to_json(200, &view)
}

/// The company and its peers with the same ratios, as known at `as_of`. Peers are the list given,
/// or else chosen by [`select_peers`] (Decision 5).
#[utoipa::path(get, path = "/api/v1/company/peers", tag = "company", params(PeersQuery),
    responses(
        (status = 200, body = PeersView),
        (status = 422, description = "No symbol, no peers, too many, or a bad as_of", body = crate::openapi::ErrorDoc),
    ))]
pub(crate) async fn peers(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    query: Result<Query<PeersQuery>, QueryRejection>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(Query(q)) = query else { return error_response(422, "Invalid query string.") };
    let symbol = match one_symbol(q.symbol) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let (as_of, as_of_ns) = match as_of_ns(q.as_of.as_deref()) {
        Ok(t) => t,
        Err(r) => return r,
    };
    let raw: Vec<String> = q
        .peers
        .iter()
        .flat_map(|p| p.split(','))
        .filter(|s| !s.trim().is_empty())
        .map(String::from)
        .collect();
    let (selection, sic, peers) = if raw.is_empty() {
        match select_peers(&pool, ws, &symbol).await {
            Ok(Some(chosen)) => chosen,
            Ok(None) => {
                return error_with_code(
                    422,
                    "no_industry",
                    format!(
                        "{symbol} has no stored SIC industry, so peers cannot be chosen for it. Refresh its fundamentals, or list peers."
                    ),
                )
            }
            Err(r) => return r,
        }
    } else {
        ("user_list", None, raw)
    };
    let symbols = match validate_symbols(&[vec![symbol.clone()], peers].concat()) {
        Ok(s) => s,
        Err(e) => return error_response(422, e),
    };
    if symbols.len() > MAX_PEERS + 1 {
        return error_response(422, format!("at most {MAX_PEERS} peers"));
    }
    if symbols.len() == 1 && selection == "user_list" {
        return error_response(422, "peers must name a company other than symbol");
    }
    let store = match store_for(&pool, ws, &symbols, as_of).await {
        Ok(s) => s,
        Err(r) => return r,
    };
    let (closes, price_note) = closes_for(&st, &pool, ws, &symbols, as_of_ns).await;
    let rows = symbols
        .iter()
        .map(|s| {
            let stmt = cr::latest_period(&store, s, as_of_ns)
                .and_then(|p| cr::statement_as_of(&store, s, &p, as_of_ns));
            let price = latest_close(closes.get(s)).map(|(_, p)| p);
            match stmt {
                Some(stmt) => PeerRowView {
                    symbol: s.clone(),
                    status: "ok".into(),
                    period: Some(stmt.items.period.clone()),
                    known_at: Some(ts(stmt.known_at_ns)),
                    share_price: price,
                    ratios: company_ratios(&store, s, &stmt, price, as_of_ns),
                },
                None => PeerRowView {
                    symbol: s.clone(),
                    status: "no_data".into(),
                    period: None,
                    known_at: None,
                    share_price: price,
                    ratios: Vec::new(),
                },
            }
        })
        .collect();
    to_json(200, &PeersView { symbol, as_of, selection: selection.into(), sic, price_note, rows })
}

/// A valuation multiple at each month's last close over five years (Decision 4), from the
/// full-year statement known at each close, with the percentile of the latest value.
#[utoipa::path(get, path = "/api/v1/company/valuation-history", tag = "company", params(HistoryQuery),
    responses(
        (status = 200, body = ValuationHistoryView),
        (status = 404, description = "Nothing known for the symbol at as_of (code `no_fundamentals`)", body = crate::openapi::ErrorDoc),
        (status = 422, description = "No symbol, an unknown multiple, or a bad as_of", body = crate::openapi::ErrorDoc),
    ))]
pub(crate) async fn valuation_history(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    query: Result<Query<HistoryQuery>, QueryRejection>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(Query(q)) = query else { return error_response(422, "Invalid query string.") };
    let symbol = match one_symbol(q.symbol) {
        Ok(s) => s,
        Err(r) => return r,
    };
    let (as_of, as_of_ns) = match as_of_ns(q.as_of.as_deref()) {
        Ok(t) => t,
        Err(r) => return r,
    };
    let multiple = q.multiple.map(|m| m.trim().to_ascii_lowercase()).filter(|m| !m.is_empty());
    let multiple = multiple.as_deref().unwrap_or("pe_ratio");
    if !cp::VALUATION_MULTIPLES.contains(&multiple) {
        return error_response(
            422,
            format!("multiple must be one of {}", cp::VALUATION_MULTIPLES.join(", ")),
        );
    }
    let store = match store_for(&pool, ws, std::slice::from_ref(&symbol), as_of).await {
        Ok(s) => s,
        Err(r) => return r,
    };
    if store.records().is_empty() {
        return no_data(&symbol, as_of);
    }
    let (closes, price_note) = closes_for(&st, &pool, ws, std::slice::from_ref(&symbol), as_of_ns).await;
    let series = closes.get(&symbol).map(Vec::as_slice).unwrap_or_default();
    let Some(h) =
        cp::valuation_history(&store, &symbol, series, multiple, as_of_ns, cp::VALUATION_WINDOW_YEARS)
    else {
        return error_response(422, "unknown multiple");
    };
    to_json(
        200,
        &ValuationHistoryView {
            symbol,
            multiple: h.multiple.into(),
            as_of,
            window_years: h.window_years,
            points: h
                .points
                .into_iter()
                .map(|p| ValuationPointView {
                    date: ts(p.ts_ns),
                    price: p.price,
                    period: p.period,
                    value: p.value,
                })
                .collect(),
            current: h.current,
            percentile: h.percentile,
            price_note,
        },
    )
}
