use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

use spectra_api::{router, ApiConfig, Secret};

#[tokio::test]
async fn m50_public_scorecard_works_without_authentication() {
    let app = router(ApiConfig::new(Secret::new("test-secret-test-secret-test-secret!")), None);

    let csv = "Trade,Return%\n1,1.2%\n2,-0.3%\n3,0.9%\n4,1.1%\n5,-0.2%\n6,1.4%\n7,0.8%\n8,-0.4%\n9,1.0%\n10,1.3%\n11,0.7%\n12,-0.2%\n13,1.5%\n14,0.9%\n15,-0.3%\n";
    let payload = json!({
        "strategy_name": "NIFTY Momentum Test",
        "csv_text": csv,
        "n_trials": 3
    });

    // Unauthenticated request (no x-spectra-signature header)
    let resp = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/public/scorecard/analyze")
                .header("content-type", "application/json")
                .body(Body::from(payload.to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let json_resp: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(json_resp["strategy_name"], "NIFTY Momentum Test");
    assert_eq!(json_resp["trade_count"], 15);
    assert!(json_resp["grade"].as_str().is_some());
    assert!(json_resp["dsr_probability"].as_f64().is_some());
}
