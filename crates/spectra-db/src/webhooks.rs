//! M27 tasks 7 & 8: Webhook destinations, signing secrets, and rotation.
//!
//! Webhook destinations receive alert notifications over HTTPS with HMAC-SHA256 signatures.

use std::fmt;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

/// Errors arising from webhook operations.
#[derive(Debug)]
pub enum WebhookError {
    Db(sqlx::Error),
    BadRequest(String),
    NotFound(String),
}

impl fmt::Display for WebhookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Db(e) => write!(f, "database error: {e}"),
            Self::BadRequest(msg) => write!(f, "bad request: {msg}"),
            Self::NotFound(msg) => write!(f, "not found: {msg}"),
        }
    }
}

impl std::error::Error for WebhookError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Db(e) => Some(e),
            _ => None,
        }
    }
}

impl From<sqlx::Error> for WebhookError {
    fn from(err: sqlx::Error) -> Self {
        Self::Db(err)
    }
}

/// A configured webhook destination for a user / workspace.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct WebhookDestination {
    pub id: Uuid,
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub url: String,
    pub signing_secret: String,
    pub description: String,
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Generates a cryptographically random webhook signing secret (`whsec_...`).
#[must_use]
pub fn generate_signing_secret() -> String {
    format!("whsec_{}{}", crate::new_id().simple(), crate::new_id().simple())
}

/// Redacts a signing secret for safe display (shows prefix and last 4 characters).
#[must_use]
pub fn mask_signing_secret(secret: &str) -> String {
    if secret.len() <= 10 {
        return "whsec_****".to_string();
    }
    let suffix = &secret[secret.len().saturating_sub(4)..];
    format!("whsec_****{suffix}")
}

/// Creates a new webhook destination.
pub async fn create_destination(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
    url: &str,
    description: &str,
) -> Result<WebhookDestination, WebhookError> {
    if !url.starts_with("https://") {
        return Err(WebhookError::BadRequest("webhook url must start with https://".to_string()));
    }
    let id = crate::new_id();
    let signing_secret = generate_signing_secret();
    let row = sqlx::query_as::<_, WebhookDestination>(
        r"
        INSERT INTO webhook_destinations (id, user_id, workspace_id, url, signing_secret, description, enabled)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        RETURNING id, user_id, workspace_id, url, signing_secret, description, enabled, created_at, updated_at
        ",
    )
    .bind(id)
    .bind(user_id)
    .bind(workspace_id)
    .bind(url)
    .bind(&signing_secret)
    .bind(description)
    .fetch_one(pool)
    .await?;

    Ok(row)
}

/// Lists webhook destinations for a user and optional workspace.
pub async fn list_destinations(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
) -> Result<Vec<WebhookDestination>, WebhookError> {
    let rows = if let Some(ws) = workspace_id {
        sqlx::query_as::<_, WebhookDestination>(
            r"
            SELECT id, user_id, workspace_id, url, signing_secret, description, enabled, created_at, updated_at
              FROM webhook_destinations
             WHERE user_id = $1 AND (workspace_id = $2 OR workspace_id IS NULL)
             ORDER BY created_at DESC
            ",
        )
        .bind(user_id)
        .bind(ws)
        .fetch_all(pool)
        .await?
    } else {
        sqlx::query_as::<_, WebhookDestination>(
            r"
            SELECT id, user_id, workspace_id, url, signing_secret, description, enabled, created_at, updated_at
              FROM webhook_destinations
             WHERE user_id = $1
             ORDER BY created_at DESC
            ",
        )
        .bind(user_id)
        .fetch_all(pool)
        .await?
    };

    Ok(rows)
}

/// Gets a specific webhook destination by id for a user.
pub async fn get_destination(
    pool: &PgPool,
    id: Uuid,
    user_id: Uuid,
) -> Result<Option<WebhookDestination>, WebhookError> {
    let row = sqlx::query_as::<_, WebhookDestination>(
        r"
        SELECT id, user_id, workspace_id, url, signing_secret, description, enabled, created_at, updated_at
          FROM webhook_destinations
         WHERE id = $1 AND user_id = $2
        ",
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    Ok(row)
}

/// Deletes a webhook destination.
pub async fn delete_destination(pool: &PgPool, id: Uuid, user_id: Uuid) -> Result<bool, WebhookError> {
    let res = sqlx::query("DELETE FROM webhook_destinations WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(user_id)
        .execute(pool)
        .await?;

    Ok(res.rows_affected() > 0)
}

/// Rotates the signing secret for an existing destination (M27 Task 8).
pub async fn rotate_destination_secret(
    pool: &PgPool,
    id: Uuid,
    user_id: Uuid,
) -> Result<WebhookDestination, WebhookError> {
    let new_secret = generate_signing_secret();
    let row = sqlx::query_as::<_, WebhookDestination>(
        r"
        UPDATE webhook_destinations
           SET signing_secret = $1, updated_at = now()
         WHERE id = $2 AND user_id = $3
        RETURNING id, user_id, workspace_id, url, signing_secret, description, enabled, created_at, updated_at
        ",
    )
    .bind(&new_secret)
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| WebhookError::NotFound("webhook destination not found".to_string()))?;

    Ok(row)
}

/// Gets all active webhook destinations for a user (used by the delivery worker).
pub async fn get_active_destinations_for_user(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Vec<WebhookDestination>, WebhookError> {
    let rows = sqlx::query_as::<_, WebhookDestination>(
        r"
        SELECT id, user_id, workspace_id, url, signing_secret, description, enabled, created_at, updated_at
          FROM webhook_destinations
         WHERE user_id = $1 AND enabled = true
         ORDER BY created_at ASC
        ",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_signing_secret() {
        let sec1 = generate_signing_secret();
        let sec2 = generate_signing_secret();
        assert!(sec1.starts_with("whsec_"));
        assert!(sec2.starts_with("whsec_"));
        assert_ne!(sec1, sec2);
        assert_eq!(sec1.len(), 70); // "whsec_" (6) + 64 hex chars
    }

    #[test]
    fn test_mask_signing_secret() {
        assert_eq!(mask_signing_secret("whsec_1234567890abcdef"), "whsec_****cdef");
        assert_eq!(mask_signing_secret("short"), "whsec_****");
    }
}
