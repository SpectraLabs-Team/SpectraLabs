//! M27: In-app inbox, Telegram pairing, and Web Push subscriptions.

use serde_json::json;
use spectra_db::alerts::{self, AlertKind, Channel, NewAlert};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use uuid::Uuid;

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
