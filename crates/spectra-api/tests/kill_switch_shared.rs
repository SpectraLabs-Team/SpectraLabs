//! M32: the platform kill switch is shared through Postgres, so a toggle reaches every process
//! that runs user code (workers, other API instances), not just the one that took the request.
//!
//! Its own test binary: the switch is one row for the whole database, and `cargo test` runs test
//! binaries one at a time, so flipping it here cannot disturb another test. It is reset at the end.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::Request;
use spectra_api::auth::{canonical, sign};
use spectra_api::kill_switch::KillSwitch;
use spectra_api::{router, ApiConfig, Secret};
use spectra_db::kill_switch::{self as stored, KillSwitchRow};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use tower::ServiceExt;

const SECRET: &str = "test-secret-test-secret-test-secret!";

async fn pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool =
        connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but the database is unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

fn row(user_code_disabled: bool, reason: Option<&str>) -> KillSwitchRow {
    KillSwitchRow {
        webhooks_disabled: false,
        user_code_disabled,
        reason: reason.map(str::to_string),
        updated_by: Some("admin-1".into()),
        updated_at: None,
    }
}

async fn wait_for(ks: &KillSwitch, user_code_disabled: bool) {
    let deadline = Instant::now() + Duration::from_secs(5);
    while ks.user_code_disabled() != user_code_disabled {
        assert!(Instant::now() < deadline, "the switch never became {user_code_disabled}");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

/// One test, not several: they would share the one row and race.
#[tokio::test]
async fn kill_switch_toggles_reach_other_processes() {
    let Some(pool) = pool().await else { return };
    stored::set(&pool, &row(false, None)).await.unwrap();

    // A worker reads the shared state when it starts, and one kept in sync follows every change.
    let worker = KillSwitch::new();
    let follower = KillSwitch::new();
    follower.keep_in_sync(pool.clone(), Duration::from_millis(50));

    // An admin turns user code off through one API instance (this is what the admin route stores).
    stored::set(&pool, &row(true, Some("formula incident"))).await.unwrap();
    worker.refresh(&pool).await.unwrap();
    assert!(worker.user_code_disabled() && !worker.webhooks_disabled());
    let status = worker.status();
    assert_eq!(status.reason.as_deref(), Some("formula incident"));
    assert_eq!(status.updated_by.as_deref(), Some("admin-1"));
    assert!(status.updated_at.is_some());
    wait_for(&follower, true).await;

    // And back on.
    stored::set(&pool, &row(false, Some("resolved"))).await.unwrap();
    wait_for(&follower, false).await;

    // Without a verified platform identity the admin route refuses with 403 (it used to fail with
    // a 500 for every caller, since nothing provided the identity it asked for), and stores nothing.
    let app = router(ApiConfig::new(Secret::new(SECRET)), Some(pool.clone()));
    let body = r#"{"active":true,"reason":"not an admin"}"#;
    let path = "/api/v1/admin/kill-switch";
    let ts = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs().to_string();
    let ws = uuid::Uuid::nil().to_string();
    let sig =
        sign(SECRET.as_bytes(), &canonical("POST", path, &ts, "user-1", &ws, "req-ks", body.as_bytes()));
    let req = Request::builder()
        .method("POST")
        .uri(path)
        .header("content-type", "application/json")
        .header("x-spectra-user", "user-1")
        .header("x-spectra-workspace", ws)
        .header("x-request-id", "req-ks")
        .header("x-spectra-timestamp", ts)
        .header("x-spectra-signature", sig)
        .body(Body::from(body))
        .unwrap();
    let resp = app.oneshot(req).await.unwrap();
    assert_eq!(resp.status().as_u16(), 403);
    assert!(!stored::get(&pool).await.unwrap().user_code_disabled, "nothing was stored");

    stored::set(&pool, &row(false, None)).await.unwrap();
}
