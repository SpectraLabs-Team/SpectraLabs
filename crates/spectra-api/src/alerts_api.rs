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
        Err(_) if st.db.is_none() => {
            return to_json(
                200,
                &json!({
                    "user_id": id.user,
                    "email_enabled": true,
                    "webhook_enabled": false,
                    "in_app_enabled": true,
                    "telegram_enabled": false,
                    "web_push_enabled": false,
                    "telegram_chat_id": null,
                    "unsubscribe_token": "dev",
                    "digest_enabled": false,
                    "quiet_hours_enabled": false,
                    "quiet_hours_start": null,
                    "quiet_hours_end": null,
                    "timezone": "UTC",
                    "updated_at": null,
                }),
            );
        }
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
        Err(_) if st.db.is_none() => {
            return to_json(
                200,
                &json!({
                    "events": [],
                    "total": 0,
                    "limit": q.limit.unwrap_or(50).clamp(1, 100),
                    "offset": q.offset.unwrap_or(0).max(0),
                }),
            );
        }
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
    let limit = q.limit.unwrap_or(50);
    let offset = q.offset.unwrap_or(0);

    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(_) if st.db.is_none() => {
            return to_json(
                200,
                &json!({
                    "notifications": [],
                    "total": 0,
                    "unread_count": 0,
                    "limit": limit.clamp(1, 100),
                    "offset": offset.max(0),
                }),
            );
        }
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
        Err(_) if st.db.is_none() => return to_json(200, &json!({ "unread_count": 0 })),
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
        Err(_) if st.db.is_none() => {
            return to_json(
                200,
                &json!({
                    "enabled": false,
                    "connected": false,
                    "pairing": null,
                }),
            );
        }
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

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct CreateAlertRuleRequest {
    pub name: String,
    pub condition_type: String,
    pub symbol: Option<String>,
    pub formula: Option<String>,
    pub screen_id: Option<Uuid>,
    pub target_price: Option<f64>,
    pub baseline_price: Option<f64>,
    pub pct_threshold: Option<f64>,
    pub frequency: Option<String>,
    pub min_interval_seconds: Option<i64>,
    pub workspace_id: Option<Uuid>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct UpdateAlertRuleRequest {
    pub name: Option<String>,
    pub active: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ListAlertRulesQuery {
    pub workspace_id: Option<Uuid>,
    pub active_only: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct BarPayload {
    pub ts_ns: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct DryRunRuleRequest {
    pub condition_type: String,
    pub symbol: Option<String>,
    pub formula: Option<String>,
    pub target_price: Option<f64>,
    pub baseline_price: Option<f64>,
    pub pct_threshold: Option<f64>,
    pub sample_bars: Option<Vec<BarPayload>>,
}

/// Helper to generate default 30-day simulated bars for dry-run if none provided.
fn generate_default_dry_run_bars(_symbol: &str) -> Vec<spectra_core::Bar> {
    use spectra_core::{Bar, Price, Qty};
    let mut bars = Vec::with_capacity(30);
    let base_price = 2500.0;
    let now_ns = chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0);
    let day_ns = 86_400_000_000_000_i64;

    for i in 0..30 {
        let ts = now_ns - (30 - i as i64) * day_ns;
        let trend = (i as f64) * 6.5 + ((i as f64) * 0.4).sin() * 25.0;
        let c = base_price + trend;
        let o = c - 6.0;
        let h = c + 18.0;
        let l = c - 12.0;
        bars.push(Bar::new(
            ts,
            0,
            Price::from_f64(o).unwrap_or(Price::ZERO),
            Price::from_f64(h).unwrap_or(Price::ZERO),
            Price::from_f64(l).unwrap_or(Price::ZERO),
            Price::from_f64(c).unwrap_or(Price::ZERO),
            Qty::from_f64(150_000.0).unwrap_or(Qty::ZERO),
        ));
    }
    bars
}

/// POST /api/v1/alerts/rules
pub(crate) async fn create_alert_rule(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to create alert rules.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read request body.");
    };
    let req: CreateAlertRuleRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid alert rule request: {e}")),
    };

    let name = req.name.trim();
    if name.is_empty() || name.len() > 120 {
        return error_response(400, "Alert rule name must be between 1 and 120 characters.");
    }
    // Postgres text cannot hold a NUL byte; reject it up front rather than
    // failing at the driver with a 500.
    if name.contains('\0')
        || req.symbol.as_deref().is_some_and(|s| s.contains('\0'))
        || req.formula.as_deref().is_some_and(|f| f.contains('\0'))
    {
        return error_response(422, "Input must not contain NUL characters.");
    }

    let condition = req.condition_type.trim().to_lowercase();
    match condition.as_str() {
        "formula" | "screen" | "price_above" | "price_below" | "percent_move" => {}
        other => return error_response(400, format!("Unsupported condition type: '{other}'")),
    }

    if condition == "formula" && req.formula.as_deref().unwrap_or("").trim().is_empty() {
        return error_response(400, "Formula expression is required for formula alerts.");
    }

    // A rule must be able to fire: each condition type needs the fields its
    // evaluator reads, and those fields must be usable. Without this a rule is
    // stored but can never trigger.
    let symbol = req.symbol.as_deref().map_or("", str::trim);
    match condition.as_str() {
        "price_above" | "price_below" => {
            if symbol.is_empty() {
                return error_response(400, "A symbol is required for price alerts.");
            }
            match req.target_price {
                Some(p) if p.is_finite() && p > 0.0 => {}
                _ => return error_response(400, "A positive target_price is required for price alerts."),
            }
        }
        "percent_move" => {
            if symbol.is_empty() {
                return error_response(400, "A symbol is required for percent-move alerts.");
            }
            match req.pct_threshold {
                Some(t) if t.is_finite() && t != 0.0 => {}
                _ => {
                    return error_response(
                        400,
                        "A non-zero pct_threshold is required for percent-move alerts.",
                    )
                }
            }
        }
        "formula" => {
            let expr = req.formula.as_deref().unwrap_or("");
            if spectra_research::parse_formula(expr).is_err() {
                return error_response(400, "The formula could not be parsed.");
            }
        }
        "screen" if req.screen_id.is_none() => {
            return error_response(400, "A screen_id is required for screen alerts.");
        }
        _ => {}
    }

    let new_rule = alerts::NewAlertRule {
        user_id,
        // D-020: bind the rule to the caller's workspace; ignore any client-supplied id.
        workspace_id: Some(ws),
        name: name.to_string(),
        condition_type: condition,
        symbol: req.symbol.map(|s| s.trim().to_uppercase()),
        formula: req.formula.map(|f| f.trim().to_string()),
        screen_id: req.screen_id,
        target_price: req.target_price,
        baseline_price: req.baseline_price,
        pct_threshold: req.pct_threshold,
        frequency: req.frequency,
        min_interval_seconds: req.min_interval_seconds,
    };

    match alerts::create_alert_rule(&pool, &new_rule).await {
        Ok(rule) => to_json(201, &rule),
        Err(e) => error_response(500, format!("Failed to create alert rule: {e}")),
    }
}

/// GET /api/v1/alerts/rules
pub(crate) async fn list_alert_rules(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Query(q): Query<ListAlertRulesQuery>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(_) if st.db.is_none() => return to_json(200, &json!({ "rules": [] })),
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view alert rules.");
    };

    let active_only = q.active_only.unwrap_or(false);
    match alerts::list_alert_rules(&pool, user_id, q.workspace_id, active_only).await {
        Ok(rules) => to_json(200, &json!({ "rules": rules })),
        Err(e) => error_response(500, format!("Failed to list alert rules: {e}")),
    }
}

/// GET /api/v1/alerts/rules/{id}
pub(crate) async fn get_alert_rule(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    axum::extract::Path(rule_id): axum::extract::Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to view alert rule.");
    };

    match alerts::get_alert_rule(&pool, rule_id, user_id).await {
        Ok(Some(rule)) => to_json(200, &rule),
        Ok(None) => error_response(404, "Alert rule not found."),
        Err(e) => error_response(500, format!("Failed to fetch alert rule: {e}")),
    }
}

/// PUT /api/v1/alerts/rules/{id}
pub(crate) async fn update_alert_rule(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    axum::extract::Path(rule_id): axum::extract::Path<Uuid>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to update alert rule.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read request body.");
    };
    let req: UpdateAlertRuleRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid update request: {e}")),
    };
    // Postgres text cannot hold a NUL byte; reject it as bad input rather than
    // letting the driver raise an "invalid byte sequence" 500.
    if req.name.as_deref().is_some_and(|n| n.contains('\0')) {
        return error_response(422, "Name must not contain NUL characters.");
    }

    match alerts::update_alert_rule(&pool, rule_id, user_id, req.active, req.name.as_deref()).await {
        Ok(Some(rule)) => to_json(200, &rule),
        Ok(None) => error_response(404, "Alert rule not found."),
        Err(e) => error_response(500, format!("Failed to update alert rule: {e}")),
    }
}

/// DELETE /api/v1/alerts/rules/{id}
pub(crate) async fn delete_alert_rule(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    axum::extract::Path(rule_id): axum::extract::Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to delete alert rule.");
    };

    match alerts::delete_alert_rule(&pool, rule_id, user_id).await {
        Ok(true) => to_json(200, &json!({ "ok": true, "deleted": true })),
        Ok(false) => error_response(404, "Alert rule not found."),
        Err(e) => error_response(500, format!("Failed to delete alert rule: {e}")),
    }
}

/// POST /api/v1/alerts/rules/dry-run
pub(crate) async fn dry_run_rule_endpoint(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to run alert dry-run.");
    };

    let Ok(bytes) = body else {
        return error_response(400, "Could not read request body.");
    };
    let req: DryRunRuleRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid dry run request: {e}")),
    };

    let bars = if let Some(payload_bars) = req.sample_bars {
        payload_bars
            .into_iter()
            .map(|b| {
                spectra_core::Bar::new(
                    b.ts_ns,
                    0,
                    spectra_core::Price::from_f64(b.open).unwrap_or(spectra_core::Price::ZERO),
                    spectra_core::Price::from_f64(b.high).unwrap_or(spectra_core::Price::ZERO),
                    spectra_core::Price::from_f64(b.low).unwrap_or(spectra_core::Price::ZERO),
                    spectra_core::Price::from_f64(b.close).unwrap_or(spectra_core::Price::ZERO),
                    spectra_core::Qty::from_f64(b.volume).unwrap_or(spectra_core::Qty::ZERO),
                )
            })
            .collect()
    } else {
        generate_default_dry_run_bars(req.symbol.as_deref().unwrap_or("NIFTY"))
    };

    let rule_model = alerts::NewAlertRule {
        user_id,
        workspace_id: None,
        name: "Dry Run Test".to_string(),
        condition_type: req.condition_type,
        symbol: req.symbol,
        formula: req.formula,
        screen_id: None,
        target_price: req.target_price,
        baseline_price: req.baseline_price,
        pct_threshold: req.pct_threshold,
        frequency: None,
        min_interval_seconds: None,
    };

    match crate::scanner_daemon::dry_run_rule(&rule_model, &bars, &st.sandbox) {
        Ok(result) => to_json(200, &result),
        Err(err) => error_response(400, format!("Dry run failed: {err}")),
    }
}

/// POST /api/v1/alerts/rules/{id}/dry-run
pub(crate) async fn dry_run_saved_rule_endpoint(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    axum::extract::Path(rule_id): axum::extract::Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to run alert dry-run.");
    };

    let rule = match alerts::get_alert_rule(&pool, rule_id, user_id).await {
        Ok(Some(r)) => r,
        Ok(None) => return error_response(404, "Alert rule not found."),
        Err(e) => return error_response(500, format!("Failed to fetch rule: {e}")),
    };

    let bars = generate_default_dry_run_bars(rule.symbol.as_deref().unwrap_or("NIFTY"));

    let rule_model = alerts::NewAlertRule {
        user_id,
        workspace_id: rule.workspace_id,
        name: rule.name,
        condition_type: rule.condition_type,
        symbol: rule.symbol,
        formula: rule.formula,
        screen_id: rule.screen_id,
        target_price: rule.target_price,
        baseline_price: rule.baseline_price,
        pct_threshold: rule.pct_threshold,
        frequency: Some(rule.frequency),
        min_interval_seconds: Some(rule.min_interval_seconds),
    };

    match crate::scanner_daemon::dry_run_rule(&rule_model, &bars, &st.sandbox) {
        Ok(result) => to_json(200, &result),
        Err(err) => error_response(400, format!("Dry run failed: {err}")),
    }
}

/// POST /api/v1/alerts/rules/scan-now
pub(crate) async fn trigger_scanner_now(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(_) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to trigger scanner.");
    };

    // Load only this workspace's active rules (D-003: never scan other workspaces).
    let active_rules = match alerts::list_active_alert_rules_for_workspace(&pool, ws).await {
        Ok(r) => r,
        Err(e) => return error_response(500, format!("Failed to load active rules: {e}")),
    };

    // D-002/F27: never evaluate alerts against fabricated prices. There is no real
    // market-data feed wired into the scanner yet, so there are no prices to evaluate
    // against and no alert fires (previously every rule was scored against an invented
    // ~2,500 price). Wiring a real price source is the follow-up that lets alerts fire.
    let market_bars: std::collections::HashMap<String, Vec<spectra_core::Bar>> =
        std::collections::HashMap::new();

    let now = chrono::Utc::now();
    match crate::scanner_daemon::evaluate_eod_alerts_for_workspace(&pool, &st.sandbox, &market_bars, now, ws)
        .await
    {
        Ok(triggered) => to_json(
            200,
            &json!({
                "ok": true,
                "scanned_rules_count": active_rules.len(),
                "triggered_rules_count": triggered.len(),
                "triggered_rule_ids": triggered,
                "timestamp": now,
            }),
        ),
        Err(e) => error_response(500, format!("Failed to execute scanner: {e}")),
    }
}
