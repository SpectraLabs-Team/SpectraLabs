//! Integration tests for Enterprise Institutional Suite (Phases 1-4).

use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use axum::Router;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use spectra_api::auth::{canonical, sign};
use spectra_api::{router, ApiConfig, Secret};
use tower::ServiceExt;
use uuid::Uuid;

const SECRET: &str = "test-secret-test-secret-test-secret!";

fn test_app() -> Router {
    router(ApiConfig::new(Secret::new(SECRET)), None)
}

async fn call(app: &Router, method: &str, path: &str, body: &str) -> (u16, Value) {
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
    let user = Uuid::nil().to_string();
    let ws = Uuid::nil().to_string();
    let req_id = spectra_db::new_id().to_string();
    let sig = sign(SECRET.as_bytes(), &canonical(method, path, &ts, &user, &ws, &req_id, body.as_bytes()));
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
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status().as_u16();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let val = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, val)
}

#[tokio::test]
async fn enterprise_phases_1_to_4_end_to_end() {
    let app = test_app();

    // Phase 1: RBAC & Maker-Checker
    let (st, roles) = call(&app, "GET", "/api/v1/enterprise/rbac/roles", "").await;
    assert_eq!(st, 200);
    assert_eq!(roles["roles"].as_array().unwrap().len(), 4);

    let same_user = json!({
        "strategy_id": "STRAT-1",
        "strategy_name": "Momentum Alpha",
        "requester_id": "u1",
        "requester_role": "quant_researcher",
        "approver_id": "u1",
        "approver_role": "portfolio_manager",
        "holdout_passed": true,
        "survival_checks_passed": 9,
        "survival_checks_total": 9
    });
    let (st, rej) = call(&app, "POST", "/api/v1/enterprise/approvals/check", &same_user.to_string()).await;
    assert_eq!(st, 200);
    assert_eq!(rej["approved"], false);

    // Phase 2: Model Card & EOD Batch
    let eod = json!({
        "book_name": "Institutional Global Macro",
        "positions": [
            {"symbol": "AAPL", "quantity": 1000.0, "price": 195.0},
            {"symbol": "MSFT", "quantity": 500.0, "price": 420.0}
        ],
        "var_limit_usd": 25000.0,
        "simulations": 2000
    });
    let (st, eod_res) = call(&app, "POST", "/api/v1/enterprise/eod-batch/run", &eod.to_string()).await;
    assert_eq!(st, 200);
    assert!(eod_res["var_99_1d_usd"].as_f64().unwrap() > 0.0);

    // Phase 3: FIX Staging, Mandate Compliance & Multi-Sleeve Allocation
    let fix = json!({
        "fix_version": "4.4",
        "sender_comp_id": "SPECTRA_BUY",
        "target_comp_id": "BLOOMBERG_AIM",
        "orders": [{
            "cl_ord_id": "ORD-1001",
            "symbol": "AAPL",
            "side": "buy",
            "quantity": 500.0,
            "order_type": "limit",
            "limit_price": 195.5,
            "account": "FUND-ALPHA"
        }]
    });
    let (st, fix_res) = call(&app, "POST", "/api/v1/enterprise/fix/stage", &fix.to_string()).await;
    assert_eq!(st, 200);
    assert_eq!(fix_res["staged_count"], 1);
    assert!(fix_res["messages"][0]["fix_message_readable"].as_str().unwrap().contains("35=D"));

    let split = json!({
        "symbol": "AAPL",
        "total_shares": 1000,
        "sleeves": [
            {"account_id": "SL-1", "account_name": "Flagship Fund", "nav_usd": 60_000_000.0},
            {"account_id": "SL-2", "account_name": "UCITS Sleeve", "nav_usd": 40_000_000.0}
        ]
    });
    let (st, split_res) =
        call(&app, "POST", "/api/v1/enterprise/allocations/split", &split.to_string()).await;
    assert_eq!(st, 200);
    assert_eq!(split_res["reconciled_sum"], 1000);

    // Phase 4: Custody Reconciliation & Basel Pack
    let rec = json!({
        "feed_format": "ISO_20022_camt053",
        "internal_ledger": [{"account": "CUST-1", "symbol_or_ccy": "USD", "quantity_or_cash": 1_000_000.0}],
        "custody_statement": [{"account": "CUST-1", "symbol_or_ccy": "USD", "quantity_or_cash": 995_000.0}]
    });
    let (st, rec_res) = call(&app, "POST", "/api/v1/enterprise/reconcile/custody", &rec.to_string()).await;
    assert_eq!(st, 200);
    assert_eq!(rec_res["break_count"], 1);
}
