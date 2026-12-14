//! M27 Task 2: Email channel & alert notification flow integration tests.

use serde_json::json;
use spectra_api::notify;
use spectra_db::alerts::{self, AlertKind, Channel};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use uuid::Uuid;

/// Tests share one delivery queue in Postgres, so they take turns.
static QUEUE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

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

/// Claims queue entries and keeps only rows for `user_id`, restoring others.
async fn claim_for_user(
    pool: &PgPool,
    channel: Channel,
    worker: &str,
    user_id: Uuid,
) -> Vec<alerts::DeliveryRow> {
    let mut mine = Vec::new();
    for d in alerts::claim(pool, channel, worker, 1000).await.unwrap() {
        if d.user_id == user_id {
            mine.push(d);
        } else {
            sqlx::query(
                "UPDATE alert_deliveries SET status = 'queued', attempts = attempts - 1, claimed_by = NULL WHERE id = $1",
            )
            .bind(d.id)
            .execute(pool)
            .await
            .unwrap();
        }
    }
    mine
}

#[tokio::test]
async fn test_risk_breach_enqueues_email_delivery() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // Opt-in to email alerts (M27 decision 3)
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    let decision_id = spectra_db::new_id();
    let reasons = vec![
        "Gross exposure 150.0% exceeds maximum allowed 100.0%".to_string(),
        "Position concentration 40.0% exceeds limit 25.0%".to_string(),
    ];

    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "AAPL", "buy", "rejected", &reasons).await;

    // Check delivery rows
    let deliveries = claim_for_user(&pool, Channel::Email, "test-worker-rb", user_id).await;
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
    let status = alerts::finish(&pool, my_delivery.id, "test-worker-rb", None).await.unwrap();
    assert_eq!(status.as_deref(), Some("sent"));
}

#[tokio::test]
async fn test_backtest_finished_enqueues_email_delivery() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // Opt-in to email alerts (M27 decision 3)
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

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

    let deliveries = claim_for_user(&pool, Channel::Email, "test-worker-bt", user_id).await;
    let my_delivery = deliveries.iter().find(|d| d.user_id == user_id).expect("Delivery queued for user");

    let event = alerts::get_event(&pool, my_delivery.event_id).await.unwrap().expect("Event exists");
    assert_eq!(event.kind, AlertKind::BacktestFinished.as_str());
    assert_eq!(event.title, "Backtest finished: SMA-Trend-Cross");
    assert!(event.body.contains("Sharpe: 1.84"));
    assert!(event.body.contains("Total return: 28.50%"));
    assert!(event.body.contains("Max drawdown: -12.40%"));

    // Finish delivery with error (attempt 1 requeues with backoff)
    let status = alerts::finish(&pool, my_delivery.id, "test-worker-bt", Some("SMTP 550 user not found"))
        .await
        .unwrap();
    assert_eq!(status.as_deref(), Some("queued"), "first failure requeues with backoff");
}

#[tokio::test]
async fn test_risk_breach_deduplication() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // Opt-in to email alerts (M27 decision 3)
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    let decision_id = spectra_db::new_id();
    let reasons = vec!["Daily loss exceeded".to_string()];

    // Call twice with the same decision ID
    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "TSLA", "sell", "rejected", &reasons).await;
    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "TSLA", "sell", "rejected", &reasons).await;

    let user_deliveries = claim_for_user(&pool, Channel::Email, "test-worker-dedup", user_id).await;

    // Deduplication should ensure only one delivery was enqueued
    assert_eq!(user_deliveries.len(), 1, "Only 1 delivery must be queued for duplicate event");
}

#[tokio::test]
async fn test_alerts_off_by_default_until_opt_in() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    let decision_id_1 = spectra_db::new_id();
    let reasons = vec!["Max drawdown exceeded".to_string()];

    // User is NOT opted in: notification should NOT create any delivery
    notify::risk_breach(&pool, user_id, ws, Some(decision_id_1), "MSFT", "buy", "rejected", &reasons).await;
    let deliveries = claim_for_user(&pool, Channel::Email, "test-worker-opt", user_id).await;
    assert_eq!(deliveries.len(), 0, "No delivery enqueued when user has not opted in");

    // User opts in
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    let decision_id_2 = spectra_db::new_id();
    notify::risk_breach(&pool, user_id, ws, Some(decision_id_2), "MSFT", "buy", "rejected", &reasons).await;
    let deliveries_after = claim_for_user(&pool, Channel::Email, "test-worker-opt", user_id).await;
    assert_eq!(deliveries_after.len(), 1, "Delivery enqueued once user opts in");
}

#[tokio::test]
async fn test_unsubscribe_token_turns_channel_off_and_purges_queued() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // Opt-in and verify token
    let prefs = alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();
    assert!(prefs.email_enabled);
    assert!(!prefs.unsubscribe_token.is_empty());

    // Enqueue an alert
    let decision_id = spectra_db::new_id();
    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "NVDA", "buy", "rejected", &[]).await;

    // Confirm queued delivery was created
    let queued = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM alert_deliveries WHERE user_id = $1 AND channel = 'email' AND status = 'queued'",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(queued, 1);

    // Unsubscribe via token
    let unsubscribed_user =
        alerts::unsubscribe_by_token(&pool, &prefs.unsubscribe_token, Channel::Email).await.unwrap();
    assert_eq!(unsubscribed_user, Some(user_id));

    // Confirm channel is disabled
    let updated_prefs = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(!updated_prefs.email_enabled);

    // Confirm pending queued deliveries are purged
    let queued_after = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM alert_deliveries WHERE user_id = $1 AND channel = 'email' AND status = 'queued'",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(queued_after, 0, "Queued deliveries purged upon unsubscribe");

    // Confirm subsequent notifications produce no deliveries
    let decision_id_2 = spectra_db::new_id();
    notify::risk_breach(&pool, user_id, ws, Some(decision_id_2), "NVDA", "buy", "rejected", &[]).await;
    let deliveries = claim_for_user(&pool, Channel::Email, "test-worker-unsub", user_id).await;
    assert_eq!(deliveries.len(), 0, "No further email sent after unsubscribe");
}

#[tokio::test]
async fn test_suppressed_email_skips_notification_queue() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // User opts into email
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    // Fetch user's email
    let email: String = sqlx::query_scalar("SELECT email FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .unwrap();

    // Suppress the email address
    alerts::suppress_email(&pool, &email, "hard_bounce", Some("550 Mailbox unavailable")).await.unwrap();

    // Fire alert
    let decision_id = spectra_db::new_id();
    notify::risk_breach(&pool, user_id, ws, Some(decision_id), "AAPL", "sell", "rejected", &[]).await;

    // Delivery should NOT be queued because email is suppressed
    let deliveries = claim_for_user(&pool, Channel::Email, "test-worker-suppress", user_id).await;
    assert_eq!(deliveries.len(), 0, "Suppressed email must not queue deliveries");

    // Clean up suppression
    alerts::unsuppress_email(&pool, &email).await.unwrap();
}

#[tokio::test]
async fn test_alert_history_lists_events_and_shows_failed_reason() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // User opts into email alerts
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    // Fire risk breach alert
    let decision_id = spectra_db::new_id();
    notify::risk_breach(
        &pool,
        user_id,
        ws,
        Some(decision_id),
        "TSLA",
        "sell",
        "rejected",
        &["Daily loss exceeded".to_string()],
    )
    .await;

    // Claim and mark failed with specific reason (M27 Task 6)
    let claimed = claim_for_user(&pool, Channel::Email, "w_hist", user_id).await;
    assert_eq!(claimed.len(), 1);
    alerts::finish_at(
        &pool,
        claimed[0].id,
        "w_hist",
        Some("550 5.1.1 Recipient unknown"),
        chrono::Utc::now(),
        1,
    )
    .await
    .unwrap();

    // Query history via database helper
    let (history, total) = alerts::get_history(&pool, user_id, 10, 0).await.unwrap();
    assert_eq!(total, 1);
    assert_eq!(history.len(), 1);
    assert_eq!(history[0].kind, "risk_breach");
    assert!(history[0].title.contains("TSLA"));
    let del = history[0].deliveries.iter().find(|d| d.channel == "email").expect("email delivery");
    assert_eq!(del.channel, "email");
    assert_eq!(del.status, "failed");
    assert_eq!(del.attempts, 1);
    assert_eq!(del.last_error.as_deref(), Some("550 5.1.1 Recipient unknown"));
}

#[tokio::test]
async fn test_paper_trading_events_create_alerts() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    // User opts into email alerts
    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    // 1. Paper order fill
    let order_id = spectra_db::new_id();
    notify::paper_fill(&pool, user_id, ws, order_id, "NVDA", "buy", 50.0, 140.50).await;

    // 2. Paper order rejection
    let rej_order_id = spectra_db::new_id();
    notify::paper_rejection(&pool, user_id, ws, Some(rej_order_id), "SPY", "sell", "Insufficient margin")
        .await;

    // 3. Paper run finished
    let strat_id = spectra_db::new_id();
    notify::paper_run_finished(&pool, user_id, ws, strat_id, "Momentum Alpha", 5, 4, 105_420.50).await;

    // Claim deliveries and verify each event was recorded as an alert
    let deliveries = claim_for_user(&pool, Channel::Email, "w_paper", user_id).await;
    assert_eq!(deliveries.len(), 3, "Three paper events enqueued alerts");

    // Check alert history contains all three kinds
    let (history, total) = alerts::get_history(&pool, user_id, 10, 0).await.unwrap();
    assert_eq!(total, 3);
    assert_eq!(history.len(), 3);

    let kinds: Vec<&str> = history.iter().map(|h| h.kind.as_str()).collect();
    assert!(kinds.contains(&"paper_fill"), "contains paper_fill");
    assert!(kinds.contains(&"paper_rejection"), "contains paper_rejection");
    assert!(kinds.contains(&"paper_run_finished"), "contains paper_run_finished");

    let fill_item = history.iter().find(|h| h.kind == "paper_fill").unwrap();
    assert!(fill_item.title.contains("NVDA"));
    assert!(fill_item.body.contains("140.50"));
}

#[tokio::test]
async fn test_quiet_hours_at_3am_ist_holds_non_urgent_and_sends_risk_breach() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, _ws) = user(&pool).await;

    // Enable email and configure quiet hours 22:00 to 08:00 in IST (Task 11)
    alerts::update_preferences(
        &pool,
        user_id,
        Some(true),
        Some(false),
        Some(false),
        Some(false),
        Some(false),
        Some(true),
        Some(true),
        Some("22:00"),
        Some("08:00"),
        Some("IST"),
    )
    .await
    .unwrap();

    let prefs = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(prefs.quiet_hours_enabled);
    assert_eq!(prefs.timezone, "IST");

    // 3:00 am IST corresponds to 21:30 UTC previous day
    use chrono::TimeZone;
    let at_3am_ist = chrono::Utc.with_ymd_and_hms(2026, 11, 16, 21, 30, 0).unwrap();

    // Risk breach at 3 am IST is urgent: next_attempt_at must be immediate
    let next_rb = alerts::compute_next_attempt_at(AlertKind::RiskBreach, &prefs, at_3am_ist);
    assert_eq!(next_rb, at_3am_ist, "Risk breach sent at once");

    // Backtest finished at 3 am IST is non-urgent: next_attempt_at must be held until 8:00 am IST
    let next_bt = alerts::compute_next_attempt_at(AlertKind::BacktestFinished, &prefs, at_3am_ist);
    let expected_8am_ist = chrono::Utc.with_ymd_and_hms(2026, 11, 17, 2, 30, 0).unwrap();
    assert_eq!(next_bt, expected_8am_ist, "Non-urgent held until quiet hours end");
}

#[tokio::test]
async fn test_workspace_spend_cap_and_alert() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    // Set spend cap to 10 cents ($0.10)
    alerts::set_workspace_spend_cap(&pool, ws, 10).await.unwrap();
    assert!(!alerts::is_workspace_spend_cap_exceeded(&pool, ws).await.unwrap());

    // Record spend of 10 cents
    let (current, cap, exceeded) = alerts::record_workspace_spend(&pool, ws, 10).await.unwrap();
    assert_eq!(current, 10);
    assert_eq!(cap, 10);
    assert!(exceeded, "Spend cap exceeded");
    assert!(alerts::is_workspace_spend_cap_exceeded(&pool, ws).await.unwrap());

    // Raise spend cap alert
    notify::spend_cap_reached(&pool, user_id, ws, current, cap).await;

    // Delivery queued for spend cap alert
    let deliveries = claim_for_user(&pool, Channel::Email, "w_spend", user_id).await;
    assert!(!deliveries.is_empty(), "Spend cap alert enqueued");
}

#[tokio::test]
async fn test_admin_failed_deliveries_lists_reasons() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    alerts::set_channel_enabled(&pool, user_id, Channel::Email, true).await.unwrap();

    // Enqueue an alert and fail it permanently
    let event_id = alerts::enqueue(
        &pool,
        &alerts::NewAlert {
            user_id,
            workspace_id: Some(ws),
            kind: AlertKind::RiskBreach,
            title: "Pre-trade risk failed".to_string(),
            body: "Order rejected by risk engine".to_string(),
            payload: json!({}),
            dedupe_key: format!("test_fail:{}", spectra_db::new_id()),
        },
        &[Channel::Email],
    )
    .await
    .unwrap()
    .unwrap();

    let deliveries = claim_for_user(&pool, Channel::Email, "w_fail", user_id).await;
    let d = deliveries.iter().find(|x| x.event_id == event_id).unwrap();

    // Mark permanently failed with reason
    alerts::finish_at(&pool, d.id, "w_fail", Some("550 5.1.1 [address] user unknown"), chrono::Utc::now(), 1)
        .await
        .unwrap();

    // Query failed deliveries for admin console (Task 13)
    let (failed, total) = alerts::get_failed_deliveries(&pool, 10, 0).await.unwrap();
    assert!(total >= 1);
    let my_failed = failed.iter().find(|f| f.id == d.id).expect("Failed delivery in admin query");
    assert_eq!(my_failed.status, "failed");
    assert_eq!(my_failed.last_error.as_deref(), Some("550 5.1.1 [address] user unknown"));
    assert_eq!(my_failed.kind, "risk_breach");
}

#[tokio::test]
async fn test_inapp_inbox_and_unread_flow() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = user(&pool).await;

    alerts::set_channel_enabled(&pool, user_id, Channel::InApp, true).await.unwrap();

    let alert = alerts::NewAlert {
        user_id,
        workspace_id: Some(ws),
        kind: AlertKind::RiskBreach,
        title: "Portfolio VaR Breach".to_string(),
        body: "99% VaR exceeded maximum threshold".to_string(),
        payload: json!({ "var": 0.05 }),
        dedupe_key: format!("test_inapp:{}", spectra_db::new_id()),
    };

    let event_id = alerts::enqueue(&pool, &alert, &[Channel::InApp]).await.unwrap().unwrap();

    let unread = alerts::count_unread_notifications(&pool, user_id).await.unwrap();
    assert_eq!(unread, 1);

    let (items, total) = alerts::get_inbox_notifications(&pool, user_id, false, None, 10, 0).await.unwrap();
    assert_eq!(total, 1);
    assert_eq!(items[0].event_id, event_id);
    assert!(items[0].read_at.is_none());

    // Mark as read
    let marked = alerts::mark_notification_read(&pool, user_id, items[0].delivery_id).await.unwrap();
    assert!(marked);

    let unread_after = alerts::count_unread_notifications(&pool, user_id).await.unwrap();
    assert_eq!(unread_after, 0);
}

#[tokio::test]
async fn test_telegram_and_webpush_preferences_flow() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, _) = user(&pool).await;

    let token = alerts::create_telegram_pairing_token(&pool, user_id, 15).await.unwrap();
    assert!(!token.is_empty());

    let paired =
        alerts::confirm_telegram_pairing(&pool, &token, "11223344", Some("quantuser")).await.unwrap();
    assert_eq!(paired, Some(user_id));

    let prefs = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(prefs.telegram_enabled);
    assert_eq!(prefs.telegram_chat_id.as_deref(), Some("11223344"));

    let endpoint = format!("https://push.example.com/sub/{}", spectra_db::new_id());
    alerts::save_webpush_subscription(&pool, user_id, &endpoint, "key_p256", "key_auth", None).await.unwrap();

    let prefs_web = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(prefs_web.web_push_enabled);

    let subs = alerts::get_webpush_subscriptions(&pool, user_id).await.unwrap();
    assert_eq!(subs.len(), 1);
}
