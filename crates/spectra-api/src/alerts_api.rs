//! M27: Alert preferences and unsubscribe endpoints.
//!
//! Handles opting in and out of alert channels (email, webhook) and processing one-click
//! unsubscribe links containing unique tokens without requiring interactive authentication.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{Query, State};
use axum::response::Response;
use axum::Extension;
use serde::Deserialize;
use serde_json::json;
use spectra_db::alerts::{self, Channel};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::jobs_api::{context, to_json};
use crate::{error_response, error_with_code, AppState, Identity};

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct UpdatePreferencesRequest {
    pub email_enabled: Option<bool>,
    pub webhook_enabled: Option<bool>,
    pub in_app_enabled: Option<bool>,
    pub telegram_enabled: Option<bool>,
    pub web_push_enabled: Option<bool>,
    pub digest_enabled: Option<bool>,
    pub quiet_hours_enabled: Option<bool>,
    pub quiet_hours_start: Option<String>,
    pub quiet_hours_end: Option<String>,
    pub timezone: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct HistoryQuery {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UnsubscribeQuery {
    pub token: String,
    pub channel: Option<String>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct UnsubscribeRequest {
    pub token: String,
    pub channel: Option<String>,
}

/// GET /api/v1/alerts/preferences
pub(crate) async fn get_preferences(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view notification preferences.");
    };
    let prefs = match alerts::get_preferences(&pool, user_id).await {
        Ok(p) => p,
        Err(e) => return error_response(500, format!("Failed to load preferences: {e}")),
    };
    to_json(
        200,
        &json!({
            "user_id": prefs.user_id,
            "email_enabled": prefs.email_enabled,
            "webhook_enabled": prefs.webhook_enabled,
            "in_app_enabled": prefs.in_app_enabled,
            "telegram_enabled": prefs.telegram_enabled,
            "web_push_enabled": prefs.web_push_enabled,
            "telegram_chat_id": prefs.telegram_chat_id,
            "unsubscribe_token": prefs.unsubscribe_token,
            "digest_enabled": prefs.digest_enabled,
            "quiet_hours_enabled": prefs.quiet_hours_enabled,
            "quiet_hours_start": prefs.quiet_hours_start,
            "quiet_hours_end": prefs.quiet_hours_end,
            "timezone": prefs.timezone,
            "updated_at": prefs.updated_at,
        }),
    )
}

/// PUT /api/v1/alerts/preferences
pub(crate) async fn update_preferences(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to update notification preferences.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read the request body.");
    };
    let req: UpdatePreferencesRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid request: {e}")),
    };

    let prefs = match alerts::update_preferences(
        &pool,
        user_id,
        req.email_enabled,
        req.webhook_enabled,
        req.in_app_enabled,
        req.telegram_enabled,
        req.web_push_enabled,
        req.digest_enabled,
        req.quiet_hours_enabled,
        req.quiet_hours_start.as_deref(),
        req.quiet_hours_end.as_deref(),
        req.timezone.as_deref(),
    )
    .await
    {
        Ok(p) => p,
        Err(e) => return error_response(500, format!("Failed to update preferences: {e}")),
    };

    to_json(
        200,
        &json!({
            "user_id": prefs.user_id,
            "email_enabled": prefs.email_enabled,
            "webhook_enabled": prefs.webhook_enabled,
            "in_app_enabled": prefs.in_app_enabled,
            "telegram_enabled": prefs.telegram_enabled,
            "web_push_enabled": prefs.web_push_enabled,
            "telegram_chat_id": prefs.telegram_chat_id,
            "unsubscribe_token": prefs.unsubscribe_token,
            "digest_enabled": prefs.digest_enabled,
            "quiet_hours_enabled": prefs.quiet_hours_enabled,
            "quiet_hours_start": prefs.quiet_hours_start,
            "quiet_hours_end": prefs.quiet_hours_end,
            "timezone": prefs.timezone,
            "updated_at": prefs.updated_at,
        }),
    )
}

/// GET /api/v1/alerts/history or /api/v1/me/alerts/history (M27 task 6)
pub(crate) async fn get_history(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Query(q): Query<HistoryQuery>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view alert history.");
    };
    let limit = q.limit.unwrap_or(50);
    let offset = q.offset.unwrap_or(0);
    let (items, total) = match alerts::get_history(&pool, user_id, limit, offset).await {
        Ok(h) => h,
        Err(e) => return error_response(500, format!("Failed to load alert history: {e}")),
    };
    to_json(
        200,
        &json!({
            "events": items,
            "total": total,
            "limit": limit.clamp(1, 100),
            "offset": offset.max(0),
        }),
    )
}

/// GET /api/v1/admin/alerts/failed (M27 task 13: failures in the admin console)
pub(crate) async fn get_admin_failed_deliveries(
    State(st): State<AppState>,
    identity: Option<axum::extract::Extension<crate::identity::Identity>>,
    Query(q): Query<HistoryQuery>,
) -> Response {
    if !identity.is_some_and(|i| i.platform_admin) {
        return error_with_code(403, "forbidden", "requires platform admin role");
    }
    let Some(pool) = &st.db else {
        return error_response(503, "Database unavailable.");
    };
    let limit = q.limit.unwrap_or(50);
    let offset = q.offset.unwrap_or(0);
    let (failed, total) = match alerts::get_failed_deliveries(pool, limit, offset).await {
        Ok(f) => f,
        Err(e) => return error_response(500, format!("Failed to load failed deliveries: {e}")),
    };
    to_json(
        200,
        &json!({
            "failed": failed,
            "total": total,
            "limit": limit.clamp(1, 100),
            "offset": offset.max(0),
        }),
    )
}

fn parse_channel(channel: Option<&str>) -> Channel {
    match channel.map(str::to_ascii_lowercase).as_deref() {
        Some("webhook") => Channel::Webhook,
        Some("in_app") => Channel::InApp,
        Some("telegram") => Channel::Telegram,
        Some("web_push") => Channel::WebPush,
        _ => Channel::Email,
    }
}

/// GET /api/v1/alerts/unsubscribe (Public endpoint for one-click unsubscribe via email link)
pub(crate) async fn unsubscribe_get(
    State(st): State<AppState>,
    Query(q): Query<UnsubscribeQuery>,
) -> Response {
    let Some(pool) = &st.db else {
        return error_response(503, "Database unavailable.");
    };

    let channel = parse_channel(q.channel.as_deref());
    let token = q.token.trim();
    if token.is_empty() {
        return error_with_code(400, "invalid_token", "Unsubscribe token is required.");
    }

    let uid = match alerts::unsubscribe_by_token(pool, token, channel).await {
        Ok(u) => u,
        Err(e) => return error_response(500, format!("Failed to process unsubscribe: {e}")),
    };

    match uid {
        Some(user_id) => to_json(
            200,
            &json!({
                "ok": true,
                "user_id": user_id,
                "channel": channel.as_str(),
                "unsubscribed": true,
                "message": format!("Successfully unsubscribed from {} alerts.", channel.as_str()),
            }),
        ),
        None => error_with_code(404, "not_found", "Invalid or expired unsubscribe link."),
    }
}

/// POST /api/v1/alerts/unsubscribe (Public endpoint for unsubscribe via token)
pub(crate) async fn unsubscribe_post(
    State(st): State<AppState>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Some(pool) = &st.db else {
        return error_response(503, "Database unavailable.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read the request body.");
    };
    let req: UnsubscribeRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid request: {e}")),
    };

    let channel = parse_channel(req.channel.as_deref());
    let token = req.token.trim();
    if token.is_empty() {
        return error_with_code(400, "invalid_token", "Unsubscribe token is required.");
    }

    let uid = match alerts::unsubscribe_by_token(pool, token, channel).await {
        Ok(u) => u,
        Err(e) => return error_response(500, format!("Failed to process unsubscribe: {e}")),
    };

    match uid {
        Some(user_id) => to_json(
            200,
            &json!({
                "ok": true,
                "user_id": user_id,
                "channel": channel.as_str(),
                "unsubscribed": true,
                "message": format!("Successfully unsubscribed from {} alerts.", channel.as_str()),
            }),
        ),
        None => error_with_code(404, "not_found", "Invalid or expired unsubscribe link."),
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct InboxQuery {
    pub unread_only: Option<bool>,
    pub kind: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

/// GET /api/v1/alerts/inbox
pub(crate) async fn get_inbox(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Query(q): Query<InboxQuery>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view notification inbox.");
    };

    let limit = q.limit.unwrap_or(50);
    let offset = q.offset.unwrap_or(0);
    let unread_only = q.unread_only.unwrap_or(false);

    let (items, total) =
        match alerts::get_inbox_notifications(&pool, user_id, unread_only, q.kind.as_deref(), limit, offset)
            .await
        {
            Ok(r) => r,
            Err(e) => return error_response(500, format!("Failed to load notifications: {e}")),
        };

    let unread_count = alerts::count_unread_notifications(&pool, user_id).await.unwrap_or(0);

    to_json(
        200,
        &json!({
            "notifications": items,
            "total": total,
            "unread_count": unread_count,
            "limit": limit.clamp(1, 100),
            "offset": offset.max(0),
        }),
    )
}

/// POST /api/v1/alerts/inbox/{id}/read
pub(crate) async fn mark_inbox_read(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    axum::extract::Path(delivery_id): axum::extract::Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to update notifications.");
    };

    match alerts::mark_notification_read(&pool, user_id, delivery_id).await {
        Ok(true) => to_json(200, &json!({ "ok": true, "marked": true })),
        Ok(false) => to_json(200, &json!({ "ok": true, "marked": false })),
        Err(e) => error_response(500, format!("Failed to mark notification read: {e}")),
    }
}

/// POST /api/v1/alerts/inbox/read-all
pub(crate) async fn mark_all_inbox_read(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to update notifications.");
    };

    match alerts::mark_all_notifications_read(&pool, user_id).await {
        Ok(affected) => to_json(200, &json!({ "ok": true, "marked_count": affected })),
        Err(e) => error_response(500, format!("Failed to mark notifications read: {e}")),
    }
}

/// GET /api/v1/alerts/inbox/unread-count
pub(crate) async fn get_inbox_unread_count(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to check unread notifications.");
    };

    match alerts::count_unread_notifications(&pool, user_id).await {
        Ok(count) => to_json(200, &json!({ "unread_count": count })),
        Err(e) => error_response(500, format!("Failed to count unread notifications: {e}")),
    }
}

/// POST /api/v1/alerts/telegram/pair
pub(crate) async fn pair_telegram(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to connect Telegram.");
    };

    let token = match alerts::create_telegram_pairing_token(&pool, user_id, 15).await {
        Ok(t) => t,
        Err(e) => return error_response(500, format!("Failed to create Telegram pairing token: {e}")),
    };

    let bot_username =
        std::env::var("TELEGRAM_BOT_USERNAME").unwrap_or_else(|_| "SpectraLabsAlertsBot".to_string());
    let bot_url = format!("https://t.me/{bot_username}?start={token}");

    to_json(
        200,
        &json!({
            "pairing_token": token,
            "bot_username": bot_username,
            "bot_url": bot_url,
            "expires_in_minutes": 15,
        }),
    )
}

/// GET /api/v1/alerts/telegram/status
pub(crate) async fn get_telegram_status(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view Telegram status.");
    };

    let prefs = match alerts::get_preferences(&pool, user_id).await {
        Ok(p) => p,
        Err(e) => return error_response(500, format!("Failed to load preferences: {e}")),
    };

    let pairing = alerts::get_telegram_pairing(&pool, user_id).await.unwrap_or(None);

    to_json(
        200,
        &json!({
            "connected": prefs.telegram_enabled && prefs.telegram_chat_id.is_some(),
            "chat_id": prefs.telegram_chat_id,
            "username": pairing.and_then(|p| p.telegram_username),
        }),
    )
}

/// POST /api/v1/alerts/telegram/disconnect
pub(crate) async fn disconnect_telegram(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to disconnect Telegram.");
    };

    match alerts::disconnect_telegram(&pool, user_id).await {
        Ok(_) => to_json(200, &json!({ "ok": true, "connected": false })),
        Err(e) => error_response(500, format!("Failed to disconnect Telegram: {e}")),
    }
}

/// POST /api/v1/alerts/telegram/test
pub(crate) async fn test_telegram(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to test Telegram.");
    };

    let prefs = match alerts::get_preferences(&pool, user_id).await {
        Ok(p) => p,
        Err(e) => return error_response(500, format!("Failed to check Telegram configuration: {e}")),
    };

    if !prefs.telegram_enabled || prefs.telegram_chat_id.is_none() {
        return error_response(400, "Telegram is not connected for this account.");
    }

    let alert = alerts::NewAlert {
        user_id,
        workspace_id: Some(ws),
        kind: alerts::AlertKind::PaperFill,
        title: "SpectraLabs Test Alert".to_string(),
        body: "Your Telegram alerts are properly configured and working!".to_string(),
        payload: json!({ "test": true }),
        dedupe_key: format!("test_telegram:{}", spectra_db::new_id()),
    };

    match alerts::enqueue(&pool, &alert, &[Channel::Telegram]).await {
        Ok(Some(id)) => to_json(200, &json!({ "ok": true, "event_id": id })),
        Ok(None) => to_json(200, &json!({ "ok": true, "message": "Alert already queued" })),
        Err(e) => error_response(500, format!("Failed to queue test alert: {e}")),
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct TelegramWebhookUpdate {
    pub update_id: Option<i64>,
    pub message: Option<TelegramMessage>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TelegramMessage {
    pub message_id: Option<i64>,
    pub from: Option<TelegramUser>,
    pub chat: Option<TelegramChat>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TelegramUser {
    pub id: i64,
    pub is_bot: Option<bool>,
    pub first_name: Option<String>,
    pub username: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TelegramChat {
    pub id: i64,
    pub title: Option<String>,
    pub username: Option<String>,
    pub r#type: Option<String>,
}

/// POST /api/v1/alerts/telegram/webhook (Public Telegram Bot Webhook)
pub(crate) async fn telegram_bot_webhook(
    State(st): State<AppState>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Some(pool) = &st.db else {
        return error_response(503, "Database unavailable.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read update body.");
    };

    let update: TelegramWebhookUpdate = match serde_json::from_slice(&bytes) {
        Ok(u) => u,
        Err(_) => return to_json(200, &json!({ "ok": true })), // Always 200 to Telegram
    };

    let Some(msg) = update.message else {
        return to_json(200, &json!({ "ok": true }));
    };

    let Some(text) = msg.text else {
        return to_json(200, &json!({ "ok": true }));
    };

    let Some(chat) = msg.chat else {
        return to_json(200, &json!({ "ok": true }));
    };

    let trimmed = text.trim();
    if trimmed.starts_with("/start ") {
        let token = trimmed.trim_start_matches("/start ").trim();
        let chat_id_str = chat.id.to_string();
        let username = msg.from.and_then(|u| u.username).or(chat.username);

        let paired = alerts::confirm_telegram_pairing(pool, token, &chat_id_str, username.as_deref())
            .await
            .unwrap_or(None);

        if let Some(_user_id) = paired {
            if let Ok(bot_token) = std::env::var("TELEGRAM_BOT_TOKEN") {
                let client = reqwest::Client::new();
                let send_url = format!("https://api.telegram.org/bot{bot_token}/sendMessage");
                let _ = client
                    .post(&send_url)
                    .json(&json!({
                        "chat_id": chat.id,
                        "text": "Your Telegram account has been linked to SpectraLabs! You will now receive instant alerts here.",
                        "parse_mode": "Markdown",
                    }))
                    .send()
                    .await;
            }
        }
    }

    to_json(200, &json!({ "ok": true }))
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct WebPushKeys {
    pub p256dh: String,
    pub auth: String,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct WebPushSubscribeRequest {
    pub endpoint: String,
    pub keys: WebPushKeys,
    pub user_agent: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct WebPushUnsubscribeQuery {
    pub endpoint: String,
}

/// GET /api/v1/alerts/webpush/vapid-key
pub(crate) async fn get_webpush_vapid_key(
    State(_st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let Ok(_) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view VAPID public key.");
    };

    let vapid_public_key = std::env::var("VAPID_PUBLIC_KEY").unwrap_or_else(|_| {
        "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXY5CEv48JU".to_string()
    });

    to_json(200, &json!({ "public_key": vapid_public_key }))
}

/// POST /api/v1/alerts/webpush/subscribe
pub(crate) async fn subscribe_webpush(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to subscribe to Web Push.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read request body.");
    };

    let req: WebPushSubscribeRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid subscription: {e}")),
    };

    match alerts::save_webpush_subscription(
        &pool,
        user_id,
        &req.endpoint,
        &req.keys.p256dh,
        &req.keys.auth,
        req.user_agent.as_deref(),
    )
    .await
    {
        Ok(sub) => to_json(200, &json!({ "ok": true, "id": sub.id })),
        Err(e) => error_response(500, format!("Failed to save subscription: {e}")),
    }
}

/// DELETE /api/v1/alerts/webpush/subscribe
pub(crate) async fn unsubscribe_webpush(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Query(q): Query<WebPushUnsubscribeQuery>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to unsubscribe from Web Push.");
    };

    match alerts::delete_webpush_subscription(&pool, user_id, &q.endpoint).await {
        Ok(_) => to_json(200, &json!({ "ok": true })),
        Err(e) => error_response(500, format!("Failed to delete subscription: {e}")),
    }
}
