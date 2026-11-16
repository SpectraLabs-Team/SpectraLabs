//! M27 Task 2: Email channel & alert notification flow integration tests.

use serde_json::json;
use spectra_api::notify;
use spectra_db::alerts::{self, AlertKind, Channel};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use uuid::Uuid;

async fn pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool =
        connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but the database is unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

async fn user(pool: &PgPool) -> (Uuid, Uuid) {
    let ws = spectra_db::new_id();
    let user = spectra_db::new_id();
    spectra_db::identity::ensure_identity(pool, Some(user), ws).await.unwrap();
    (user, ws)
}

#[tokio::test]
async fn test_risk_breach_enqueues_email_delivery() {
    let Some(pool) = pool().await else { return };
    let (user_id, ws) = user(&pool).await;

    let decision_id = spectra_db::new_id();
    let reasons = vec![
        "Gross exposure 150.0% exceeds maximum allowed 100.0%".to_string(),
        "Position concentration 40.0% exceeds limit 25.0%".to_string(),
    ];

    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "AAPL", "buy", "rejected", &reasons).await;

    // Check delivery rows
    let deliveries = alerts::claim(&pool, Channel::Email, "test-worker", 10).await.unwrap();
    let my_delivery = deliveries.iter().find(|d| d.user_id == user_id).expect("Delivery queued for user");

    assert_eq!(my_delivery.attempts, 1);
    assert_eq!(my_delivery.channel, Channel::Email.as_str());

    // Retrieve event details
    let event = alerts::get_event(&pool, my_delivery.event_id).await.unwrap().expect("Event exists");
    assert_eq!(event.kind, AlertKind::RiskBreach.as_str());
    assert_eq!(event.user_id, user_id);
    assert_eq!(event.workspace_id, Some(ws));
    assert!(event.title.contains("Risk check rejected a buy order for AAPL"));
    assert!(event.body.contains("Gross exposure"));
    assert_eq!(event.payload["symbol"], "AAPL");
    assert_eq!(event.payload["decision_id"], decision_id.to_string());

    // Finish delivery successfully
    let status = alerts::finish(&pool, my_delivery.id, "test-worker", None).await.unwrap();
    assert_eq!(status.as_deref(), Some("sent"));
}

#[tokio::test]
async fn test_backtest_finished_enqueues_email_delivery() {
    let Some(pool) = pool().await else { return };
    let (user_id, ws) = user(&pool).await;

    let job_id = spectra_db::new_id();
    let run_id = spectra_db::new_id();
    let summary = json!({
        "metrics": {
            "total_return": 0.285,
            "sharpe": 1.84,
            "max_drawdown": -0.124
        }
    });

    notify::backtest_finished(&pool, user_id, ws, job_id, run_id, "SMA-Trend-Cross", &summary).await;

    let deliveries = alerts::claim(&pool, Channel::Email, "test-worker", 10).await.unwrap();
    let my_delivery = deliveries.iter().find(|d| d.user_id == user_id).expect("Delivery queued for user");

    let event = alerts::get_event(&pool, my_delivery.event_id).await.unwrap().expect("Event exists");
    assert_eq!(event.kind, AlertKind::BacktestFinished.as_str());
    assert_eq!(event.title, "Backtest finished: SMA-Trend-Cross");
    assert!(event.body.contains("Sharpe: 1.84"));
    assert!(event.body.contains("Total return: 28.50%"));
    assert!(event.body.contains("Max drawdown: -12.40%"));

    // Finish delivery with error
    let status =
        alerts::finish(&pool, my_delivery.id, "test-worker", Some("SMTP 550 user not found")).await.unwrap();
    assert_eq!(status.as_deref(), Some("failed"));
}

#[tokio::test]
async fn test_risk_breach_deduplication() {
    let Some(pool) = pool().await else { return };
    let (user_id, ws) = user(&pool).await;

    let decision_id = spectra_db::new_id();
    let reasons = vec!["Daily loss exceeded".to_string()];

    // Call twice with the same decision ID
    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "TSLA", "sell", "rejected", &reasons).await;
    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "TSLA", "sell", "rejected", &reasons).await;

    let deliveries = alerts::claim(&pool, Channel::Email, "test-worker", 10).await.unwrap();
    let user_deliveries: Vec<_> = deliveries.iter().filter(|d| d.user_id == user_id).collect();

    // Deduplication should ensure only one delivery was enqueued
    assert_eq!(user_deliveries.len(), 1, "Only 1 delivery must be queued for duplicate event");
}
