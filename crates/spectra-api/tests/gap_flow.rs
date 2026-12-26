//! Backtest-to-Paper Gap Analysis (M10) and Observability Integration Tests.

use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use axum::Router;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use spectra_api::auth::{canonical, sign};
use spectra_api::{router, ApiConfig, Secret};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use tower::ServiceExt;
use uuid::Uuid;

const SECRET: &str = "test-secret-test-secret-test-secret!";

async fn pool() -> Option<PgPool> {
    let Ok(url) = std::env::var("DATABASE_URL") else {
        eprintln!("skipping test_backtest_to_paper_gap_analysis_flow: DATABASE_URL not set");
        return None;
    };
    let pool =
        connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but the database is unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

fn now() -> String {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string()
}

fn signature_headers(
    method: &str,
    path: &str,
    user: &Uuid,
    ws: &Uuid,
    body: &[u8],
) -> Vec<(&'static str, String)> {
    let ts = now();
    let u_str = user.to_string();
    let ws_str = ws.to_string();
    let sig = sign(SECRET.as_bytes(), &canonical(method, path, &ts, &u_str, &ws_str, "req-gap-1", body));
    vec![
        ("x-spectra-user", u_str),
        ("x-spectra-workspace", ws_str),
        ("x-request-id", "req-gap-1".into()),
        ("x-spectra-timestamp", ts),
        ("x-spectra-signature", sig),
    ]
}

fn signed_req(method: &str, path: &str, user: &Uuid, ws: &Uuid, body: Vec<u8>) -> Request<Body> {
    let mut b = Request::builder().method(method).uri(path).header("content-type", "application/json");
    for (k, v) in signature_headers(method, path, user, ws, &body) {
        b = b.header(k, v);
    }
    b.body(Body::from(body)).unwrap()
}

async fn response_json(res: axum::response::Response) -> (u16, Value) {
    let status = res.status().as_u16();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let val = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, val)
}

fn test_app(pool: Option<PgPool>) -> Router {
    let mut cfg = ApiConfig::new(Secret::new(SECRET.to_string()));
    cfg.cors_origins = vec!["http://localhost:3000".into()];
    router(cfg, pool)
}

#[tokio::test]
async fn test_sentry_observability_endpoints() {
    let app = test_app(None);

    let user_id = Uuid::now_v7();
    let ws_id = Uuid::now_v7();

    // 0. Unsigned requests are now rejected with 401.
    let req = Request::builder().uri("/api/v1/observability/sentry").body(Body::empty()).unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 401, "{body}");

    // 1. Signed GET /api/v1/observability/sentry
    let req = signed_req("GET", "/api/v1/observability/sentry", &user_id, &ws_id, Vec::new());
    let res = app.clone().oneshot(req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");
    assert!(body.get("enabled").is_some());
    assert!(body.get("dsn_configured").is_some());

    // 2. Signed POST /api/v1/observability/sentry/verify
    let payload = json!({ "message": "Automated integration test sentry ping" }).to_string().into_bytes();
    let req = signed_req("POST", "/api/v1/observability/sentry/verify", &user_id, &ws_id, payload);
    let res = app.oneshot(req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");
    assert!(body.get("delivered").is_some());
}

#[tokio::test]
async fn test_backtest_to_paper_gap_analysis_flow() {
    let Some(pool) = pool().await else { return };
    eprintln!("CI: executing test_backtest_to_paper_gap_analysis_flow with database...");
    let app = test_app(Some(pool.clone()));

    let user_id = Uuid::now_v7();
    let ws_id = Uuid::now_v7();
    let strat_id = Uuid::now_v7();

    // Seed workspace and strategy
    sqlx::query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(user_id)
        .bind("gap-tester@example.com")
        .bind("hash")
        .execute(&pool)
        .await
        .unwrap();

    sqlx::query("INSERT INTO workspaces (id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(ws_id)
        .bind("Gap Workspace")
        .bind(format!("gap-ws-{}", &Uuid::now_v7().to_string()[..8]))
        .execute(&pool)
        .await
        .unwrap();

    sqlx::query(
        "INSERT INTO strategies (id, workspace_id, name, description) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
    )
    .bind(strat_id)
    .bind(ws_id)
    .bind("Gap Strategy")
    .bind("Testing backtest to paper gap")
    .execute(&pool)
    .await
    .unwrap();

    // 1. Submit gap analysis with realistic slippage and timing delta
    let payload = json!({
        "strategy_id": strat_id,
        "max_slippage_drift_bps": 5.0,
        "max_timing_latency_ms": 200.0,
        "paper_fills": [
            {
                "symbol": "SPY",
                "side": "buy",
                "qty": 100.0,
                "price": 450.50,
                "timestamp_ns": 300_000_000,
                "fee": 2.0,
                "slippage_bps": 10.0,
                "order_id": "p-1"
            }
        ],
        "backtest_fills": [
            {
                "symbol": "SPY",
                "side": "buy",
                "qty": 100.0,
                "price": 450.00,
                "timestamp_ns": 0,
                "fee": 1.0,
                "slippage_bps": 2.0,
                "bar_price": 450.00,
                "order_id": "b-1"
            }
        ]
    });

    let req =
        signed_req("POST", "/api/v1/paper/gap/analyze", &user_id, &ws_id, payload.to_string().into_bytes());
    let res = app.clone().oneshot(req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");

    let report_id = body["id"].as_str().expect("report id");
    assert_ne!(body["alert_status"].as_str().unwrap(), "normal");
    assert!(body["cost_gap"].as_f64().unwrap() > 0.0);
    assert!(body["slippage_gap"].as_f64().unwrap() > 0.0);

    // 2. Fetch list of reports
    let list_req = signed_req(
        "GET",
        &format!("/api/v1/paper/gap/reports?strategy_id={strat_id}"),
        &user_id,
        &ws_id,
        Vec::new(),
    );
    let res = app.clone().oneshot(list_req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");
    let arr = body.as_array().expect("array of reports");
    assert!(!arr.is_empty());
    assert_eq!(arr[0]["id"].as_str().unwrap(), report_id);

    // 3. Fetch specific report detail
    let detail_req =
        signed_req("GET", &format!("/api/v1/paper/gap/reports/{report_id}"), &user_id, &ws_id, Vec::new());
    let res = app.clone().oneshot(detail_req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["id"].as_str().unwrap(), report_id);
    assert!(body["report"]["attribution"].is_object());
    assert!(body["report"]["alerts"].is_array());
    assert!(body["report"]["thresholds"].is_object(), "saved report must record thresholds");
    assert_eq!(body["report"]["thresholds"]["max_slippage_drift_bps"].as_f64().unwrap(), 5.0);
    assert_eq!(body["report"]["thresholds"]["max_timing_latency_ms"].as_f64().unwrap(), 200.0);

    // 4. Test Daily Gap Warning Digest (GET /api/v1/paper/gap/digest)
    let digest_req = signed_req("GET", "/api/v1/paper/gap/digest", &user_id, &ws_id, Vec::new());
    let res = app.clone().oneshot(digest_req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["workspace_id"].as_str().unwrap(), ws_id.to_string());
    assert!(body["total_reports"].as_u64().unwrap() >= 1);
    assert!(body["total_warnings"].as_u64().unwrap() + body["total_breaches"].as_u64().unwrap() >= 1);
    assert!(!body["warnings"].as_array().unwrap().is_empty());
    assert!(body["max_slippage_drift_bps"].as_f64().unwrap() > 0.0);

    // 5. Dispatch the digest: this user has no alert channel on, so nothing is queued
    let dispatch_req = signed_req("POST", "/api/v1/paper/gap/digest/dispatch", &user_id, &ws_id, Vec::new());
    let res = app.oneshot(dispatch_req).await.unwrap();
    let (status, body) = response_json(res).await;
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["status"].as_str().unwrap(), "alerts_off", "{body}");
    assert!(body["channels"].as_array().unwrap().is_empty());
    assert_eq!(body["workspace_id"].as_str().unwrap(), ws_id.to_string());
    assert!(body["warning_count"].as_u64().unwrap() + body["breach_count"].as_u64().unwrap() >= 1);

    eprintln!("CI: test_backtest_to_paper_gap_analysis_flow completed successfully with verified thresholds, attribution, and the M27 warning digest");
}

/// The user's alerts of `kind` in the M27 queue.
async fn events_of(pool: &PgPool, user_id: Uuid, kind: &str) -> Vec<(String, String)> {
    sqlx::query_as(
        "SELECT dedupe_key, body FROM alert_events WHERE user_id = $1 AND kind = $2 ORDER BY created_at",
    )
    .bind(user_id)
    .bind(kind)
    .fetch_all(pool)
    .await
    .unwrap()
}

/// M10 Tasks 1 and 2: a breached report is delivered once however often the pair is analysed, and
/// the warning digest reaches the M27 queue, both from the dispatch route and the daily sweep.
#[tokio::test]
async fn test_gap_breach_and_digest_reach_the_alert_queue_once() {
    let Some(pool) = pool().await else { return };
    let app = test_app(Some(pool.clone()));
    let (user_id, ws_id, strat_id) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());

    sqlx::query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(user_id)
        .bind(format!("gap-alerts-{}@example.com", user_id.simple()))
        .bind("hash")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO workspaces (id, name, slug) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(ws_id)
        .bind("Gap Alerts Workspace")
        .bind(format!("gap-alerts-{}", ws_id.simple()))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING",
    )
    .bind(ws_id)
    .bind(user_id)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO strategies (id, workspace_id, name, description) VALUES ($1, $2, $3, $4)")
        .bind(strat_id)
        .bind(ws_id)
        .bind("Gap Alerts Strategy")
        .bind("Gap breach and digest delivery")
        .execute(&pool)
        .await
        .unwrap();
    spectra_db::alerts::set_channel_enabled(&pool, user_id, spectra_db::alerts::Channel::Email, true)
        .await
        .unwrap();

    // Paper filled one of two backtest orders: fill ratio 50% < 95%, a Breach.
    let fill = |id: &str, ts: i64| {
        json!({"symbol": "SPY", "side": "buy", "qty": 10.0, "price": 450.0, "timestamp_ns": ts,
               "fee": 1.0, "slippage_bps": 2.0, "order_id": id})
    };
    let mut b1 = fill("b-1", 0);
    b1["bar_price"] = json!(450.0);
    let mut b2 = fill("b-2", 1_000_000_000);
    b2["bar_price"] = json!(450.0);
    let payload = json!({
        "strategy_id": strat_id,
        "paper_fills": [fill("p-1", 0)],
        "backtest_fills": [b1, b2],
    });
    for _ in 0..2 {
        let req = signed_req(
            "POST",
            "/api/v1/paper/gap/analyze",
            &user_id,
            &ws_id,
            payload.to_string().into_bytes(),
        );
        let (status, body) = response_json(app.clone().oneshot(req).await.unwrap()).await;
        assert_eq!(status, 200, "{body}");
        assert_eq!(body["alert_status"], "breach", "{body}");
    }
    let breaches = events_of(&pool, user_id, "gap_breach").await;
    assert_eq!(breaches.len(), 1, "one breach alert for two analyses of the same pair: {breaches:?}");
    assert!(breaches[0].1.contains("Fill execution ratio"), "{breaches:?}");
    let deliveries: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM alert_deliveries d JOIN alert_events e ON e.id = d.event_id \
         WHERE e.user_id = $1 AND e.kind = 'gap_breach' AND d.channel = 'email'",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(deliveries, 1);

    // The dispatch route queues the digest for the caller.
    let req = signed_req("POST", "/api/v1/paper/gap/digest/dispatch", &user_id, &ws_id, Vec::new());
    let (status, body) = response_json(app.clone().oneshot(req).await.unwrap()).await;
    assert_eq!(status, 200, "{body}");
    assert_eq!(body["status"], "queued", "{body}");
    assert_eq!(body["channels"], json!(["email", "in_app"]), "{body}");
    assert_eq!(events_of(&pool, user_id, "gap_digest").await.len(), 1);

    // The daily sweep sends today's reports tomorrow, once per member and day.
    let tomorrow = chrono::Utc::now() + chrono::Duration::days(1);
    spectra_api::gap_api::send_daily_gap_digests(&pool, tomorrow).await.unwrap();
    spectra_api::gap_api::send_daily_gap_digests(&pool, tomorrow).await.unwrap();
    let day = chrono::Utc::now().format("%Y-%m-%d");
    let digests = events_of(&pool, user_id, "gap_digest").await;
    let daily: Vec<_> = digests.iter().filter(|(k, _)| *k == format!("gap_digest:{ws_id}:{day}")).collect();
    assert_eq!(daily.len(), 1, "{digests:?}");
    assert!(daily[0].1.contains("gap reports saved between"), "{daily:?}");

    let _ = sqlx::query("DELETE FROM alert_events WHERE user_id = $1").bind(user_id).execute(&pool).await;
    let _ = sqlx::query("DELETE FROM backtest_paper_gap_reports WHERE workspace_id = $1")
        .bind(ws_id)
        .execute(&pool)
        .await;
}
