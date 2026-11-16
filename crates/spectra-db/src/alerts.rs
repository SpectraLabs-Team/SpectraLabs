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

/// Records how a claimed delivery went (`error` `None`: sent). Returns its new status, or `None`
/// when `worker` no longer holds the claim and nothing was changed.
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
