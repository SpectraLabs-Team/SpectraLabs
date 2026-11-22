//! M27 tasks 7 & 8: Webhook destination management, secret rotation, and test delivery.
//!
//! Exposes:
//! - `GET /api/v1/alerts/webhooks`: list destinations (masked secrets)
//! - `POST /api/v1/alerts/webhooks`: create destination (SSRF-validated, returns full secret once)
//! - `DELETE /api/v1/alerts/webhooks/:id`: delete destination
//! - `POST /api/v1/alerts/webhooks/:id/rotate`: rotate signing secret
//! - `POST /api/v1/alerts/webhooks/:id/test`: test webhook endpoint through SSRF guard

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{Path, State};
use axum::response::Response;
use axum::Extension;
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use spectra_db::webhooks::{self, mask_signing_secret};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::jobs_api::{context, to_json};
use crate::outbound::OutboundContext;
use crate::ssrf;
use crate::webhook::deliver_webhook;
use crate::{error_response, AppState, Identity};

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct CreateWebhookRequest {
    pub url: String,
    pub description: Option<String>,
}

/// GET /api/v1/alerts/webhooks
pub(crate) async fn list_webhooks(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => {
            if st.db.is_none() {
                return to_json(200, &json!({ "ok": true, "webhooks": [] }));
            }
            return r;
        }
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to manage webhooks.");
    };

    match webhooks::list_destinations(&pool, user_id, Some(workspace_id)).await {
        Ok(destinations) => {
            let items: Vec<serde_json::Value> = destinations
                .into_iter()
                .map(|d| {
                    json!({
                        "id": d.id,
                        "url": d.url,
                        "description": d.description,
                        "masked_secret": mask_signing_secret(&d.signing_secret),
                        "enabled": d.enabled,
                        "created_at": d.created_at,
                        "updated_at": d.updated_at,
                    })
                })
                .collect();
            to_json(200, &json!({ "ok": true, "webhooks": items }))
        }
        Err(e) => error_response(500, format!("Failed to list webhooks: {e}")),
    }
}

/// POST /api/v1/alerts/webhooks
pub(crate) async fn create_webhook(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => {
            if st.db.is_none() {
                return to_json(200, &json!({ "ok": true, "webhooks": [] }));
            }
            return r;
        }
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to manage webhooks.");
    };

    let bytes = match body {
        Ok(b) => b,
        Err(e) => return error_response(400, format!("Invalid body: {e}")),
    };
    let req: CreateWebhookRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(400, format!("Malformed JSON: {e}")),
    };

    let url_trimmed = req.url.trim();
    if !url_trimmed.starts_with("https://") {
        return error_response(400, "Webhook destination must use HTTPS (http is rejected by SSRF guard).");
    }

    // SSRF pre-check: validate scheme and destination IP address
    if let Err(e) = ssrf::validate_and_resolve_url(url_trimmed).await {
        return error_response(400, format!("SSRF guard rejected webhook destination: {e}"));
    }

    let description = req.description.as_deref().unwrap_or("").trim();
    match webhooks::create_destination(&pool, user_id, Some(workspace_id), url_trimmed, description).await {
        Ok(dest) => to_json(
            201,
            &json!({
                "ok": true,
                "webhook": {
                    "id": dest.id,
                    "url": dest.url,
                    "description": dest.description,
                    "signing_secret": dest.signing_secret,
                    "masked_secret": mask_signing_secret(&dest.signing_secret),
                    "enabled": dest.enabled,
                    "created_at": dest.created_at,
                }
            }),
        ),
        Err(e) => error_response(500, format!("Failed to create webhook: {e}")),
    }
}

/// DELETE /api/v1/alerts/webhooks/:id
pub(crate) async fn delete_webhook(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(dest_id): Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to manage webhooks.");
    };

    match webhooks::delete_destination(&pool, dest_id, user_id).await {
        Ok(true) => to_json(200, &json!({ "ok": true, "deleted": true })),
        Ok(false) => error_response(404, "Webhook destination not found."),
        Err(e) => error_response(500, format!("Failed to delete webhook: {e}")),
    }
}

/// POST /api/v1/alerts/webhooks/:id/rotate
pub(crate) async fn rotate_webhook_secret(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(dest_id): Path<Uuid>,
) -> Response {
    let (pool, _) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to manage webhooks.");
    };

    match webhooks::rotate_destination_secret(&pool, dest_id, user_id).await {
        Ok(dest) => to_json(
            200,
            &json!({
                "ok": true,
                "id": dest.id,
                "new_signing_secret": dest.signing_secret,
                "masked_secret": mask_signing_secret(&dest.signing_secret),
                "updated_at": dest.updated_at,
            }),
        ),
        Err(webhooks::WebhookError::NotFound(_)) => error_response(404, "Webhook destination not found."),
        Err(e) => error_response(500, format!("Failed to rotate webhook secret: {e}")),
    }
}

/// POST /api/v1/alerts/webhooks/:id/test
pub(crate) async fn test_webhook_delivery(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(dest_id): Path<Uuid>,
) -> Response {
    let (pool, workspace_id) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => {
            if st.db.is_none() {
                return to_json(200, &json!({ "ok": true, "webhooks": [] }));
            }
            return r;
        }
    };
    let Ok(user_id) = Uuid::parse_str(&id.user) else {
        return error_response(401, "Sign in to manage webhooks.");
    };

    let dest = match webhooks::get_destination(&pool, dest_id, user_id).await {
        Ok(Some(d)) => d,
        Ok(None) => return error_response(404, "Webhook destination not found."),
        Err(e) => return error_response(500, format!("Database error: {e}")),
    };

    let ctx = OutboundContext::new("webhook_test")
        .with_user(user_id.to_string())
        .with_workspace(workspace_id.to_string());

    let payload = json!({
        "event": "webhook_test",
        "title": "Webhook Test Delivery",
        "body": "This is a test notification from SpectraLabs to verify endpoint delivery and signature verification.",
        "destination_id": dest.id,
        "sent_at": Utc::now().to_rfc3339(),
    });

    match deliver_webhook(&st.outbound, &dest.url, "webhook_test", &payload, Some(&dest.signing_secret), &ctx)
        .await
    {
        Ok(res) => to_json(
            200,
            &json!({
                "ok": true,
                "delivered": true,
                "status_code": res.status_code,
                "duration_ms": res.duration_ms,
                "destination_url": res.destination_url,
            }),
        ),
        Err(e) => error_response(400, format!("Webhook test delivery failed: {e}")),
    }
}
