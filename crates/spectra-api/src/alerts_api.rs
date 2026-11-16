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
