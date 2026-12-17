//! Integration tests for PR 1: Institutional Credit Risk Analytics API.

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
    let cfg = ApiConfig::new(Secret::new(SECRET));
    router(cfg, None)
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
        .header("X-Spectra-Timestamp", ts)
        .header("X-Request-Id", req_id)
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
async fn credit_risk_sample_analyze_stress_and_methodology_flow() {
    let app = test_app();

    // 1. Sample portfolio is explicitly labeled illustrative_sample
    let (status, sample) = call(&app, "GET", "/api/v1/risk/credit/sample", "").await;
    assert_eq!(status, 200);
    assert_eq!(sample["data_origin"], "illustrative_sample");
    let facilities = sample["facilities"].as_array().unwrap();
    assert_eq!(facilities.len(), 7);

    // 2. Analyze endpoint computes ECL, UL, concentration, migration, and stress scenarios
    let payload = json!({
        "facilities": facilities,
        "config": { "confidence": 0.999, "migration_horizon_years": 3 }
    });
    let (status, analysis) = call(&app, "POST", "/api/v1/risk/credit/analyze", &payload.to_string()).await;
    assert_eq!(status, 200);
    assert_eq!(analysis["summary"]["facility_count"], 7);
    assert!(analysis["summary"]["total_ead"].as_f64().unwrap() > 100_000_000.0);
    assert!(
        analysis["summary"]["total_ecl_lifetime"].as_f64().unwrap()
            > analysis["summary"]["total_ecl_12m"].as_f64().unwrap()
    );
    assert_eq!(analysis["migration"]["horizon_years"], 3);
    assert!(analysis["stress_scenarios"].as_array().unwrap().len() >= 4);

    // 3. Stress endpoint
    let (status, stress) = call(&app, "POST", "/api/v1/risk/credit/stress", &payload.to_string()).await;
    assert_eq!(status, 200);
    assert!(!stress["stress_scenarios"].as_array().unwrap().is_empty());

    // 4. Methodology endpoint
    let (status, meth) = call(&app, "GET", "/api/v1/risk/credit/methodology", "").await;
    assert_eq!(status, 200);
    assert_eq!(meth["module"], "credit_risk");
    assert!(!meth["formulas"].as_array().unwrap().is_empty());
}

#[tokio::test]
async fn credit_risk_rejects_bad_confidence_and_tracks_incomplete_facilities() {
    let app = test_app();
    let bad = json!({
        "facilities": [],
        "config": { "confidence": 1.5 }
    });
    let (status, _) = call(&app, "POST", "/api/v1/risk/credit/analyze", &bad.to_string()).await;
    assert_eq!(status, 422);

    let incomplete_payload = json!({
        "facilities": [{
            "facility_id": "INC-1",
            "borrower_id": "B-1",
            "borrower_name": "Incomplete Borrower",
            "sector": "Tech",
            "geography": "US",
            "rating": "BBB",
            "stage": "stage1",
            "ead": null,
            "drawn_amount": null,
            "undrawn_commitment": null,
            "ccf": null,
            "pd_12m": null,
            "pd_lifetime": null,
            "lgd": 0.45,
            "maturity_years": 3.0,
            "effective_interest_rate": null,
            "asset_correlation": null,
            "collateral_value": null
        }]
    });
    let (status, res) =
        call(&app, "POST", "/api/v1/risk/credit/analyze", &incomplete_payload.to_string()).await;
    assert_eq!(status, 200);
    assert_eq!(res["summary"]["facility_count"], 0);
    assert_eq!(res["summary"]["incomplete_count"], 1);
    assert_eq!(res["incomplete_facilities"][0]["facility_id"], "INC-1");
}
