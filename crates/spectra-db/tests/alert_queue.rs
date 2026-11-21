//! M27: the alert delivery queue (claim, outcome, dedupe). Needs DATABASE_URL; skipped without it.

use serde_json::json;
use spectra_db::alerts::{self, AlertKind, Channel, NewAlert};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use uuid::Uuid;

/// The tests claim from one shared queue, so they take turns.
static QUEUE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

async fn pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool = connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but database unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

async fn user(pool: &PgPool) -> (Uuid, Uuid) {
    let ws = spectra_db::new_id();
    let user = spectra_db::new_id();
    spectra_db::identity::ensure_identity(pool, Some(user), ws).await.unwrap();
    (user, ws)
}

fn alert(user: Uuid, ws: Uuid, key: &str) -> NewAlert {
    NewAlert {
        user_id: user,
        workspace_id: Some(ws),
        kind: AlertKind::BacktestFinished,
        title: "Backtest finished".into(),
        body: "SMA cross on AAPL finished: Sharpe 1.2".into(),
        payload: json!({ "run_id": key }),
        dedupe_key: format!("backtest:{key}"),
    }
}

/// Claims everything due on `channel` and keeps the rows of `event`; anything else due (left by
/// an earlier run) is handed back.
async fn claim_for(pool: &PgPool, channel: Channel, worker: &str, event: Uuid) -> Vec<alerts::DeliveryRow> {
    let mut mine = Vec::new();
    for d in alerts::claim(pool, channel, worker, 1000).await.unwrap() {
        if d.event_id == event {
            mine.push(d);
        } else {
            sqlx::query("UPDATE alert_deliveries SET status = 'queued', attempts = attempts - 1, claimed_by = NULL WHERE id = $1")
                .bind(d.id)
                .execute(pool)
                .await
                .unwrap();
        }
    }
    mine
}

#[tokio::test]
async fn a_queued_alert_is_sent_once_and_its_outcome_stored() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;
    let key = spectra_db::new_id().to_string();
    let event = alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Email]).await.unwrap().unwrap();

    let queued = alerts::deliveries_of(&pool, event).await.unwrap();
    assert_eq!(queued.len(), 1);
    assert_eq!((queued[0].status.as_str(), queued[0].attempts), ("queued", 0));

    // Two workers ask at once: exactly one gets it.
    let a = claim_for(&pool, Channel::Email, "worker-a", event).await;
    let b = claim_for(&pool, Channel::Email, "worker-b", event).await;
    assert_eq!(a.len() + b.len(), 1, "claimed by both workers");
    assert_eq!(a.len(), 1);
    assert_eq!((a[0].status.as_str(), a[0].attempts), ("sending", 1));

    // Another worker can't record an outcome for it.
    assert_eq!(alerts::finish(&pool, a[0].id, "worker-b", None).await.unwrap(), None);
    assert_eq!(alerts::finish(&pool, a[0].id, "worker-a", None).await.unwrap().as_deref(), Some("sent"));

    let done = alerts::deliveries_of(&pool, event).await.unwrap();
    assert_eq!(done[0].status, "sent");
    assert!(done[0].sent_at.is_some());
    assert_eq!(done[0].last_error, None);

    // Sent means sent: it is never claimed again, and recording again changes nothing.
    assert!(claim_for(&pool, Channel::Email, "worker-a", event).await.is_empty());
    assert_eq!(alerts::finish(&pool, a[0].id, "worker-a", Some("late")).await.unwrap(), None);
}

#[tokio::test]
async fn a_failed_send_records_why() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;
    let key = spectra_db::new_id().to_string();
    let event = alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Email]).await.unwrap().unwrap();
    let claimed = claim_for(&pool, Channel::Email, "w", event).await;
    let long = "x".repeat(900);
    let status = alerts::finish(&pool, claimed[0].id, "w", Some(&long)).await.unwrap();
    assert_eq!(status.as_deref(), Some("queued"));
    let row = &alerts::deliveries_of(&pool, event).await.unwrap()[0];
    assert_eq!(row.sent_at, None);
    assert_eq!(row.last_error.as_deref().map(str::len), Some(500), "error text is capped");
}

#[tokio::test]
async fn failed_attempts_retry_with_backoff_and_stop_after_three_attempts() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;
    let key = spectra_db::new_id().to_string();
    let event = alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Email]).await.unwrap().unwrap();

    // Attempt 1
    let c1 = claim_for(&pool, Channel::Email, "w1", event).await;
    assert_eq!(c1.len(), 1);
    assert_eq!(c1[0].attempts, 1);
    let s1 = alerts::finish(&pool, c1[0].id, "w1", Some("smtp timeout")).await.unwrap();
    assert_eq!(s1.as_deref(), Some("queued"), "requeued for retry");

    let row1 = &alerts::deliveries_of(&pool, event).await.unwrap()[0];
    assert_eq!(row1.status, "queued");
    assert_eq!(row1.attempts, 1);
    assert_eq!(row1.last_error.as_deref(), Some("smtp timeout"));
    assert!(row1.next_attempt_at > row1.created_at, "backoff delay scheduled");

    // Fast-forward backoff delay so it becomes due for attempt 2
    sqlx::query("UPDATE alert_deliveries SET next_attempt_at = now() - interval '1 second' WHERE id = $1")
        .bind(c1[0].id)
        .execute(&pool)
        .await
        .unwrap();

    // Attempt 2
    let c2 = claim_for(&pool, Channel::Email, "w2", event).await;
    assert_eq!(c2.len(), 1);
    assert_eq!(c2[0].attempts, 2);
    let s2 = alerts::finish(&pool, c2[0].id, "w2", Some("smtp connect error")).await.unwrap();
    assert_eq!(s2.as_deref(), Some("queued"), "requeued for attempt 3");

    // Fast-forward backoff delay so it becomes due for attempt 3
    sqlx::query("UPDATE alert_deliveries SET next_attempt_at = now() - interval '1 second' WHERE id = $1")
        .bind(c1[0].id)
        .execute(&pool)
        .await
        .unwrap();

    // Attempt 3 (final attempt)
    let c3 = claim_for(&pool, Channel::Email, "w3", event).await;
    assert_eq!(c3.len(), 1);
    assert_eq!(c3[0].attempts, 3);
    let s3 = alerts::finish(&pool, c3[0].id, "w3", Some("550 mailbox unavailable")).await.unwrap();
    assert_eq!(s3.as_deref(), Some("failed"), "marked failed on 3rd attempt");

    let row3 = &alerts::deliveries_of(&pool, event).await.unwrap()[0];
    assert_eq!(row3.status, "failed");
    assert_eq!(row3.attempts, 3);
    assert_eq!(row3.last_error.as_deref(), Some("550 mailbox unavailable"));

    // Stopped: never claimed again even if backoff passes
    sqlx::query("UPDATE alert_deliveries SET next_attempt_at = now() - interval '1 second' WHERE id = $1")
        .bind(c1[0].id)
        .execute(&pool)
        .await
        .unwrap();
    assert!(claim_for(&pool, Channel::Email, "w4", event).await.is_empty(), "failed alerts stop retrying");
}

#[tokio::test]
async fn the_same_source_event_is_one_alert() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;
    let key = spectra_db::new_id().to_string();
    let first =
        alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Email, Channel::Webhook]).await.unwrap();
    let again = alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Email]).await.unwrap();
    assert!(first.is_some());
    assert_eq!(again, None);
    let rows = alerts::deliveries_of(&pool, first.unwrap()).await.unwrap();
    assert_eq!(rows.iter().map(|d| d.channel.as_str()).collect::<Vec<_>>(), ["email", "webhook"]);
}

#[tokio::test]
async fn a_stalled_claim_is_taken_over() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;
    let key = spectra_db::new_id().to_string();
    let event = alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Webhook]).await.unwrap().unwrap();
    let first = claim_for(&pool, Channel::Webhook, "dead", event).await;
    assert_eq!(first.len(), 1);
    // Not stale yet.
    assert!(claim_for(&pool, Channel::Webhook, "alive", event).await.is_empty());

    sqlx::query("UPDATE alert_deliveries SET claimed_at = now() - interval '6 minutes' WHERE id = $1")
        .bind(first[0].id)
        .execute(&pool)
        .await
        .unwrap();
    let second = claim_for(&pool, Channel::Webhook, "alive", event).await;
    assert_eq!(second.len(), 1);
    assert_eq!(second[0].attempts, 2);
    // The stalled worker's late outcome is ignored.
    assert_eq!(alerts::finish(&pool, first[0].id, "dead", None).await.unwrap(), None);
    assert_eq!(alerts::finish(&pool, first[0].id, "alive", None).await.unwrap().as_deref(), Some("sent"));
}

#[tokio::test]
async fn long_text_is_cut_not_refused() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;
    let mut a = alert(user, ws, &spectra_db::new_id().to_string());
    a.title = "t".repeat(500);
    a.body = "b".repeat(9000);
    let id = alerts::enqueue(&pool, &a, &[]).await.unwrap().unwrap();
    let row = alerts::get_event(&pool, id).await.unwrap().unwrap();
    assert_eq!((row.title.len(), row.body.len()), (alerts::MAX_TITLE_CHARS, alerts::MAX_BODY_CHARS));
}

#[tokio::test]
async fn suppression_list_skips_claim_and_marks_queued_failed() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user, ws) = user(&pool).await;

    // Look up user's email
    let email: String = sqlx::query_scalar("SELECT email FROM users WHERE id = $1")
        .bind(user)
        .fetch_one(&pool)
        .await
        .unwrap();

    let key = spectra_db::new_id().to_string();
    let event = alerts::enqueue(&pool, &alert(user, ws, &key), &[Channel::Email]).await.unwrap().unwrap();

    let queued = alerts::deliveries_of(&pool, event).await.unwrap();
    assert_eq!(queued.len(), 1);
    assert_eq!(queued[0].status, "queued");

    // Suppress email
    assert!(!alerts::is_email_suppressed(&pool, &email).await.unwrap());
    alerts::suppress_email(&pool, &email, "hard_bounce", Some("550 User unknown")).await.unwrap();
    assert!(alerts::is_email_suppressed(&pool, &email).await.unwrap());

    // Queued delivery should now be marked failed immediately
    let suppressed_row = &alerts::deliveries_of(&pool, event).await.unwrap()[0];
    assert_eq!(suppressed_row.status, "failed");
    assert!(suppressed_row.last_error.as_deref().unwrap().contains("suppressed"));

    // Attempting to claim should return nothing for this suppressed email
    let claimed = claim_for(&pool, Channel::Email, "w_suppress", event).await;
    assert!(claimed.is_empty(), "suppressed email was not claimed");

    // Unsuppress
    assert!(alerts::unsuppress_email(&pool, &email).await.unwrap());
    assert!(!alerts::is_email_suppressed(&pool, &email).await.unwrap());
}

#[tokio::test]
async fn inapp_delivery_enqueued_and_inbox_flow_works() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws_id) = user(&pool).await;

    // Enable in-app notifications
    alerts::set_channel_enabled(&pool, user_id, Channel::InApp, true).await.unwrap();

    let alert = NewAlert {
        user_id,
        workspace_id: Some(ws_id),
        kind: AlertKind::RiskBreach,
        title: "Max drawdown breach".to_string(),
        body: "Portfolio drawdown reached 10.5% (limit 10%)".to_string(),
        payload: json!({ "drawdown": 0.105 }),
        dedupe_key: format!("risk_breach:{}", spectra_db::new_id()),
    };

    let event_id = alerts::enqueue(&pool, &alert, &[Channel::InApp]).await.unwrap().unwrap();

    let unread_count = alerts::count_unread_notifications(&pool, user_id).await.unwrap();
    assert_eq!(unread_count, 1);

    let (inbox, total) = alerts::get_inbox_notifications(&pool, user_id, false, None, 10, 0).await.unwrap();
    assert_eq!(total, 1);
    assert_eq!(inbox.len(), 1);
    assert_eq!(inbox[0].event_id, event_id);
    assert_eq!(inbox[0].title, "Max drawdown breach");
    assert!(inbox[0].read_at.is_none());

    // Mark as read
    let marked = alerts::mark_notification_read(&pool, user_id, inbox[0].delivery_id).await.unwrap();
    assert!(marked);

    let unread_after = alerts::count_unread_notifications(&pool, user_id).await.unwrap();
    assert_eq!(unread_after, 0);

    let (unread_items, unread_total) =
        alerts::get_inbox_notifications(&pool, user_id, true, None, 10, 0).await.unwrap();
    assert_eq!(unread_total, 0);
    assert!(unread_items.is_empty());
}

#[tokio::test]
async fn telegram_pairing_token_and_confirmation_workflow() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, _) = user(&pool).await;

    // Create pairing token
    let token = alerts::create_telegram_pairing_token(&pool, user_id, 15).await.unwrap();
    assert!(!token.is_empty());

    // Confirm pairing with chat ID and username
    let paired_uid =
        alerts::confirm_telegram_pairing(&pool, &token, "987654321", Some("cryptotrader")).await.unwrap();
    assert_eq!(paired_uid, Some(user_id));

    // Verify pairing retrieved
    let pairing = alerts::get_telegram_pairing(&pool, user_id).await.unwrap();
    assert!(pairing.is_some());
    let pairing = pairing.unwrap();
    assert_eq!(pairing.telegram_chat_id.as_deref(), Some("987654321"));
    assert_eq!(pairing.telegram_username.as_deref(), Some("cryptotrader"));

    // Verify preferences updated
    let prefs = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(prefs.telegram_enabled);
    assert_eq!(prefs.telegram_chat_id.as_deref(), Some("987654321"));

    // Disconnect
    let disconnected = alerts::disconnect_telegram(&pool, user_id).await.unwrap();
    assert!(disconnected);

    let prefs_after = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(!prefs_after.telegram_enabled);
    assert!(prefs_after.telegram_chat_id.is_none());
}

#[tokio::test]
async fn webpush_subscription_storage_and_retrieval() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, _) = user(&pool).await;

    let endpoint = format!("https://updates.push.services.mozilla.com/wpush/v2/{}", spectra_db::new_id());
    let sub = alerts::save_webpush_subscription(
        &pool,
        user_id,
        &endpoint,
        "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9AcFY3Xn22NU10HG0p01CXE",
        "tBHItJAhVoNL2uvTCtdK4Q",
        Some("Mozilla/5.0"),
    )
    .await
    .unwrap();

    assert_eq!(sub.endpoint, endpoint);

    let subs = alerts::get_webpush_subscriptions(&pool, user_id).await.unwrap();
    assert_eq!(subs.len(), 1);
    assert_eq!(subs[0].endpoint, endpoint);

    let prefs = alerts::get_preferences(&pool, user_id).await.unwrap();
    assert!(prefs.web_push_enabled);

    // Delete
    let deleted = alerts::delete_webpush_subscription(&pool, user_id, &endpoint).await.unwrap();
    assert!(deleted);

    let subs_after = alerts::get_webpush_subscriptions(&pool, user_id).await.unwrap();
    assert!(subs_after.is_empty());
}
