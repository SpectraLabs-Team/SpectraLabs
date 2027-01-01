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
    call_as(app, method, path, body, &Uuid::nil().to_string()).await
}

// Same as `call`, but lets a test act as a specific authenticated user (shared nil
// workspace), so maker-checker separation of duties can be exercised across two users.
async fn call_as(app: &Router, method: &str, path: &str, body: &str, user: &str) -> (u16, Value) {
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
    let user = user.to_string();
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

#[tokio::test]
async fn enterprise_status_and_stateful_maker_checker_dual_control() {
    let app = test_app();

    // 1. Honest status endpoint
    let (st, status) = call(&app, "GET", "/api/v1/enterprise/status", "").await;
    assert_eq!(st, 200);
    assert!(status["integrations"]["fix_gateway"]["status"].is_string());

    // 2. Create a stateful approval request
    let create_req = json!({
        "category": "reconciliation_resolution",
        "title": "Resolve $5k USD Cash Break",
        "resource_id": "CUST-1:USD",
        "summary": "Pending wire confirmed by custodian.",
        "maker_email": "alice@mathvest.dev",
        "maker_role": "compliance_auditor",
        "submit_immediately": true
    });
    // Two distinct authenticated users for maker vs checker (same workspace).
    let maker = Uuid::from_u128(0xA11CE).to_string();
    let checker = Uuid::from_u128(0xB0B).to_string();
    let (st, created) =
        call_as(&app, "POST", "/api/v1/enterprise/approvals", &create_req.to_string(), &maker).await;
    assert_eq!(st, 200);
    let req_id = created["request"]["id"].as_str().unwrap().to_string();
    assert_eq!(created["request"]["status"], "pending_approval");

    // 3. Cannot execute before approval
    let (st, _) = call(&app, "POST", &format!("/api/v1/enterprise/approvals/{req_id}/execute"), "").await;
    assert_eq!(st, 422);

    // 4. D-019: the authenticated maker cannot approve their own request even by typing a
    // DIFFERENT checker_email — separation of duties is bound to the session user, not the email.
    let self_approve = json!({
        "checker_email": "mallory@mathvest.dev",
        "checker_role": "portfolio_manager",
        "decision": "approve",
        "note": "self-approval attempt with a spoofed checker email"
    });
    let (st, _) = call_as(
        &app,
        "POST",
        &format!("/api/v1/enterprise/approvals/{req_id}/decision"),
        &self_approve.to_string(),
        &maker,
    )
    .await;
    assert_eq!(st, 403);

    // 5. An independent authenticated user approves, then executes
    let peer_approve = json!({
        "checker_email": "bob@mathvest.dev",
        "checker_role": "portfolio_manager",
        "decision": "approve",
        "note": "Verified against wire advice."
    });
    let (st, approved) = call_as(
        &app,
        "POST",
        &format!("/api/v1/enterprise/approvals/{req_id}/decision"),
        &peer_approve.to_string(),
        &checker,
    )
    .await;
    assert_eq!(st, 200);
    assert_eq!(approved["request"]["status"], "approved");

    let (st, executed) =
        call(&app, "POST", &format!("/api/v1/enterprise/approvals/{req_id}/execute"), "").await;
    assert_eq!(st, 200);
    assert_eq!(executed["request"]["status"], "executed");

    // 6. Draft request cannot skip straight to Approved/Rejected (422)
    let draft_req = json!({
        "category": "strategy_promotion",
        "title": "Draft Strategy Promotion",
        "resource_id": "STRAT-99",
        "summary": "Still preparing evidence.",
        "maker_email": "alice@mathvest.dev",
        "maker_role": "quant_researcher",
        "submit_immediately": false
    });
    let (st, draft) =
        call_as(&app, "POST", "/api/v1/enterprise/approvals", &draft_req.to_string(), &maker).await;
    assert_eq!(st, 200);
    let draft_id = draft["request"]["id"].as_str().unwrap().to_string();
    assert_eq!(draft["request"]["status"], "draft");

    // A different authenticated user still cannot decide a Draft (wrong state -> 422).
    let (st, _) = call_as(
        &app,
        "POST",
        &format!("/api/v1/enterprise/approvals/{draft_id}/decision"),
        &peer_approve.to_string(),
        &checker,
    )
    .await;
    assert_eq!(st, 422);

    // Submitting moves Draft -> PendingApproval, and submitting again returns 422
    let (st, submitted) =
        call(&app, "POST", &format!("/api/v1/enterprise/approvals/{draft_id}/submit"), "").await;
    assert_eq!(st, 200);
    assert_eq!(submitted["request"]["status"], "pending_approval");

    let (st, _) = call(&app, "POST", &format!("/api/v1/enterprise/approvals/{draft_id}/submit"), "").await;
    assert_eq!(st, 422);
}
