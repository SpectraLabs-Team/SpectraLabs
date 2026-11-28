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
async fn m49_indian_lake_catalog_sync_and_zero_network_replay() {
    let tmp = tempfile::tempdir().unwrap();
    let mut cfg = ApiConfig::new(Secret::new(SECRET));
    cfg.data_dir = Some(tmp.path().to_path_buf());
    let app = router(cfg, None);

    // 1. Catalog
    let resp =
        app.clone().oneshot(signed_request("GET", "/api/v1/data/indian-lake/catalog", b"")).await.unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let cat: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(cat["count"], 5);
    assert_eq!(cat["zero_network_backtesting"], true);

    // 2. Sync NIFTY50 local Parquet cache
    let sync_req = json!({ "symbol": "NIFTY50", "bars": 1500 });
    let resp = app
        .clone()
        .oneshot(signed_request("POST", "/api/v1/data/indian-lake/sync", sync_req.to_string().as_bytes()))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::CREATED);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let sync_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(sync_json["bars_loaded"], 1500);
    assert_eq!(sync_json["zero_network_calls"], true);

    // 3. Replay directly from local Parquet cache
    let replay_req = json!({ "symbol": "NIFTY50" });
    let resp = app
        .oneshot(signed_request("POST", "/api/v1/data/indian-lake/replay", replay_req.to_string().as_bytes()))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = resp.into_body().collect().await.unwrap().to_bytes();
    let replay_json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(replay_json["bars_loaded"], 1500);
    assert!(replay_json["throughput_bars_per_sec"].as_f64().unwrap() > 1_000.0);
}
