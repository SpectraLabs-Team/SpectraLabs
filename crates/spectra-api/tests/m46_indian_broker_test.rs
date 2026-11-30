use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

use spectra_api::auth::{canonical, sign};
use spectra_api::broker_adapters::{
    compute_indian_fo_taxes, compute_indian_option_chain, compute_multi_leg_payoff,
    map_venue_symbol_to_instrument, venue_options_support, LegRight, OptionLegSpec, OrderSide, VenueId,
};
use spectra_api::{router, ApiConfig, Secret};

const SECRET: &str = "test-secret-test-secret-test-secret!";
const WORKSPACE: &str = "0192f3a4-0000-7000-8000-000000000001";

fn test_app() -> axum::Router {
    router(ApiConfig::new(Secret::new(SECRET)), None)
}

fn signed_request(method: &str, path: &str, body_bytes: &[u8]) -> Request<Body> {
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
    let msg = canonical(method, path, &ts, "alice@example.com", WORKSPACE, "req-test-1", body_bytes);
    let sig = sign(SECRET.as_bytes(), &msg);
    let mut builder = Request::builder()
        .method(method)
        .uri(path)
        .header("x-spectra-user", "alice@example.com")
        .header("x-spectra-workspace", WORKSPACE)
        .header("x-request-id", "req-test-1")
        .header("x-spectra-timestamp", ts)
        .header("x-spectra-signature", sig);
    if !body_bytes.is_empty() {
        builder = builder.header("content-type", "application/json");
    }
    builder.body(Body::from(body_bytes.to_vec())).unwrap()
}

#[tokio::test]
async fn m46_indian_broker_status_and_sebi_preview_and_execute() {
    let app = test_app();

    // 1. Check status
    let resp = app.clone().oneshot(signed_request("GET", "/api/v1/broker/indian/status", b"")).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let status_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(status_json["execution_mode"], "paper");
    assert!(status_json["sebi_disclosure"].as_str().unwrap().contains("SEBI Non-Advisory"));

    // 2. Preview 1-Click SEBI order
    let preview_req = json!({
        "broker": "zerodha_kite",
        "symbol": "NIFTY26NOV24000CE",
        "side": "sell",
        "qty": 50.0,
        "price": 180.0,
        "spot": 24000.0,
        "days_to_expiry": 3.0
    });
    let resp = app
        .clone()
        .oneshot(signed_request(
            "POST",
            "/api/v1/broker/indian/order/preview",
            preview_req.to_string().as_bytes(),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let preview_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(preview_json["is_option"], true);
    assert!(preview_json["taxes"]["stt"].as_f64().unwrap() > 0.0);
    assert!(preview_json["slippage_bps"].as_f64().unwrap() >= 15.0);

    // 3. Reject execution without explicit SEBI 1-click confirmation
    let unconfirmed_req = json!({
        "broker": "dhan_hq",
        "symbol": "NIFTY26NOV24000CE",
        "side": "sell",
        "qty": 50.0,
        "price": 180.0,
        "sebi_confirmed": false
    });
    let resp = app
        .clone()
        .oneshot(signed_request(
            "POST",
            "/api/v1/broker/indian/order/execute",
            unconfirmed_req.to_string().as_bytes(),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::UNPROCESSABLE_ENTITY);

    // 4. Execute paper order with SEBI 1-click confirmation
    let confirmed_req = json!({
        "broker": "dhan_hq",
        "symbol": "NIFTY26NOV24000CE",
        "side": "sell",
        "qty": 50.0,
        "price": 180.0,
        "live": false,
        "sebi_confirmed": true
    });
    let resp = app
        .clone()
        .oneshot(signed_request(
            "POST",
            "/api/v1/broker/indian/order/execute",
            confirmed_req.to_string().as_bytes(),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::CREATED);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let exec_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(exec_json["status"], "FILLED_PAPER");
    assert_eq!(exec_json["sebi_confirmed"], true);
}

#[tokio::test]
async fn m46_indian_option_chain_and_payoff() {
    let app = test_app();
    let req = json!({
        "underlying": "NIFTY",
        "spot": 24000.0,
        "days_to_expiry": 4.0,
        "strikes_each_side": 3,
        "legs": [
            { "right": "call", "side": "sell", "strike": 24000.0, "premium": 160.0, "qty": 50.0 },
            { "right": "put", "side": "sell", "strike": 24000.0, "premium": 150.0, "qty": 50.0 }
        ]
    });
    let resp = app
        .oneshot(signed_request("POST", "/api/v1/broker/indian/options/chain", req.to_string().as_bytes()))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let chain_json: Value = serde_json::from_slice(&body).unwrap();
    let rows = chain_json["chain"].as_array().unwrap();
    assert_eq!(rows.len(), 7);
    let payoff = chain_json["payoff"].as_array().unwrap();
    assert!(!payoff.is_empty());
}

#[test]
fn m46_dhan_and_sensex_symbols_and_greeks() {
    assert_eq!(VenueId::parse("dhan"), Some(VenueId::DhanHq));
    assert!(venue_options_support(VenueId::DhanHq).supports_options);
    let sensex = map_venue_symbol_to_instrument(VenueId::DhanHq, "SENSEX26NOV80000CE").unwrap();
    assert_eq!(sensex.currency, "INR");
    assert_eq!(sensex.lot_size.to_f64(), 10.0);

    let chain = compute_indian_option_chain("BANKNIFTY", 52000.0, 5.0, 0.065, 0.16, 2).unwrap();
    assert_eq!(chain.len(), 5);
    assert_eq!(chain[2].strike, 52000.0);
    assert!(chain[2].call_delta > 0.4 && chain[2].call_delta < 0.7);

    let legs = vec![OptionLegSpec {
        right: LegRight::Call,
        side: OrderSide::Sell,
        strike: 24000.0,
        premium: 150.0,
        qty: 50.0,
    }];
    let payoff = compute_multi_leg_payoff(&legs, 24000.0, 0.05, 11);
    assert_eq!(payoff.len(), 11);

    let taxes = compute_indian_fo_taxes(true, false, 50.0, 180.0);
    assert!(taxes.total_regulatory_costs > 0.0);
}

#[tokio::test]
async fn m46_indian_broker_account_margins_and_kill_switch() {
    let app = test_app();

    // 1. Get Zerodha Kite account margins
    let resp = app
        .clone()
        .oneshot(signed_request("GET", "/api/v1/broker/indian/account?broker=zerodha_kite", b""))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let acc_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(acc_json["broker"], "zerodha_kite");
    assert_eq!(acc_json["currency"], "INR");

    // 2. Get DhanHQ account margins
    let resp = app
        .clone()
        .oneshot(signed_request("GET", "/api/v1/broker/indian/account?broker=dhan_hq", b""))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let dhan_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(dhan_json["broker"], "dhan_hq");
    assert_eq!(dhan_json["currency"], "INR");

    // 3. Trigger emergency kill switch
    let kill_req = json!({ "broker": "zerodha_kite" });
    let resp = app
        .oneshot(signed_request("POST", "/api/v1/broker/indian/kill-switch", kill_req.to_string().as_bytes()))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let kill_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(kill_json["ok"], true);
    assert_eq!(kill_json["status"], "disarmed");
}
