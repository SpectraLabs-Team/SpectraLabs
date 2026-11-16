//! M27: the alert delivery queue.
//!
//! A source records what fired with [`enqueue`]: one `alert_events` row, and one
//! `alert_deliveries` row per channel it goes to. A delivery worker calls [`claim`] for due
//! deliveries on its channel, sends each, and records the outcome with [`finish`]. The dashboard
//! runs the email worker and spectra-worker the webhook one; both go through the same SQL
//! functions (`alert_delivery_claim`, `alert_delivery_finish`), so the rules are in one place.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::Error;

/// What fired (M27 decision 2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AlertKind {
    RiskBreach,
    BacktestFinished,
    PaperFill,
    PaperRejection,
    PaperRunFinished,
}

impl AlertKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::RiskBreach => "risk_breach",
            Self::BacktestFinished => "backtest_finished",
            Self::PaperFill => "paper_fill",
            Self::PaperRejection => "paper_rejection",
            Self::PaperRunFinished => "paper_run_finished",
        }
    }
}

/// Where a delivery goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Channel {
    Email,
    Webhook,
}

impl Channel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Email => "email",
            Self::Webhook => "webhook",
        }
    }
}

/// Longest stored title and body; longer text is cut, not refused, so an alert is never lost to
/// its own wording.
pub const MAX_TITLE_CHARS: usize = 200;
pub const MAX_BODY_CHARS: usize = 4000;

/// An alert to record.
#[derive(Debug, Clone, PartialEq)]
pub struct NewAlert {
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub kind: AlertKind,
    pub title: String,
    pub body: String,
    pub payload: JsonValue,
    /// Names the source event (`backtest:<job id>`); a second enqueue with the same key for the
    /// same user is ignored.
    pub dedupe_key: String,
}

/// A recorded alert.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, FromRow)]
pub struct AlertEventRow {
    pub id: Uuid,
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub payload: JsonValue,
    pub dedupe_key: String,
    pub created_at: DateTime<Utc>,
}

/// One alert on one channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct DeliveryRow {
    pub id: Uuid,
    pub event_id: Uuid,
    pub user_id: Uuid,
    pub channel: String,
    pub status: String,
    pub attempts: i32,
    pub next_attempt_at: DateTime<Utc>,
    pub claimed_by: Option<String>,
    pub claimed_at: Option<DateTime<Utc>>,
    pub sent_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
}

const DELIVERY_COLUMNS: &str =
    "id, event_id, user_id, channel, status, attempts, next_attempt_at, claimed_by, \
                                claimed_at, sent_at, last_error, created_at";

fn clip(text: &str, max_chars: usize) -> String {
    match text.char_indices().nth(max_chars) {
        Some((at, _)) => text[..at].to_string(),
        None => text.to_string(),
    }
}

/// Records `alert` and queues one delivery per channel in `channels`. Returns the event id, or
/// `None` when an alert with the same dedupe key was already recorded for this user (nothing is
/// queued again).
pub async fn enqueue(pool: &PgPool, alert: &NewAlert, channels: &[Channel]) -> Result<Option<Uuid>, Error> {
    let mut tx = pool.begin().await?;
    let id: Option<Uuid> = sqlx::query_scalar(
        "INSERT INTO alert_events (user_id, workspace_id, kind, title, body, payload, dedupe_key) \
         VALUES ($1, $2, $3, $4, $5, $6, $7) \
         ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id",
    )
    .bind(alert.user_id)
    .bind(alert.workspace_id)
    .bind(alert.kind.as_str())
    .bind(clip(&alert.title, MAX_TITLE_CHARS))
    .bind(clip(&alert.body, MAX_BODY_CHARS))
    .bind(&alert.payload)
    .bind(clip(&alert.dedupe_key, MAX_TITLE_CHARS))
    .fetch_optional(&mut *tx)
    .await?;
    let Some(id) = id else { return Ok(None) };
    let channels: Vec<&str> = channels.iter().map(|c| c.as_str()).collect();
    sqlx::query(
        "INSERT INTO alert_deliveries (event_id, user_id, channel) \
         SELECT $1, $2, c FROM unnest($3::text[]) AS c ON CONFLICT DO NOTHING",
    )
    .bind(id)
    .bind(alert.user_id)
    .bind(&channels)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Some(id))
}

/// Claims up to `limit` due deliveries on `channel` for `worker`. Each is marked `sending` and its
/// attempt counted; no other worker gets it unless this one stalls for five minutes.
pub async fn claim(
    pool: &PgPool,
    channel: Channel,
    worker: &str,
    limit: i32,
) -> Result<Vec<DeliveryRow>, Error> {
    sqlx::query_as(&format!("SELECT {DELIVERY_COLUMNS} FROM alert_delivery_claim($1, $2, $3)"))
        .bind(channel.as_str())
        .bind(worker)
        .bind(limit)
        .fetch_all(pool)
        .await
}

/// Maximum delivery attempts before marking permanently failed (M27 decision 6).
pub const MAX_ATTEMPTS: i32 = 3;

/// Records how a claimed delivery went (`error` `None`: sent). Returns its new status, or `None`
/// when `worker` no longer holds the claim and nothing was changed. When failed and `attempts < 3`,
/// it is requeued with backoff; on the 3rd failed attempt it is marked `failed` permanently.
pub async fn finish(
    pool: &PgPool,
    id: Uuid,
    worker: &str,
    error: Option<&str>,
) -> Result<Option<String>, Error> {
    sqlx::query_scalar("SELECT alert_delivery_finish($1, $2, $3)")
        .bind(id)
        .bind(worker)
        .bind(error)
        .fetch_one(pool)
        .await
}

/// Variant of [`finish`] allowing custom `now` and `max_attempts` (useful in tests).
pub async fn finish_at(
    pool: &PgPool,
    id: Uuid,
    worker: &str,
    error: Option<&str>,
    now: DateTime<Utc>,
    max_attempts: i32,
) -> Result<Option<String>, Error> {
    sqlx::query_scalar("SELECT alert_delivery_finish($1, $2, $3, $4, $5)")
        .bind(id)
        .bind(worker)
        .bind(error)
        .bind(now)
        .bind(max_attempts)
        .fetch_one(pool)
        .await
}

/// One recorded alert.
pub async fn get_event(pool: &PgPool, id: Uuid) -> Result<Option<AlertEventRow>, Error> {
    sqlx::query_as(
        "SELECT id, user_id, workspace_id, kind, title, body, payload, dedupe_key, created_at \
         FROM alert_events WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// The deliveries of one alert.
pub async fn deliveries_of(pool: &PgPool, event_id: Uuid) -> Result<Vec<DeliveryRow>, Error> {
    sqlx::query_as(&format!(
        "SELECT {DELIVERY_COLUMNS} FROM alert_deliveries WHERE event_id = $1 ORDER BY channel"
    ))
    .bind(event_id)
    .fetch_all(pool)
    .await
}

/// User alert channel preferences (M27 decision 3).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct AlertPreferences {
    pub user_id: Uuid,
    pub email_enabled: bool,
    pub webhook_enabled: bool,
    pub unsubscribe_token: String,
    pub updated_at: DateTime<Utc>,
}

/// Gets or initializes a user's alert preferences. Alerts are off by default (decision 3).
pub async fn get_preferences(pool: &PgPool, user_id: Uuid) -> Result<AlertPreferences, Error> {
    let row = sqlx::query_as(
        "INSERT INTO user_alert_preferences (user_id) \
         VALUES ($1) \
         ON CONFLICT (user_id) DO UPDATE SET updated_at = user_alert_preferences.updated_at \
         RETURNING user_id, email_enabled, webhook_enabled, unsubscribe_token, updated_at",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok(row)
}

/// Sets whether a channel is enabled for a user. Disabling a channel purges queued deliveries for it.
pub async fn set_channel_enabled(
    pool: &PgPool,
    user_id: Uuid,
    channel: Channel,
    enabled: bool,
) -> Result<AlertPreferences, Error> {
    let mut tx = pool.begin().await?;
    let row: AlertPreferences = match channel {
        Channel::Email => {
            sqlx::query_as(
                "INSERT INTO user_alert_preferences (user_id, email_enabled) \
                 VALUES ($1, $2) \
                 ON CONFLICT (user_id) DO UPDATE SET email_enabled = $2, updated_at = now() \
                 RETURNING user_id, email_enabled, webhook_enabled, unsubscribe_token, updated_at",
            )
            .bind(user_id)
            .bind(enabled)
            .fetch_one(&mut *tx)
            .await?
        }
        Channel::Webhook => {
            sqlx::query_as(
                "INSERT INTO user_alert_preferences (user_id, webhook_enabled) \
                 VALUES ($1, $2) \
                 ON CONFLICT (user_id) DO UPDATE SET webhook_enabled = $2, updated_at = now() \
                 RETURNING user_id, email_enabled, webhook_enabled, unsubscribe_token, updated_at",
            )
            .bind(user_id)
            .bind(enabled)
            .fetch_one(&mut *tx)
            .await?
        }
    };

    if !enabled {
        sqlx::query("DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = $2 AND status = 'queued'")
            .bind(user_id)
            .bind(channel.as_str())
            .execute(&mut *tx)
            .await?;
    }

    tx.commit().await?;
    Ok(row)
}

/// Returns the channels the user has explicitly enabled. Empty if the user has not opted in.
pub async fn enabled_channels(pool: &PgPool, user_id: Uuid) -> Result<Vec<Channel>, Error> {
    let row: Option<(bool, bool)> = sqlx::query_as(
        "SELECT email_enabled, webhook_enabled FROM user_alert_preferences WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    let mut channels = Vec::new();
    if let Some((email, webhook)) = row {
        if email {
            channels.push(Channel::Email);
        }
        if webhook {
            channels.push(Channel::Webhook);
        }
    }
    Ok(channels)
}

/// Unsubscribes a user from a channel using their unique token (e.g. from an email link).
/// Purges any unsent queued deliveries for that user on that channel.
pub async fn unsubscribe_by_token(
    pool: &PgPool,
    token: &str,
    channel: Channel,
) -> Result<Option<Uuid>, Error> {
    let mut tx = pool.begin().await?;
    let user_id: Option<Uuid> = match channel {
        Channel::Email => {
            sqlx::query_scalar(
                "UPDATE user_alert_preferences \
                 SET email_enabled = false, updated_at = now() \
                 WHERE unsubscribe_token = $1 \
                 RETURNING user_id",
            )
            .bind(token)
            .fetch_optional(&mut *tx)
            .await?
        }
        Channel::Webhook => {
            sqlx::query_scalar(
                "UPDATE user_alert_preferences \
                 SET webhook_enabled = false, updated_at = now() \
                 WHERE unsubscribe_token = $1 \
                 RETURNING user_id",
            )
            .bind(token)
            .fetch_optional(&mut *tx)
            .await?
        }
    };

    if let Some(uid) = user_id {
        sqlx::query("DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = $2 AND status = 'queued'")
            .bind(uid)
            .bind(channel.as_str())
            .execute(&mut *tx)
            .await?;
    }

    tx.commit().await?;
    Ok(user_id)
}

/// Puts `email` on the suppression list (M27 task 5).
///
/// Any pending queued email deliveries for users with this address are marked failed immediately.
pub async fn suppress_email(
    pool: &PgPool,
    email: &str,
    reason: &str,
    source: Option<&str>,
) -> Result<(), Error> {
    let mut tx = pool.begin().await?;
    let lower_email = email.trim().to_lowercase();
    sqlx::query(
        "INSERT INTO email_suppressions (email, reason, source, created_at) \
         VALUES ($1, $2, $3, now()) \
         ON CONFLICT (email) DO UPDATE \
           SET reason = EXCLUDED.reason, source = EXCLUDED.source, created_at = now()",
    )
    .bind(&lower_email)
    .bind(reason)
    .bind(source)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE alert_deliveries \
            SET status = 'failed', last_error = 'suppressed (' || $2 || ')', claimed_by = NULL \
          WHERE channel = 'email' \
            AND status = 'queued' \
            AND user_id IN (SELECT id FROM users WHERE lower(email) = $1)",
    )
    .bind(&lower_email)
    .bind(reason)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(())
}

/// Checks whether `email` is on the suppression list.
pub async fn is_email_suppressed(pool: &PgPool, email: &str) -> Result<bool, Error> {
    let lower_email = email.trim().to_lowercase();
    let suppressed: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM email_suppressions WHERE lower(email) = $1)")
            .bind(lower_email)
            .fetch_one(pool)
            .await?;
    Ok(suppressed)
}

/// Removes `email` from the suppression list.
pub async fn unsuppress_email(pool: &PgPool, email: &str) -> Result<bool, Error> {
    let lower_email = email.trim().to_lowercase();
    let rows = sqlx::query("DELETE FROM email_suppressions WHERE lower(email) = $1")
        .bind(lower_email)
        .execute(pool)
        .await?;
    Ok(rows.rows_affected() > 0)
}

/// A delivery record formatted for history display (M27 task 6).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct AlertHistoryDelivery {
    pub id: Uuid,
    pub event_id: Uuid,
    pub channel: String,
    pub status: String,
    pub attempts: i32,
    pub sent_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// An alert event with its delivery attempts for history display (M27 task 6).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AlertHistoryItem {
    pub id: Uuid,
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub payload: JsonValue,
    pub created_at: DateTime<Utc>,
    pub deliveries: Vec<AlertHistoryDelivery>,
}

/// Retrieves the alert history for `user_id`, ordered newest first (M27 task 6).
pub async fn get_history(
    pool: &PgPool,
    user_id: Uuid,
    limit: i64,
    offset: i64,
) -> Result<(Vec<AlertHistoryItem>, i64), Error> {
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);

    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM alert_events WHERE user_id = $1")
        .bind(user_id)
        .fetch_one(pool)
        .await?;

    let events: Vec<AlertEventRow> = sqlx::query_as(
        "SELECT id, user_id, workspace_id, kind, title, body, payload, dedupe_key, created_at \
           FROM alert_events \
          WHERE user_id = $1 \
          ORDER BY created_at DESC \
          LIMIT $2 OFFSET $3",
    )
    .bind(user_id)
    .bind(limit)
    .bind(offset)
    .fetch_all(pool)
    .await?;

    if events.is_empty() {
        return Ok((Vec::new(), total));
    }

    let event_ids: Vec<Uuid> = events.iter().map(|e| e.id).collect();
    let deliveries: Vec<AlertHistoryDelivery> = sqlx::query_as(
        "SELECT id, event_id, channel, status, attempts, sent_at, last_error, created_at \
           FROM alert_deliveries \
          WHERE event_id = ANY($1) \
          ORDER BY created_at ASC",
    )
    .bind(&event_ids)
    .fetch_all(pool)
    .await?;

    let mut items = Vec::with_capacity(events.len());
    for ev in events {
        let ev_deliveries = deliveries.iter().filter(|d| d.event_id == ev.id).cloned().collect();
        items.push(AlertHistoryItem {
            id: ev.id,
            user_id: ev.user_id,
            workspace_id: ev.workspace_id,
            kind: ev.kind,
            title: ev.title,
            body: ev.body,
            payload: ev.payload,
            created_at: ev.created_at,
            deliveries: ev_deliveries,
        });
    }

    Ok((items, total))
}

#[cfg(test)]
mod tests {
    use super::clip;

    #[test]
    fn clip_cuts_on_a_character_boundary() {
        assert_eq!(clip("abc", 5), "abc");
        assert_eq!(clip("abcdef", 3), "abc");
        assert_eq!(clip("₹₹₹₹", 2), "₹₹");
    }
}
