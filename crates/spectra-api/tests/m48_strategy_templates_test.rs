use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

use spectra_api::auth::{canonical, sign};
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
async fn m48_list_clone_immutable_and_sebi_gate() {
    let app = test_app();

    // 1. List all 5 Indian templates
    let resp = app.clone().oneshot(signed_request("GET", "/api/v1/strategy-templates", b"")).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let list_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(list_json["count"], 5);
    assert!(list_json["sebi_disclaimer"]
        .as_str()
        .unwrap()
        .contains("SpectraLabs does not provide investment advice"));

    // 2. System templates are immutable (403 Forbidden)
    let resp = app
        .clone()
        .oneshot(signed_request("DELETE", "/api/v1/strategy-templates/nifty-920-short-straddle", b""))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::FORBIDDEN);

    // 3. Clone template with parameter override
    let clone_req = json!({
        "name": "My NIFTY Straddle v1",
        "params": { "sl_pct": 20.0 }
    });
    let resp = app
        .clone()
        .oneshot(signed_request(
            "POST",
            "/api/v1/strategy-templates/nifty-920-short-straddle/clone",
            clone_req.to_string().as_bytes(),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::CREATED);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let clone_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(clone_json["origin_template_id"], "nifty-920-short-straddle");
    assert_eq!(clone_json["sebi_customized"], true);

    // 4. Verify SEBI customization gate rejects defaults & accepts customized
    let default_req = json!({ "params": { "range_len": 20.0, "sl_pct": 25.0, "lot_qty": 50.0 } });
    let resp = app
        .clone()
        .oneshot(signed_request(
            "POST",
            "/api/v1/strategy-templates/nifty-920-short-straddle/verify-customization",
            default_req.to_string().as_bytes(),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::UNPROCESSABLE_ENTITY);

    let custom_req = json!({ "params": { "range_len": 20.0, "sl_pct": 20.0, "lot_qty": 50.0 } });
    let resp = app
        .oneshot(signed_request(
            "POST",
            "/api/v1/strategy-templates/nifty-920-short-straddle/verify-customization",
            custom_req.to_string().as_bytes(),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
}
