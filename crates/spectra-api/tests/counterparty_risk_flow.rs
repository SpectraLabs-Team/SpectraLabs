//! Integration tests for PR 2: Institutional Counterparty Credit Risk (CCR) API.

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
async fn counterparty_risk_sample_analyze_stress_and_methodology_flow() {
    let app = test_app();

    let (status, sample) = call(&app, "GET", "/api/v1/risk/counterparty/sample", "").await;
    assert_eq!(status, 200);
    assert_eq!(sample["data_origin"], "illustrative_sample");
    let trades = sample["trades"].as_array().unwrap();
    assert_eq!(trades.len(), 5);

    let payload = json!({
        "trades": trades,
        "config": { "pfe_confidence": 0.99, "horizon_years": 5.0, "simulations": 500, "seed": 42 }
    });
    let (status, analysis) =
        call(&app, "POST", "/api/v1/risk/counterparty/analyze", &payload.to_string()).await;
    assert_eq!(status, 200);
    assert_eq!(analysis["summary"]["trade_count"], 5);
    assert!(
        analysis["summary"]["aggregate_peak_pfe"].as_f64().unwrap()
            > analysis["summary"]["aggregate_epe"].as_f64().unwrap()
    );
    assert!(analysis["summary"]["netting_benefit_pct"].as_f64().unwrap() > 0.0);
    assert!(!analysis["exposure_profile"].as_array().unwrap().is_empty());

    let (status, stress) = call(&app, "POST", "/api/v1/risk/counterparty/stress", &payload.to_string()).await;
    assert_eq!(status, 200);
    assert_eq!(stress["stress_scenarios"].as_array().unwrap().len(), 3);

    let (status, meth) = call(&app, "GET", "/api/v1/risk/counterparty/methodology", "").await;
    assert_eq!(status, 200);
    assert_eq!(meth["module"], "counterparty_credit_risk");
}
