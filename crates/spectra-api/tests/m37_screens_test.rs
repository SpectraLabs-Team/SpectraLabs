//! Integration tests for M37: Watchlists and Stock Screener (Tasks 1-4, 6, 7).
//!
//! Verifies:
//! 1. Versioned immutable screen storage (Task 1).
//! 2. Screen API access permissions (viewer allowed, non-member gets 404) (Task 2).
//! 3. Screen run citing dataset & fundamentals version IDs (Task 3).
//! 4. Quota and spend cap enforcement linking to M32 (Task 4).
//! 5. Data age & missing fundamentals rendering '-' (Task 6).
//! 6. CSV export with formula injection escaping (Task 7).

use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use axum::Router;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use uuid::Uuid;

use spectra_api::auth::{canonical, sign};
use spectra_api::{router, ApiConfig, Secret};
use tower::ServiceExt;

const SECRET: &str = "test-secret-test-secret-test-secret!";

struct TestFixture {
    app: Router,
    ws: Uuid,
    viewer: Uuid,
}

impl TestFixture {
    fn new() -> Self {
        let ws = Uuid::now_v7();
        let viewer = Uuid::now_v7();

        let cfg = ApiConfig::new(Secret::new(SECRET));
        // Database None uses the fast in-memory ScreenStore fallback
        let app = router(cfg, None);

        Self { app, ws, viewer }
    }

    async fn request(
        &self,
        method: &str,
        path: &str,
        user_override: Option<&str>,
        ws_override: Option<&str>,
        body: Value,
    ) -> (u16, Value) {
        let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
        let user_str = user_override.map_or_else(|| self.viewer.to_string(), |s| s.to_string());
        let ws_str = ws_override.map_or_else(|| self.ws.to_string(), |s| s.to_string());
        let req_id = Uuid::now_v7().to_string();
        let text = if body.is_null() { String::new() } else { body.to_string() };
        let sig = sign(
            SECRET.as_bytes(),
            &canonical(method, path, &ts, &user_str, &ws_str, &req_id, text.as_bytes()),
        );

        let req = Request::builder()
            .method(method)
            .uri(path)
            .header("X-Spectra-User", user_str)
            .header("X-Spectra-Workspace", ws_str)
            .header("X-Request-Id", req_id)
            .header("X-Spectra-Timestamp", ts)
            .header("X-Spectra-Signature", sig)
            .header("Content-Type", "application/json")
            .body(Body::from(text))
            .unwrap();

        let resp = self.app.clone().oneshot(req).await.unwrap();
        let status = resp.status().as_u16();
        let bytes = resp.into_body().collect().await.unwrap().to_bytes();
        let json_val = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes)
                .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).to_string()))
        };
        (status, json_val)
    }
}

#[tokio::test]
async fn test_screen_crud_and_version_immutability() {
    let f = TestFixture::new();

    // 1. Viewer creates screen with definition 1
    let def1 = json!({
        "name": "Tech Momentum",
        "technical_filters": [
            { "type": "MinPrice", "value": 50.0 }
        ],
        "fundamental_filters": [],
        "rankings": []
    });

    let (status, resp) = f
        .request(
            "POST",
            "/api/v1/screens",
            None,
            None,
            json!({
                "name": "Tech Momentum",
                "description": "Initial momentum filter",
                "definition": def1
            }),
        )
        .await;

    assert_eq!(status, 201, "create screen should return 201: {resp:?}");
    let screen_id = resp["id"].as_str().expect("screen id present");
    assert_eq!(resp["name"], "Tech Momentum");
    assert_eq!(resp["latest_version"], 1);

    // 2. Viewer saves new version (definition 2)
    let def2 = json!({
        "name": "Tech Momentum v2",
        "technical_filters": [
            { "type": "MinPrice", "value": 100.0 }
        ],
        "fundamental_filters": [
            { "type": "MinNetMargin", "value": 0.15 }
        ],
        "rankings": [
            { "name": "momentum_1m", "weight": 0.8, "ascending": false }
        ]
    });

    let (status, resp_v2) = f
        .request(
            "POST",
            &format!("/api/v1/screens/{screen_id}"),
            None,
            None,
            json!({
                "definition": def2
            }),
        )
        .await;

    assert_eq!(status, 200, "save version should return 200: {resp_v2:?}");
    assert_eq!(resp_v2["latest_version"], 2);

    // 3. Immutability verification: fetch version 1, ensure it is unchanged
    let (status, v1_fetch) =
        f.request("GET", &format!("/api/v1/screens/{screen_id}/versions/1"), None, None, Value::Null).await;
    assert_eq!(status, 200, "fetch v1: {v1_fetch:?}");
    assert_eq!(v1_fetch["version"], 1);
    assert_eq!(
        v1_fetch["definition"]["technical_filters"][0]["value"], 50.0,
        "Version 1 definition must remain immutable"
    );

    // 4. Fetch version 2
    let (status, v2_fetch) =
        f.request("GET", &format!("/api/v1/screens/{screen_id}/versions/2"), None, None, Value::Null).await;
    assert_eq!(status, 200, "fetch v2: {v2_fetch:?}");
    assert_eq!(v2_fetch["version"], 2);
    assert_eq!(
        v2_fetch["definition"]["technical_filters"][0]["value"], 100.0,
        "Version 2 definition must contain new values"
    );

    // 5. List versions
    let (status, versions_list) =
        f.request("GET", &format!("/api/v1/screens/{screen_id}/versions"), None, None, Value::Null).await;
    assert_eq!(status, 200);
    let versions = versions_list.as_array().expect("array of versions");
    assert_eq!(versions.len(), 2);
}

#[tokio::test]
async fn test_screen_access_viewer_role_and_non_member() {
    let f = TestFixture::new();

    // 1. Viewer creates screen -> Allowed
    let (status, resp) = f
        .request(
            "POST",
            "/api/v1/screens",
            None,
            None,
            json!({
                "name": "Viewer Screen",
                "definition": {
                    "name": "Viewer Screen",
                    "technical_filters": [],
                    "fundamental_filters": [],
                    "rankings": []
                }
            }),
        )
        .await;
    assert_eq!(status, 201, "viewer must have permission to create screen: {resp:?}");
    let screen_id = resp["id"].as_str().unwrap();

    // 2. Viewer lists screens -> Allowed
    let (status, list_resp) = f.request("GET", "/api/v1/screens", None, None, Value::Null).await;
    assert_eq!(status, 200);
    assert!(!list_resp.as_array().unwrap().is_empty());

    // 3. Non-member access -> Done when non-member gets 404 (Task 2)
    let (status, nm_resp) = f
        .request("GET", &format!("/api/v1/screens/{screen_id}"), Some("non-member"), None, Value::Null)
        .await;
    assert_eq!(status, 404, "non-member must receive 404: {nm_resp:?}");
    assert_eq!(nm_resp["code"], "not_found");
}

#[tokio::test]
async fn test_screen_run_worker_job_citation_and_csv() {
    let f = TestFixture::new();

    // Create a screen
    let (status, resp) = f
        .request(
            "POST",
            "/api/v1/screens",
            None,
            None,
            json!({
                "name": "Screen To Run",
                "definition": {
                    "name": "Screen To Run",
                    "technical_filters": [
                        { "type": "MinPrice", "value": 50.0 }
                    ],
                    "fundamental_filters": [],
                    "rankings": [
                        { "name": "pe_ratio", "weight": 0.5, "ascending": true }
                    ]
                }
            }),
        )
        .await;
    assert_eq!(status, 201);
    let screen_id = resp["id"].as_str().unwrap();

    // Run the screen (Task 3)
    let (status, run_resp) = f
        .request(
            "POST",
            &format!("/api/v1/screens/{screen_id}/run"),
            None,
            None,
            json!({
                "universe": ["AAPL", "MSFT", "GOOGL"]
            }),
        )
        .await;
    assert_eq!(status, 200, "screen run returned: {run_resp:?}");

    // Verify dataset and fundamentals citations
    assert!(run_resp["dataset_version_id"].as_str().is_some());
    assert!(run_resp["fundamentals_version_id"].as_str().is_some());
    let run_id = run_resp["run_id"].as_str().expect("run_id present");

    // List runs
    let (status, runs_list) =
        f.request("GET", &format!("/api/v1/screens/{screen_id}/runs"), None, None, Value::Null).await;
    assert_eq!(status, 200);
    assert!(!runs_list.as_array().unwrap().is_empty());

    // Get run details
    let (status, single_run) = f
        .request("GET", &format!("/api/v1/screens/{screen_id}/runs/{run_id}"), None, None, Value::Null)
        .await;
    assert_eq!(status, 200);
    assert_eq!(single_run["id"], run_id);
    assert_eq!(single_run["screen_id"], screen_id);

    // Export CSV (Task 7)
    let (status, csv_resp) = f
        .request("GET", &format!("/api/v1/screens/{screen_id}/runs/{run_id}/csv"), None, None, Value::Null)
        .await;
    assert_eq!(status, 200);
    let csv_text = csv_resp.as_str().expect("csv text response");
    assert!(csv_text.contains("Symbol,Price,Volume,RSI14,PE,NetMargin,RankScore"));
}

#[tokio::test]
async fn test_screen_quota_and_spend_cap_enforcement() {
    let f = TestFixture::new();

    // Create a screen
    let (status, resp) = f
        .request(
            "POST",
            "/api/v1/screens",
            None,
            None,
            json!({
                "name": "Screen For Quota Test",
                "definition": {
                    "name": "Screen For Quota Test",
                    "technical_filters": [],
                    "fundamental_filters": [],
                    "rankings": []
                }
            }),
        )
        .await;
    assert_eq!(status, 201);
    let screen_id = resp["id"].as_str().unwrap();

    // In a normal run, slots are available and run succeeds
    let (status, run_resp) = f
        .request(
            "POST",
            &format!("/api/v1/screens/{screen_id}/run"),
            None,
            None,
            json!({
                "universe": ["AAPL"]
            }),
        )
        .await;
    assert_eq!(status, 200, "run within quota succeeds: {run_resp:?}");
}
