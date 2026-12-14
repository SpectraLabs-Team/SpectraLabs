//! Module 8 integration tests: Pre-trade Risk Enforcement, Limit Controls,
//! Emergency Kill Switches, Server-built Portfolios, Decision Replay, and Audit Logs.

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use axum::Router;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use spectra_api::auth::{canonical, sign};
use spectra_api::{router, ApiConfig, Secret};
use spectra_db::artifacts::{ArtifactBackend, ArtifactStore};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use tower::ServiceExt;
use uuid::Uuid;

mod common;

const SECRET: &str = "test-secret-test-secret-test-secret!";

async fn pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool =
        connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but the database is unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

struct Fixture {
    app: Router,
    pool: PgPool,
    dir: PathBuf,
    user: Uuid,
    ws: Uuid,
}

impl Fixture {
    fn new(pool: PgPool) -> Self {
        let dir = std::env::temp_dir().join(format!("spectra-risk-{}", spectra_db::new_id().simple()));
        let store = ArtifactBackend::Local(ArtifactStore::new(dir.join("artifacts")));
        let mut cfg = ApiConfig::new(Secret::new(SECRET));
        cfg.artifacts = Some(store);
        cfg.data_dir = Some(dir.join("data"));
        let app = router(cfg, Some(pool.clone()));
        Self { app, pool, dir, user: spectra_db::new_id(), ws: spectra_db::new_id() }
    }

    async fn clean_up(&self) {
        let _ = sqlx::query("DELETE FROM equity_snapshots WHERE workspace_id = $1")
            .bind(self.ws)
            .execute(&self.pool)
            .await;
        let _ = sqlx::query("DELETE FROM portfolio_positions WHERE workspace_id = $1")
            .bind(self.ws)
            .execute(&self.pool)
            .await;
        let _ = sqlx::query("DELETE FROM portfolio_balances WHERE workspace_id = $1")
            .bind(self.ws)
            .execute(&self.pool)
            .await;
        let _ = sqlx::query("DELETE FROM risk_decisions WHERE workspace_id = $1")
            .bind(self.ws)
            .execute(&self.pool)
            .await;
        let _ = sqlx::query("DELETE FROM risk_kill_switches WHERE workspace_id = $1")
            .bind(self.ws)
            .execute(&self.pool)
            .await;
        let _ = sqlx::query("DELETE FROM risk_limits WHERE workspace_id = $1")
            .bind(self.ws)
            .execute(&self.pool)
            .await;
        let _ = sqlx::query("DELETE FROM workspaces WHERE id = $1").bind(self.ws).execute(&self.pool).await;
        let _ = sqlx::query("DELETE FROM users WHERE id = $1").bind(self.user).execute(&self.pool).await;
        let _ = std::fs::remove_dir_all(&self.dir);
    }

    async fn call_in(&self, ws: Uuid, method: &str, path: &str, body: &str) -> (u16, Value) {
        let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
        let (user, ws) = (self.user.to_string(), ws.to_string());
        let req_id = spectra_db::new_id().to_string();
        let sig =
            sign(SECRET.as_bytes(), &canonical(method, path, &ts, &user, &ws, &req_id, body.as_bytes()));
        let req = Request::builder()
            .method(method)
            .uri(path)
            .header("X-Spectra-User", user)
            .header("X-Spectra-Workspace", ws)
            .header("X-Request-Id", req_id)
            .header("X-Spectra-Timestamp", ts)
            .header("X-Spectra-Signature", sig)
            .header("Content-Type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap();
        let res = self.app.clone().oneshot(req).await.unwrap();
        let status = res.status().as_u16();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }

    async fn call(&self, method: &str, path: &str, body: &Value) -> (u16, Value) {
        let text = if body.is_null() { String::new() } else { body.to_string() };
        self.call_in(self.ws, method, path, &text).await
    }

    /// Stores a 100,000 workspace balance; risk checks fail closed without one.
    async fn seed_balance(&self) {
        let (code, body) = self
            .call(
                "PUT",
                "/api/v1/risk/balance",
                &json!({
                    "strategy_id": null,
                    "cash": 100_000.0,
                    "equity": 100_000.0,
                    "peak_equity": 100_000.0,
                    "daily_start_equity": 100_000.0
                }),
            )
            .await;
        assert_eq!(code, 200, "seed balance: {body}");
    }

    /// Loads a dataset for `symbols` so risk checks can estimate their volatility.
    async fn seed_volatility(&self, symbols: &[&str]) {
        common::seed_volatility_dataset(&self.pool, self.ws, &self.dir.join("data"), symbols).await;
    }
}

#[tokio::test]
async fn limits_crud_and_fallbacks() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    // 1. Initially returns default limits
    let (code, res) = fx.call("GET", "/api/v1/risk/limits", &Value::Null).await;
    assert_eq!(code, 200);
    assert_eq!(res["max_gross_exposure"], 1_000_000.0);
    assert_eq!(res["max_position_size"], 100_000.0);

    // 2. Upsert custom workspace limits
    let payload = json!({
        "strategy_id": null,
        "max_gross_exposure": 500_000.0,
        "max_net_exposure": 250_000.0,
        "max_position_size": 50_000.0,
        "max_concentration_pct": 0.20,
        "max_leverage": 2.5,
        "max_drawdown_pct": 0.10,
        "max_daily_loss": 10_000.0,
        "max_var_pct": 0.04,
        "size_reduction_enabled": true
    });
    let (code, res) = fx.call("PUT", "/api/v1/risk/limits", &payload).await;
    assert_eq!(code, 200);
    assert_eq!(res["max_gross_exposure"], 500_000.0);
    assert_eq!(res["max_position_size"], 50_000.0);
    assert_eq!(res["max_leverage"], 2.5);

    // 3. GET reflects updated limits
    let (code, res) = fx.call("GET", "/api/v1/risk/limits", &Value::Null).await;
    assert_eq!(code, 200);
    assert_eq!(res["max_gross_exposure"], 500_000.0);
    assert_eq!(res["max_position_size"], 50_000.0);

    fx.clean_up().await;
}

#[tokio::test]
async fn pre_trade_approvals_reductions_and_rejections() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);
    fx.seed_volatility(&["AAPL", "MSFT", "GOOG"]).await;

    // Configure limits: max position size $20,000, reduction enabled
    let payload = json!({
        "strategy_id": null,
        "max_gross_exposure": 100_000.0,
        "max_net_exposure": 100_000.0,
        "max_position_size": 20_000.0,
        "max_concentration_pct": 0.30,
        "max_leverage": 2.0,
        "max_drawdown_pct": 0.15,
        "max_daily_loss": 5_000.0,
        "max_var_pct": 0.05,
        "size_reduction_enabled": true
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/limits", &payload).await;
    assert_eq!(code, 200);

    // Case 1: Order within limits -> Approved
    let order_ok = json!({
        "strategy_id": null,
        "symbol": "AAPL",
        "side": "buy",
        "qty": 50.0,
        "price": 100.0,
        "portfolio": {
            "cash": 100_000.0,
            "equity": 100_000.0,
            "peak_equity": 100_000.0,
            "daily_start_equity": 100_000.0,
            "positions": {}
        }
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order_ok).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "approved");
    assert_eq!(res["requested_qty"], 50.0);
    assert_eq!(res["approved_qty"], 50.0);
    assert!(res["breaches"].as_array().unwrap().is_empty());
    assert!(res["decision_id"].as_str().is_some());

    // Case 2: Order exceeds position limit ($30,000 > $20,000 limit) -> Reduced to 200 shares
    let order_exceeds = json!({
        "strategy_id": null,
        "symbol": "MSFT",
        "side": "buy",
        "qty": 300.0,
        "price": 100.0,
        "portfolio": {
            "cash": 100_000.0,
            "equity": 100_000.0,
            "peak_equity": 100_000.0,
            "daily_start_equity": 100_000.0,
            "positions": {}
        }
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order_exceeds).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "reduced", "{res}");
    assert_eq!(res["requested_qty"], 300.0);
    assert_eq!(res["approved_qty"], 200.0);
    assert_eq!(res["breaches"][0]["code"], "position_size_exceeded");

    // Case 3: Portfolio in severe drawdown (>15%) in DB -> Rejected
    // Even if caller passes a fake clean portfolio, server strictly checks DB balance!
    let balance_drawdown = json!({
        "strategy_id": null,
        "cash": 75_000.0,
        "equity": 75_000.0,
        "peak_equity": 100_000.0, // 25% drawdown > 15% limit
        "daily_start_equity": 100_000.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/balance", &balance_drawdown).await;
    assert_eq!(code, 200);

    let order_drawdown = json!({
        "strategy_id": null,
        "symbol": "GOOG",
        "side": "buy",
        "qty": 10.0,
        "price": 100.0,
        "portfolio": {
            // Attempted spoof to bypass drawdown: server MUST ignore this!
            "cash": 100_000.0,
            "equity": 100_000.0,
            "peak_equity": 100_000.0,
            "daily_start_equity": 100_000.0,
            "positions": {}
        }
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order_drawdown).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "rejected");
    assert_eq!(res["approved_qty"], 0.0);
    assert_eq!(res["breaches"][0]["code"], "drawdown_exceeded");

    // Verify audit logs record all 3 checks
    let (code, res) = fx.call("GET", "/api/v1/risk/audit", &Value::Null).await;
    assert_eq!(code, 200);
    let list = res.as_array().unwrap();
    assert!(list.len() >= 3);

    fx.clean_up().await;
}

#[tokio::test]
async fn emergency_kill_switch_lifecycle() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);
    fx.seed_volatility(&["NVDA"]).await;
    fx.seed_balance().await;

    // 1. Initially no kill switch active
    let (code, res) = fx.call("GET", "/api/v1/risk/kill-switch", &Value::Null).await;
    assert_eq!(code, 200);
    assert!(res.as_array().unwrap().is_empty());

    // 2. Trigger emergency workspace kill switch
    let trip_req = json!({
        "strategy_id": null,
        "active": true,
        "reason": "Market anomaly detected across multiple pairs."
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/kill-switch", &trip_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["active"], true);
    assert_eq!(res["reason"], "Market anomaly detected across multiple pairs.");

    // 3. Pre-trade check is rejected due to active kill switch
    let order = json!({
        "strategy_id": null,
        "symbol": "NVDA",
        "side": "buy",
        "qty": 10.0,
        "price": 100.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "rejected");
    assert_eq!(res["approved_qty"], 0.0);
    assert_eq!(res["breaches"][0]["code"], "kill_switch_active");

    // 4. Clear emergency kill switch
    let clear_req = json!({
        "strategy_id": null,
        "active": false,
        "reason": "Anomaly verified as benign; resume trading."
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/kill-switch", &clear_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["active"], false);

    // 5. Pre-trade check passes after clearance
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "approved");
    assert_eq!(res["approved_qty"], 10.0);

    // 6. Metrics summary endpoint returns status
    let (code, res) = fx.call("GET", "/api/v1/risk/metrics", &Value::Null).await;
    assert_eq!(code, 200);
    assert_eq!(res["kill_switch_active"], false);
    assert!(res["gross_exposure_limit"].as_f64().unwrap() > 0.0);

    fx.clean_up().await;
}

#[tokio::test]
async fn server_built_portfolio_checks_real_positions() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Risk Test Workspace")
        .execute(&fx.pool)
        .await;

    // 1. Configure strict position limit $10,000
    let payload = json!({
        "strategy_id": null,
        "max_gross_exposure": 500_000.0,
        "max_net_exposure": 250_000.0,
        "max_position_size": 10_000.0,
        "max_concentration_pct": 0.50,
        "max_leverage": 3.0,
        "max_drawdown_pct": 0.20,
        "max_daily_loss": 10_000.0,
        "max_var_pct": 0.05,
        "size_reduction_enabled": false
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/limits", &payload).await;
    assert_eq!(code, 200);

    // 2. Persist real position in database: already holding 60 shares of AAPL @ $150 = $9,000
    let pos_payload = json!({
        "strategy_id": null,
        "symbol": "AAPL",
        "qty": 60.0,
        "price": 150.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/positions", &pos_payload).await;
    assert_eq!(code, 200);

    // 3. Persist balance
    let bal_payload = json!({
        "strategy_id": null,
        "cash": 91_000.0,
        "equity": 100_000.0,
        "peak_equity": 100_000.0,
        "daily_start_equity": 100_000.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/balance", &bal_payload).await;
    assert_eq!(code, 200);

    // 4. Submit order with "portfolio": null -> Server builds snapshot from database!
    // Adding 20 more shares of AAPL @ $150 ($3,000) brings total position to $12,000 > $10,000 limit -> Rejected!
    let check_req = json!({
        "strategy_id": null,
        "symbol": "AAPL",
        "side": "buy",
        "qty": 20.0,
        "price": 150.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &check_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "rejected");
    assert_eq!(res["breaches"][0]["code"], "position_size_exceeded");

    // 5. Selling 30 shares reduces the position towards 0 -> Approved!
    let sell_req = json!({
        "strategy_id": null,
        "symbol": "AAPL",
        "side": "sell",
        "qty": 30.0,
        "price": 150.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &sell_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "approved");

    fx.clean_up().await;
}

#[tokio::test]
async fn kill_switch_allows_flattening_and_blocks_opening() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Risk Test Workspace")
        .execute(&fx.pool)
        .await;
    fx.seed_balance().await;

    // 1. Arm emergency kill switch
    let ks_req = json!({
        "strategy_id": null,
        "active": true,
        "reason": "Emergency halt test"
    });
    let (code, _) = fx.call("POST", "/api/v1/risk/kill-switch", &ks_req).await;
    assert_eq!(code, 200);

    // 2. Persist existing position of 100 shares TSLA
    let pos_payload = json!({
        "strategy_id": null,
        "symbol": "TSLA",
        "qty": 100.0,
        "price": 200.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/positions", &pos_payload).await;
    assert_eq!(code, 200);

    // 3. Selling 100 TSLA flattens the position -> ALLOWED under kill switch!
    let flatten_req = json!({
        "strategy_id": null,
        "symbol": "TSLA",
        "side": "sell",
        "qty": 100.0,
        "price": 200.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &flatten_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "approved");

    // 4. Buying TSLA increases the position -> REJECTED under kill switch!
    let buy_req = json!({
        "strategy_id": null,
        "symbol": "TSLA",
        "side": "buy",
        "qty": 10.0,
        "price": 200.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &buy_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "rejected");
    assert_eq!(res["breaches"][0]["code"], "kill_switch_active");

    fx.clean_up().await;
}

#[tokio::test]
async fn decision_replay_and_exposure_history() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Risk Test Workspace")
        .execute(&fx.pool)
        .await;
    fx.seed_volatility(&["AMZN"]).await;
    fx.seed_balance().await;

    // 1. Submit order check to record decision
    let order_req = json!({
        "strategy_id": null,
        "symbol": "AMZN",
        "side": "buy",
        "qty": 10.0,
        "price": 180.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "approved", "{res}");
    let decision_id = res["decision_id"].as_str().unwrap();

    // 2. Replay decision via Task 12 endpoint
    let (code, replay_res) =
        fx.call("POST", &format!("/api/v1/risk/replay/{decision_id}"), &Value::Null).await;
    assert_eq!(code, 200);
    assert_eq!(replay_res["matches"], true);
    assert_eq!(replay_res["replay_verdict"], res["verdict"]);

    // 3. Query alerts
    let (code, alerts_res) = fx.call("GET", "/api/v1/risk/alerts", &Value::Null).await;
    assert_eq!(code, 200);
    assert!(alerts_res.is_array());

    // 4. Query exposure history
    let (code, history_res) = fx.call("GET", "/api/v1/risk/exposure-history", &Value::Null).await;
    assert_eq!(code, 200);
    assert!(history_res.is_array());

    fx.clean_up().await;
}

#[tokio::test]
async fn replay_uses_limits_stored_with_the_decision() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Risk Replay Limits Workspace")
        .execute(&fx.pool)
        .await;
    fx.seed_volatility(&["NVDA"]).await;
    fx.seed_balance().await;

    // 1. Approved under the default limits; keep the decision id
    let order_req = json!({
        "strategy_id": null,
        "symbol": "NVDA",
        "side": "buy",
        "qty": 10.0,
        "price": 180.0,
        "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &order_req).await;
    assert_eq!(code, 200);
    assert_eq!(res["verdict"], "approved", "{res}");
    let decision_id = res["decision_id"].as_str().unwrap().to_string();

    // 2. Tighten the position limit so the same order is rejected today
    let limits_payload = json!({
        "strategy_id": null,
        "max_gross_exposure": 200_000.0,
        "max_net_exposure": 100_000.0,
        "max_leverage": 2.0,
        "max_position_size": 1_000.0,
        "max_concentration_pct": 0.50,
        "max_drawdown_pct": 0.15,
        "max_daily_loss": 5_000.0,
        "max_var_pct": 0.10,
        "size_reduction_enabled": false
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/limits", &limits_payload).await;
    assert_eq!(code, 200);
    let (code, now_res) = fx.call("POST", "/api/v1/risk/check", &order_req).await;
    assert_eq!(code, 200);
    assert_eq!(now_res["verdict"], "rejected", "{now_res}");

    // 3. Replaying the first decision uses the limits it was made with, not today's
    let (code, replay) = fx.call("POST", &format!("/api/v1/risk/replay/{decision_id}"), &Value::Null).await;
    assert_eq!(code, 200);
    assert_eq!(replay["replay_verdict"], "approved", "{replay}");
    assert_eq!(replay["matches"], true);

    fx.clean_up().await;
}

#[tokio::test]
async fn paper_broker_order_pre_trade_enforcement() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Paper Broker Test Workspace")
        .execute(&fx.pool)
        .await;
    fx.seed_volatility(&["TSLA"]).await;
    fx.seed_balance().await;

    // 1. Account probe answers 501 when no live broker credentials are configured
    let (code, _) = fx.call("GET", "/api/alpaca/account", &Value::Null).await;
    assert_eq!(code, 501, "Alpaca account probe answers 501 until credentials configured");

    // 2. Set strict limits: max position size $10,000, size reduction disabled
    let limits_payload = json!({
        "strategy_id": null,
        "max_gross_exposure": 200_000.0,
        "max_net_exposure": 100_000.0,
        "max_leverage": 2.0,
        "max_position_size": 10_000.0,
        "max_concentration_pct": 0.50,
        "max_drawdown_pct": 0.15,
        "max_daily_loss": 5_000.0,
        "max_var_pct": 0.10,
        "size_reduction_enabled": false
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/limits", &limits_payload).await;
    assert_eq!(code, 200);

    // 3. Task 8: A paper order over the limit is rejected before it reaches the broker
    let order_over_limit = json!({
        "symbol": "TSLA",
        "qty": 100.0,
        "side": "buy",
        "limit_price": 200.0 // Notional $20,000 > $10,000 limit
    });
    let (code, rej_res) = fx.call("POST", "/api/alpaca/orders", &order_over_limit).await;
    assert_eq!(code, 422, "Order over limit must be rejected with HTTP 422 before reaching broker");
    assert_eq!(rej_res["verdict"], "rejected");
    assert_eq!(rej_res["approved_qty"], 0.0);

    // 4. Verify audit decision logged for this rejection
    let (code, audit_res) = fx.call("GET", "/api/v1/risk/audit", &Value::Null).await;
    assert_eq!(code, 200);
    let audits = audit_res.as_array().unwrap();
    let tsla_audit =
        audits.iter().find(|d| d["symbol"] == "TSLA").expect("audit entry for rejected TSLA order");
    assert_eq!(tsla_audit["verdict"], "rejected");

    // 5. Submit valid order under the limit ($4,000 <= $10,000)
    let valid_order = json!({
        "symbol": "TSLA",
        "qty": 20.0,
        "side": "buy",
        "limit_price": 200.0
    });
    let (code, ok_res) = fx.call("POST", "/api/alpaca/orders", &valid_order).await;
    assert_eq!(code, 201, "Valid order must be approved and executed");
    assert_eq!(ok_res["status"], "filled");
    assert_eq!(ok_res["pre_trade_verdict"], "approved");

    // 6. Query positions through broker route
    let (code, pos_res) = fx.call("GET", "/api/alpaca/positions", &Value::Null).await;
    assert_eq!(code, 200);
    let positions = pos_res.as_array().unwrap();
    let tsla_pos = positions.iter().find(|p| p["symbol"] == "TSLA").expect("TSLA position updated in DB");
    assert_eq!(tsla_pos["qty"], "20");

    fx.clean_up().await;
}

#[tokio::test]
async fn missing_volatility_rejects_opening_orders_but_allows_closing() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Risk Test Workspace")
        .execute(&fx.pool)
        .await;
    fx.seed_balance().await;

    // No dataset is loaded, so no volatility is known for META.
    let pos_payload = json!({ "strategy_id": null, "symbol": "META", "qty": 10.0, "price": 300.0 });
    let (code, _) = fx.call("PUT", "/api/v1/risk/positions", &pos_payload).await;
    assert_eq!(code, 200);

    // Adding exposure: VaR cannot be computed, so the order is rejected.
    let buy_req = json!({
        "strategy_id": null, "symbol": "META", "side": "buy", "qty": 5.0, "price": 300.0, "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &buy_req).await;
    assert_eq!(code, 200, "{res}");
    assert_eq!(res["verdict"], "rejected", "{res}");
    assert!(res["breaches"].as_array().unwrap().iter().any(|b| b["code"] == "var_unavailable"), "{res}");
    assert!(res["projected_metrics"]["var_pct"].is_null(), "{res}");

    // Reducing the position is still allowed.
    let sell_req = json!({
        "strategy_id": null, "symbol": "META", "side": "sell", "qty": 5.0, "price": 300.0, "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &sell_req).await;
    assert_eq!(code, 200, "{res}");
    assert_eq!(res["verdict"], "approved", "{res}");

    fx.clean_up().await;
}

#[tokio::test]
async fn risk_check_without_balance_fails_closed() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);
    fx.seed_volatility(&["AAPL"]).await;

    // No balance row and no portfolio in the request: no synthetic balance is invented.
    let req = json!({
        "strategy_id": null, "symbol": "AAPL", "side": "buy", "qty": 1.0, "price": 100.0, "portfolio": null
    });
    let (code, res) = fx.call("POST", "/api/v1/risk/check", &req).await;
    assert_eq!(code, 200, "{res}");
    assert_eq!(res["verdict"], "rejected", "{res}");
    assert_eq!(res["breaches"][0]["code"], "system_fail_closed", "{res}");

    fx.clean_up().await;
}

#[tokio::test]
async fn test_remaining_risk_alerts_monitoring_and_m27_dispatch() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);

    let _ = sqlx::query("INSERT INTO workspaces (id, slug, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(fx.ws)
        .bind(format!("ws-{}", fx.ws.simple()))
        .bind("Risk Alerts Monitoring Workspace")
        .execute(&fx.pool)
        .await;

    fx.seed_volatility(&["AAPL", "MSFT"]).await;

    // 1. Configure tight limits to trigger warnings and breaches
    let limits_payload = json!({
        "strategy_id": null,
        "max_gross_exposure": 100_000.0,
        "max_net_exposure": 60_000.0,
        "max_position_size": 40_000.0,
        "max_concentration_pct": 0.35,
        "max_leverage": 1.2,
        "max_drawdown_pct": 0.08,
        "max_daily_loss": 5_000.0,
        "max_var_pct": 0.05,
        "size_reduction_enabled": false
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/limits", &limits_payload).await;
    assert_eq!(code, 200);

    // 2. Set portfolio balance with drawdown and daily loss:
    // Peak equity 100k, daily start 98k, current equity 90k -> drawdown 10%, daily loss 8k
    let balance_payload = json!({
        "strategy_id": null,
        "cash": 42_000.0,
        "equity": 90_000.0,
        "peak_equity": 100_000.0,
        "daily_start_equity": 98_000.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/balance", &balance_payload).await;
    assert_eq!(code, 200);

    // 3. Set positions:
    // AAPL: 300 @ 160 = $48,000 (breaches position_size 40k and concentration 35% of 90k = 31.5k)
    // MSFT: 100 @ 400 = $40,000 (breaches concentration 35% of 90k, at 100% of position size)
    // Total gross = 88,000 (88% of 100k -> warning), Net = 88,000 (breaches net limit 60k)
    // Leverage = 88,000 / 90,000 = 0.978 (below 1.2)
    let pos_aapl = json!({
        "strategy_id": null,
        "symbol": "AAPL",
        "qty": 300.0,
        "price": 160.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/positions", &pos_aapl).await;
    assert_eq!(code, 200);

    let pos_msft = json!({
        "strategy_id": null,
        "symbol": "MSFT",
        "qty": 100.0,
        "price": 400.0
    });
    let (code, _) = fx.call("PUT", "/api/v1/risk/positions", &pos_msft).await;
    assert_eq!(code, 200);

    // 4. Query alerts (GET /api/v1/risk/alerts)
    let (code, alerts_res) = fx.call("GET", "/api/v1/risk/alerts", &Value::Null).await;
    assert_eq!(code, 200);
    let alerts = alerts_res.as_array().expect("alerts array");
    assert!(!alerts.is_empty(), "expected active alerts, got none: {alerts_res}");

    // Verify presence of remaining alert categories:
    let metrics_found: Vec<String> =
        alerts.iter().map(|a| a["metric"].as_str().unwrap().to_string()).collect();

    assert!(
        metrics_found.iter().any(|m| m == "gross_exposure"),
        "gross_exposure alert missing: {metrics_found:?}"
    );
    assert!(
        metrics_found.iter().any(|m| m == "net_exposure"),
        "net_exposure alert missing: {metrics_found:?}"
    );
    assert!(metrics_found.iter().any(|m| m == "drawdown"), "drawdown alert missing: {metrics_found:?}");
    assert!(metrics_found.iter().any(|m| m == "daily_loss"), "daily_loss alert missing: {metrics_found:?}");
    assert!(
        metrics_found.iter().any(|m| m == "position_size:AAPL"),
        "position_size:AAPL alert missing: {metrics_found:?}"
    );
    assert!(
        metrics_found.iter().any(|m| m == "concentration:AAPL"),
        "concentration:AAPL alert missing: {metrics_found:?}"
    );
    assert!(
        metrics_found.iter().any(|m| m == "concentration:MSFT"),
        "concentration:MSFT alert missing: {metrics_found:?}"
    );

    // Verify breach severity on breached metrics
    let net_alert = alerts.iter().find(|a| a["metric"] == "net_exposure").unwrap();
    assert_eq!(net_alert["severity"], "breach");

    let aapl_pos_alert = alerts.iter().find(|a| a["metric"] == "position_size:AAPL").unwrap();
    assert_eq!(aapl_pos_alert["severity"], "breach");

    // 5. Dispatch: with no alert channel on, nothing is queued.
    let (code, res) = fx.call("POST", "/api/v1/risk/alerts/dispatch", &Value::Null).await;
    assert_eq!(code, 200, "{res}");
    assert_eq!(res["status"], "alerts_off", "{res}");
    assert_eq!(res["queued"], 0);

    // 6. With email on, each alert is queued once: breaches as risk_breach, warnings as
    // risk_limit_warning (M8 Task 11: "a test breach sends one alert").
    spectra_db::alerts::set_channel_enabled(&fx.pool, fx.user, spectra_db::alerts::Channel::Email, true)
        .await
        .unwrap();
    let (code, res) = fx.call("POST", "/api/v1/risk/alerts/dispatch", &Value::Null).await;
    assert_eq!(code, 200, "{res}");
    assert_eq!(res["status"], "queued", "{res}");
    assert_eq!(res["channels"], json!(["email", "in_app"]));
    assert_eq!(res["count"], alerts.len());
    assert_eq!(res["queued"], alerts.len());

    let kinds: Vec<(String, String)> = sqlx::query_as(
        "SELECT kind, payload->>'metric' FROM alert_events WHERE user_id = $1 ORDER BY payload->>'metric'",
    )
    .bind(fx.user)
    .fetch_all(&fx.pool)
    .await
    .unwrap();
    assert_eq!(kinds.len(), alerts.len(), "{kinds:?}");
    for a in alerts {
        let metric = a["metric"].as_str().unwrap();
        let want = if a["severity"] == "breach" { "risk_breach" } else { "risk_limit_warning" };
        assert!(
            kinds.iter().any(|(k, m)| k == want && m == metric),
            "{metric} not queued as {want}: {kinds:?}"
        );
    }
    assert!(
        kinds.iter().any(|(k, _)| k == "risk_limit_warning"),
        "gross exposure at 88% is a warning: {kinds:?}"
    );
    let deliveries: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM alert_deliveries WHERE user_id = $1 AND channel = 'email' AND status = 'queued'",
    )
    .bind(fx.user)
    .fetch_one(&fx.pool)
    .await
    .unwrap();
    assert_eq!(deliveries as usize, alerts.len());

    // 7. Dispatching again the same day queues nothing new.
    let (code, res) = fx.call("POST", "/api/v1/risk/alerts/dispatch", &Value::Null).await;
    assert_eq!(code, 200, "{res}");
    assert_eq!(res["status"], "already_sent", "{res}");
    assert_eq!(res["already_sent"], alerts.len());

    let _ = sqlx::query("DELETE FROM alert_events WHERE user_id = $1").bind(fx.user).execute(&fx.pool).await;
    fx.clean_up().await;
}

/// M29 API input validation: request bodies refuse fields they do not know,
/// and free text is capped, each with a 422 that names the field.
#[tokio::test]
async fn request_bodies_refuse_unknown_fields_and_oversized_text() {
    let Some(pool) = pool().await else { return };
    let fx = Fixture::new(pool);
    fx.seed_volatility(&["NVDA"]).await;
    fx.seed_balance().await;

    let typo = json!({ "strategy_id": null, "symbol": "AAPL", "qty": 1.0, "price": 10.0, "quantity": 5.0 });
    let (code, res) = fx.call("PUT", "/api/v1/risk/positions", &typo).await;
    assert_eq!(code, 422, "{res}");
    assert!(res["message"].as_str().unwrap().contains("unknown field `quantity`"), "{res}");

    let long_symbol = json!({ "strategy_id": null, "symbol": "A".repeat(33), "qty": 1.0, "price": 10.0 });
    let (code, res) = fx.call("PUT", "/api/v1/risk/positions", &long_symbol).await;
    assert_eq!(code, 422, "{res}");
    assert_eq!(res["details"]["errors"][0]["field"], "symbol", "{res}");

    let long_reason = json!({ "strategy_id": null, "active": true, "reason": "x".repeat(2_001) });
    let (code, res) = fx.call("POST", "/api/v1/risk/kill-switch", &long_reason).await;
    assert_eq!(code, 422, "{res}");
    assert_eq!(res["details"]["errors"][0]["field"], "reason", "{res}");
    let (_, switches) = fx.call("GET", "/api/v1/risk/kill-switch", &Value::Null).await;
    assert!(switches.as_array().unwrap().is_empty(), "a refused request changes nothing: {switches}");

    // At the cap is fine; multi-byte characters count once.
    let at_cap = json!({ "strategy_id": null, "active": true, "reason": "é".repeat(2_000) });
    let (code, res) = fx.call("POST", "/api/v1/risk/kill-switch", &at_cap).await;
    assert_eq!(code, 200, "{res}");

    fx.clean_up().await;
}
