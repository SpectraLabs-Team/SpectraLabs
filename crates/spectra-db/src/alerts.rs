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
    /// A risk limit's usage passed 80% (M8 Task 11); 100% is a [`AlertKind::RiskBreach`].
    RiskLimitWarning,
    /// A saved backtest-to-paper gap report is in Breach (M10 Task 1).
    GapBreach,
    /// The daily digest of a workspace's gap warnings (M10 Task 2).
    GapDigest,
    /// A scheduled EOD formula scanner alert (M41).
    FormulaAlert,
    /// An automated screener entry alert (M41).
    ScreenAlert,
    /// A price threshold or percentage move alert (M41).
    PriceAlert,
}

impl AlertKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::RiskBreach => "risk_breach",
            Self::BacktestFinished => "backtest_finished",
            Self::PaperFill => "paper_fill",
            Self::PaperRejection => "paper_rejection",
            Self::PaperRunFinished => "paper_run_finished",
            Self::RiskLimitWarning => "risk_limit_warning",
            Self::GapBreach => "gap_breach",
            Self::GapDigest => "gap_digest",
            Self::FormulaAlert => "formula_alert",
            Self::ScreenAlert => "screen_alert",
            Self::PriceAlert => "price_alert",
        }
    }
}

/// Where a delivery goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Channel {
    Email,
    Webhook,
    InApp,
    Telegram,
    WebPush,
}

impl Channel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Email => "email",
            Self::Webhook => "webhook",
            Self::InApp => "in_app",
            Self::Telegram => "telegram",
            Self::WebPush => "web_push",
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
    pub read_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
}

const DELIVERY_COLUMNS: &str =
    "id, event_id, user_id, channel, status, attempts, next_attempt_at, claimed_by, \
     claimed_at, sent_at, read_at, last_error, created_at";

fn clip(text: &str, max_chars: usize) -> String {
    match text.char_indices().nth(max_chars) {
        Some((at, _)) => text[..at].to_string(),
        None => text.to_string(),
    }
}

/// Records `alert` and queues one delivery per channel in `channels` at `next_attempt_at`.
pub async fn enqueue_at(
    pool: &PgPool,
    alert: &NewAlert,
    channels: &[Channel],
    next_attempt_at: DateTime<Utc>,
) -> Result<Option<Uuid>, Error> {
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
        "INSERT INTO alert_deliveries (event_id, user_id, channel, next_attempt_at, status, sent_at) \
         SELECT $1, $2, c, $4, \
                CASE WHEN c = 'in_app' THEN 'sent' ELSE 'queued' END, \
                CASE WHEN c = 'in_app' THEN now() ELSE NULL END \
         FROM unnest($3::text[]) AS c ON CONFLICT DO NOTHING",
    )
    .bind(id)
    .bind(alert.user_id)
    .bind(&channels)
    .bind(next_attempt_at)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Some(id))
}

/// Records `alert` and queues one delivery per channel in `channels`. Returns the event id, or
/// `None` when an alert with the same dedupe key was already recorded for this user (nothing is
/// queued again).
pub async fn enqueue(pool: &PgPool, alert: &NewAlert, channels: &[Channel]) -> Result<Option<Uuid>, Error> {
    enqueue_at(pool, alert, channels, Utc::now()).await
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

/// User alert channel preferences (M27 decision 3, tasks 10 & 11).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct AlertPreferences {
    pub user_id: Uuid,
    pub email_enabled: bool,
    pub webhook_enabled: bool,
    pub in_app_enabled: bool,
    pub telegram_enabled: bool,
    pub web_push_enabled: bool,
    pub telegram_chat_id: Option<String>,
    pub unsubscribe_token: String,
    pub digest_enabled: bool,
    pub quiet_hours_enabled: bool,
    pub quiet_hours_start: String,
    pub quiet_hours_end: String,
    pub timezone: String,
    pub updated_at: DateTime<Utc>,
}

/// Gets or initializes a user's alert preferences. Alerts are off by default (decision 3).
pub async fn get_preferences(pool: &PgPool, user_id: Uuid) -> Result<AlertPreferences, Error> {
    let row = sqlx::query_as(
        "INSERT INTO user_alert_preferences (user_id) \
         VALUES ($1) \
         ON CONFLICT (user_id) DO UPDATE SET updated_at = user_alert_preferences.updated_at \
         RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token, \
                   digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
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
                 RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token, \
                           digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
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
                 RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token, \
                           digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
            )
            .bind(user_id)
            .bind(enabled)
            .fetch_one(&mut *tx)
            .await?
        }
        Channel::InApp => {
            sqlx::query_as(
                "INSERT INTO user_alert_preferences (user_id, in_app_enabled) \
                 VALUES ($1, $2) \
                 ON CONFLICT (user_id) DO UPDATE SET in_app_enabled = $2, updated_at = now() \
                 RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token, \
                           digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
            )
            .bind(user_id)
            .bind(enabled)
            .fetch_one(&mut *tx)
            .await?
        }
        Channel::Telegram => {
            sqlx::query_as(
                "INSERT INTO user_alert_preferences (user_id, telegram_enabled) \
                 VALUES ($1, $2) \
                 ON CONFLICT (user_id) DO UPDATE SET telegram_enabled = $2, updated_at = now() \
                 RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token, \
                           digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
            )
            .bind(user_id)
            .bind(enabled)
            .fetch_one(&mut *tx)
            .await?
        }
        Channel::WebPush => {
            sqlx::query_as(
                "INSERT INTO user_alert_preferences (user_id, web_push_enabled) \
                 VALUES ($1, $2) \
                 ON CONFLICT (user_id) DO UPDATE SET web_push_enabled = $2, updated_at = now() \
                 RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token, \
                           digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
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

/// Updates all alert preference settings (channels, digest, quiet hours).
#[allow(clippy::too_many_arguments)]
pub async fn update_preferences(
    pool: &PgPool,
    user_id: Uuid,
    email_enabled: Option<bool>,
    webhook_enabled: Option<bool>,
    in_app_enabled: Option<bool>,
    telegram_enabled: Option<bool>,
    web_push_enabled: Option<bool>,
    digest_enabled: Option<bool>,
    quiet_hours_enabled: Option<bool>,
    quiet_hours_start: Option<&str>,
    quiet_hours_end: Option<&str>,
    timezone: Option<&str>,
) -> Result<AlertPreferences, Error> {
    let mut tx = pool.begin().await?;
    let row: AlertPreferences = sqlx::query_as(
        "INSERT INTO user_alert_preferences (
            user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, digest_enabled,
            quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at
         ) VALUES (
            $1, COALESCE($2, false), COALESCE($3, false), COALESCE($4, true), COALESCE($5, false), COALESCE($6, false), COALESCE($7, true),
            COALESCE($8, false), COALESCE($9, '22:00'), COALESCE($10, '08:00'), COALESCE($11, 'UTC'), now()
         )
         ON CONFLICT (user_id) DO UPDATE SET
            email_enabled = COALESCE($2, user_alert_preferences.email_enabled),
            webhook_enabled = COALESCE($3, user_alert_preferences.webhook_enabled),
            in_app_enabled = COALESCE($4, user_alert_preferences.in_app_enabled),
            telegram_enabled = COALESCE($5, user_alert_preferences.telegram_enabled),
            web_push_enabled = COALESCE($6, user_alert_preferences.web_push_enabled),
            digest_enabled = COALESCE($7, user_alert_preferences.digest_enabled),
            quiet_hours_enabled = COALESCE($8, user_alert_preferences.quiet_hours_enabled),
            quiet_hours_start = COALESCE($9, user_alert_preferences.quiet_hours_start),
            quiet_hours_end = COALESCE($10, user_alert_preferences.quiet_hours_end),
            timezone = COALESCE($11, user_alert_preferences.timezone),
            updated_at = now()
         RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id, unsubscribe_token,
                   digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at",
    )
    .bind(user_id)
    .bind(email_enabled)
    .bind(webhook_enabled)
    .bind(in_app_enabled)
    .bind(telegram_enabled)
    .bind(web_push_enabled)
    .bind(digest_enabled)
    .bind(quiet_hours_enabled)
    .bind(quiet_hours_start)
    .bind(quiet_hours_end)
    .bind(timezone)
    .fetch_one(&mut *tx)
    .await?;

    if email_enabled == Some(false) {
        sqlx::query(
            "DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'email' AND status = 'queued'",
        )
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    }
    if webhook_enabled == Some(false) {
        sqlx::query(
            "DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'webhook' AND status = 'queued'",
        )
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    }
    if telegram_enabled == Some(false) {
        sqlx::query(
            "DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'telegram' AND status = 'queued'",
        )
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    }
    if web_push_enabled == Some(false) {
        sqlx::query(
            "DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'web_push' AND status = 'queued'",
        )
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    Ok(row)
}

/// Returns the channels the user has explicitly enabled. Empty if the user has not opted in.
pub async fn enabled_channels(pool: &PgPool, user_id: Uuid) -> Result<Vec<Channel>, Error> {
    let row: Option<(bool, bool, bool, bool, bool, Option<String>)> = sqlx::query_as(
        "SELECT email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled, telegram_chat_id \
         FROM user_alert_preferences WHERE user_id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    let mut channels = Vec::new();
    if let Some((email, webhook, in_app, telegram, web_push, chat_id)) = row {
        if email {
            channels.push(Channel::Email);
        }
        if webhook {
            channels.push(Channel::Webhook);
        }
        if in_app {
            channels.push(Channel::InApp);
        }
        if telegram && chat_id.is_some() {
            channels.push(Channel::Telegram);
        }
        if web_push {
            channels.push(Channel::WebPush);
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
        Channel::InApp => {
            sqlx::query_scalar(
                "UPDATE user_alert_preferences \
                 SET in_app_enabled = false, updated_at = now() \
                 WHERE unsubscribe_token = $1 \
                 RETURNING user_id",
            )
            .bind(token)
            .fetch_optional(&mut *tx)
            .await?
        }
        Channel::Telegram => {
            sqlx::query_scalar(
                "UPDATE user_alert_preferences \
                 SET telegram_enabled = false, updated_at = now() \
                 WHERE unsubscribe_token = $1 \
                 RETURNING user_id",
            )
            .bind(token)
            .fetch_optional(&mut *tx)
            .await?
        }
        Channel::WebPush => {
            sqlx::query_scalar(
                "UPDATE user_alert_preferences \
                 SET web_push_enabled = false, updated_at = now() \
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

/// Parses a timezone abbreviation or numeric offset into seconds from UTC.
pub fn parse_tz_offset(tz: &str) -> i32 {
    let s = tz.trim();
    if s.eq_ignore_ascii_case("utc") || s.eq_ignore_ascii_case("gmt") || s == "Z" {
        return 0;
    }
    if s.eq_ignore_ascii_case("ist")
        || s.eq_ignore_ascii_case("asia/kolkata")
        || s.eq_ignore_ascii_case("asia/calcutta")
    {
        return 5 * 3600 + 30 * 60; // +19800 (+05:30)
    }
    if s.eq_ignore_ascii_case("est") || s.eq_ignore_ascii_case("america/new_york") {
        return -5 * 3600;
    }
    if s.eq_ignore_ascii_case("edt") {
        return -4 * 3600;
    }
    if s.eq_ignore_ascii_case("cst") || s.eq_ignore_ascii_case("america/chicago") {
        return -6 * 3600;
    }
    if s.eq_ignore_ascii_case("cdt") {
        return -5 * 3600;
    }
    if s.eq_ignore_ascii_case("pst") || s.eq_ignore_ascii_case("america/los_angeles") {
        return -8 * 3600;
    }
    if s.eq_ignore_ascii_case("pdt") {
        return -7 * 3600;
    }
    if s.eq_ignore_ascii_case("bst") || s.eq_ignore_ascii_case("europe/london") {
        return 3600;
    }
    if s.starts_with('+') || s.starts_with('-') {
        let sign = if s.starts_with('-') { -1 } else { 1 };
        let parts: Vec<&str> = s[1..].split(':').collect();
        if let Ok(hours) = parts[0].parse::<i32>() {
            let minutes = if parts.len() > 1 { parts[1].parse::<i32>().unwrap_or(0) } else { 0 };
            return sign * (hours * 3600 + minutes * 60);
        }
    }
    0
}

/// Parses an "HH:MM" 24-hour time string into (hours, minutes).
pub fn parse_hhmm(s: &str) -> Option<(u32, u32)> {
    let parts: Vec<&str> = s.trim().split(':').collect();
    if parts.len() == 2 {
        let h = parts[0].parse::<u32>().ok()?;
        let m = parts[1].parse::<u32>().ok()?;
        if h < 24 && m < 60 {
            return Some((h, m));
        }
    }
    None
}

/// Computes when a delivery attempt should next be made (M27 tasks 10 & 11).
/// Urgent alerts (RiskBreach) are sent immediately. Non-urgent alerts during quiet hours
/// are held until quiet hours end in the user's timezone.
#[allow(clippy::comparison_chain)]
pub fn compute_next_attempt_at(
    kind: AlertKind,
    prefs: &AlertPreferences,
    now: DateTime<Utc>,
) -> DateTime<Utc> {
    if kind == AlertKind::RiskBreach || !prefs.quiet_hours_enabled {
        return now;
    }

    let Some((start_h, start_m)) = parse_hhmm(&prefs.quiet_hours_start) else {
        return now;
    };
    let Some((end_h, end_m)) = parse_hhmm(&prefs.quiet_hours_end) else {
        return now;
    };

    let offset_secs = parse_tz_offset(&prefs.timezone);
    let local_timestamp = now.timestamp() + (offset_secs as i64);
    let local_sec_of_day = (local_timestamp.rem_euclid(86400)) as u32;
    let local_minute_of_day = local_sec_of_day / 60;

    let start_minute = start_h * 60 + start_m;
    let end_minute = end_h * 60 + end_m;

    let in_quiet = match start_minute.cmp(&end_minute) {
        std::cmp::Ordering::Less => local_minute_of_day >= start_minute && local_minute_of_day < end_minute,
        std::cmp::Ordering::Greater => {
            local_minute_of_day >= start_minute || local_minute_of_day < end_minute
        }
        std::cmp::Ordering::Equal => false,
    };

    if !in_quiet {
        return now;
    }

    let minutes_until_end = if local_minute_of_day < end_minute {
        end_minute - local_minute_of_day
    } else {
        (1440 - local_minute_of_day) + end_minute
    };

    now + chrono::Duration::minutes(minutes_until_end as i64)
}

/// Sets or updates a workspace's monthly spend cap in cents (M27 task 12).
pub async fn set_workspace_spend_cap(
    pool: &PgPool,
    workspace_id: Uuid,
    monthly_cap_cents: i64,
) -> Result<(), Error> {
    sqlx::query(
        "INSERT INTO workspace_spend_caps (workspace_id, monthly_cap_cents, current_spend_cents, updated_at) \
         VALUES ($1, $2, 0, now()) \
         ON CONFLICT (workspace_id) DO UPDATE \
           SET monthly_cap_cents = EXCLUDED.monthly_cap_cents, updated_at = now()",
    )
    .bind(workspace_id)
    .bind(monthly_cap_cents)
    .execute(pool)
    .await?;
    Ok(())
}

/// Records spend for a workspace in cents and returns (current_spend_cents, monthly_cap_cents, is_exceeded).
pub async fn record_workspace_spend(
    pool: &PgPool,
    workspace_id: Uuid,
    additional_cents: i64,
) -> Result<(i64, i64, bool), Error> {
    let row: (i64, i64) = sqlx::query_as(
        "INSERT INTO workspace_spend_caps (workspace_id, monthly_cap_cents, current_spend_cents, updated_at) \
         VALUES ($1, 0, $2, now()) \
         ON CONFLICT (workspace_id) DO UPDATE \
           SET current_spend_cents = workspace_spend_caps.current_spend_cents + $2, updated_at = now() \
         RETURNING current_spend_cents, monthly_cap_cents",
    )
    .bind(workspace_id)
    .bind(additional_cents)
    .fetch_one(pool)
    .await?;

    let exceeded = row.1 > 0 && row.0 >= row.1;
    Ok((row.0, row.1, exceeded))
}

/// Checks whether a workspace has exceeded its monthly spend cap (M27 task 12).
pub async fn is_workspace_spend_cap_exceeded(pool: &PgPool, workspace_id: Uuid) -> Result<bool, Error> {
    let row: Option<(i64, i64)> = sqlx::query_as(
        "SELECT current_spend_cents, monthly_cap_cents FROM workspace_spend_caps WHERE workspace_id = $1",
    )
    .bind(workspace_id)
    .fetch_optional(pool)
    .await?;

    if let Some((current, cap)) = row {
        if cap > 0 && current >= cap {
            return Ok(true);
        }
    }
    Ok(false)
}

/// A failed delivery with its event details for the admin console (M27 task 13).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct FailedDeliveryItem {
    pub id: Uuid,
    pub event_id: Uuid,
    pub user_id: Uuid,
    pub user_email: String,
    pub channel: String,
    pub status: String,
    pub attempts: i32,
    pub kind: String,
    pub title: String,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub sent_at: Option<DateTime<Utc>>,
}

/// Lists all failed alert deliveries across the platform for the admin console (M27 task 13).
pub async fn get_failed_deliveries(
    pool: &PgPool,
    limit: i64,
    offset: i64,
) -> Result<(Vec<FailedDeliveryItem>, i64), Error> {
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);

    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM alert_deliveries WHERE status = 'failed'")
        .fetch_one(pool)
        .await?;

    let items: Vec<FailedDeliveryItem> = sqlx::query_as(
        "SELECT d.id, d.event_id, d.user_id, u.email AS user_email, d.channel, d.status, d.attempts, \
                e.kind, e.title, d.last_error, d.created_at, d.sent_at \
           FROM alert_deliveries d \
           JOIN alert_events e ON e.id = d.event_id \
           JOIN users u ON u.id = d.user_id \
          WHERE d.status = 'failed' \
          ORDER BY d.created_at DESC \
          LIMIT $1 OFFSET $2",
    )
    .bind(limit)
    .bind(offset)
    .fetch_all(pool)
    .await?;

    Ok((items, total))
}

/// An in-app notification presented in the notification drawer / navbar bell.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct InboxNotification {
    pub delivery_id: Uuid,
    pub event_id: Uuid,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub payload: JsonValue,
    pub read_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

/// Retrieves the user's in-app notifications.
pub async fn get_inbox_notifications(
    pool: &PgPool,
    user_id: Uuid,
    unread_only: bool,
    kind: Option<&str>,
    limit: i64,
    offset: i64,
) -> Result<(Vec<InboxNotification>, i64), Error> {
    let limit = limit.clamp(1, 100);
    let offset = offset.max(0);

    let total: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM alert_deliveries d \
         JOIN alert_events e ON d.event_id = e.id \
         WHERE d.user_id = $1 \
           AND d.channel = 'in_app' \
           AND ($2 = false OR d.read_at IS NULL) \
           AND ($3::text IS NULL OR e.kind = $3)",
    )
    .bind(user_id)
    .bind(unread_only)
    .bind(kind)
    .fetch_one(pool)
    .await?;

    let items: Vec<InboxNotification> = sqlx::query_as(
        "SELECT d.id AS delivery_id, d.event_id, e.kind, e.title, e.body, e.payload, d.read_at, d.created_at \
         FROM alert_deliveries d \
         JOIN alert_events e ON d.event_id = e.id \
         WHERE d.user_id = $1 \
           AND d.channel = 'in_app' \
           AND ($2 = false OR d.read_at IS NULL) \
           AND ($3::text IS NULL OR e.kind = $3) \
         ORDER BY d.created_at DESC \
         LIMIT $4 OFFSET $5",
    )
    .bind(user_id)
    .bind(unread_only)
    .bind(kind)
    .bind(limit)
    .bind(offset)
    .fetch_all(pool)
    .await?;

    Ok((items, total))
}

/// Marks a single in-app notification as read.
pub async fn mark_notification_read(pool: &PgPool, user_id: Uuid, delivery_id: Uuid) -> Result<bool, Error> {
    let affected = sqlx::query(
        "UPDATE alert_deliveries SET read_at = now() \
         WHERE id = $1 AND user_id = $2 AND channel = 'in_app' AND read_at IS NULL",
    )
    .bind(delivery_id)
    .bind(user_id)
    .execute(pool)
    .await?
    .rows_affected();
    Ok(affected > 0)
}

/// Marks all unread in-app notifications as read for a user.
pub async fn mark_all_notifications_read(pool: &PgPool, user_id: Uuid) -> Result<u64, Error> {
    let affected = sqlx::query(
        "UPDATE alert_deliveries SET read_at = now() \
         WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL",
    )
    .bind(user_id)
    .execute(pool)
    .await?
    .rows_affected();
    Ok(affected)
}

/// Returns the number of unread in-app notifications for the user.
pub async fn count_unread_notifications(pool: &PgPool, user_id: Uuid) -> Result<i64, Error> {
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM alert_deliveries \
         WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL",
    )
    .bind(user_id)
    .fetch_one(pool)
    .await?;
    Ok(count)
}

/// A Telegram pairing token and connection state.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct TelegramPairing {
    pub id: Uuid,
    pub user_id: Uuid,
    pub pairing_token: String,
    pub telegram_chat_id: Option<String>,
    pub telegram_username: Option<String>,
    pub confirmed_at: Option<DateTime<Utc>>,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

/// Generates a unique 16-hex pairing token for the user, valid for the requested minutes.
pub async fn create_telegram_pairing_token(
    pool: &PgPool,
    user_id: Uuid,
    expires_in_minutes: i64,
) -> Result<String, Error> {
    let raw = crate::new_id().to_string().replace('-', "");
    let token = raw[..16].to_string();
    let expires_at = Utc::now() + chrono::Duration::minutes(expires_in_minutes.max(5));

    sqlx::query(
        "INSERT INTO user_telegram_pairings (user_id, pairing_token, expires_at) \
         VALUES ($1, $2, $3)",
    )
    .bind(user_id)
    .bind(&token)
    .bind(expires_at)
    .execute(pool)
    .await?;

    Ok(token)
}

/// Confirms pairing when the user starts the Telegram bot with `/start <token>`.
pub async fn confirm_telegram_pairing(
    pool: &PgPool,
    pairing_token: &str,
    chat_id: &str,
    username: Option<&str>,
) -> Result<Option<Uuid>, Error> {
    let mut tx = pool.begin().await?;

    let row: Option<(Uuid, Uuid)> = sqlx::query_as(
        "UPDATE user_telegram_pairings \
         SET telegram_chat_id = $1, telegram_username = $2, confirmed_at = now() \
         WHERE pairing_token = $3 AND expires_at > now() AND confirmed_at IS NULL \
         RETURNING id, user_id",
    )
    .bind(chat_id)
    .bind(username)
    .bind(pairing_token)
    .fetch_optional(&mut *tx)
    .await?;

    let Some((_, user_id)) = row else {
        return Ok(None);
    };

    sqlx::query(
        "INSERT INTO user_alert_preferences (user_id, telegram_enabled, telegram_chat_id) \
         VALUES ($1, true, $2) \
         ON CONFLICT (user_id) DO UPDATE \
         SET telegram_enabled = true, telegram_chat_id = $2, updated_at = now()",
    )
    .bind(user_id)
    .bind(chat_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(Some(user_id))
}

/// Fetches the latest confirmed Telegram pairing for a user.
pub async fn get_telegram_pairing(pool: &PgPool, user_id: Uuid) -> Result<Option<TelegramPairing>, Error> {
    sqlx::query_as(
        "SELECT id, user_id, pairing_token, telegram_chat_id, telegram_username, \
                confirmed_at, expires_at, created_at \
         FROM user_telegram_pairings \
         WHERE user_id = $1 AND confirmed_at IS NOT NULL \
         ORDER BY confirmed_at DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/// Disconnects Telegram for a user.
pub async fn disconnect_telegram(pool: &PgPool, user_id: Uuid) -> Result<bool, Error> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "UPDATE user_alert_preferences \
         SET telegram_enabled = false, telegram_chat_id = NULL, updated_at = now() \
         WHERE user_id = $1",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "DELETE FROM alert_deliveries \
         WHERE user_id = $1 AND channel = 'telegram' AND status = 'queued'",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(true)
}

/// A stored Web Push subscription.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct WebPushSubscription {
    pub id: Uuid,
    pub user_id: Uuid,
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
    pub user_agent: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// Stores or updates a user's browser Web Push subscription.
pub async fn save_webpush_subscription(
    pool: &PgPool,
    user_id: Uuid,
    endpoint: &str,
    p256dh: &str,
    auth: &str,
    user_agent: Option<&str>,
) -> Result<WebPushSubscription, Error> {
    let mut tx = pool.begin().await?;

    let sub: WebPushSubscription = sqlx::query_as(
        "INSERT INTO user_webpush_subscriptions (user_id, endpoint, p256dh, auth, user_agent) \
         VALUES ($1, $2, $3, $4, $5) \
         ON CONFLICT (endpoint) DO UPDATE \
         SET user_id = $1, p256dh = $3, auth = $4, user_agent = $5, created_at = now() \
         RETURNING id, user_id, endpoint, p256dh, auth, user_agent, created_at",
    )
    .bind(user_id)
    .bind(endpoint)
    .bind(p256dh)
    .bind(auth)
    .bind(user_agent)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO user_alert_preferences (user_id, web_push_enabled) \
         VALUES ($1, true) \
         ON CONFLICT (user_id) DO UPDATE SET web_push_enabled = true, updated_at = now()",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(sub)
}

/// Fetches all active Web Push subscriptions for a user.
pub async fn get_webpush_subscriptions(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Vec<WebPushSubscription>, Error> {
    sqlx::query_as(
        "SELECT id, user_id, endpoint, p256dh, auth, user_agent, created_at \
         FROM user_webpush_subscriptions \
         WHERE user_id = $1 \
         ORDER BY created_at DESC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
}

/// Removes a specific Web Push subscription endpoint.
pub async fn delete_webpush_subscription(
    pool: &PgPool,
    user_id: Uuid,
    endpoint: &str,
) -> Result<bool, Error> {
    let affected = sqlx::query("DELETE FROM user_webpush_subscriptions WHERE user_id = $1 AND endpoint = $2")
        .bind(user_id)
        .bind(endpoint)
        .execute(pool)
        .await?
        .rows_affected();
    Ok(affected > 0)
}

/// A saved market, screen, or formula alert rule (M41).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow, PartialEq)]
pub struct AlertRule {
    pub id: Uuid,
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub name: String,
    pub condition_type: String,
    pub symbol: Option<String>,
    pub formula: Option<String>,
    pub screen_id: Option<Uuid>,
    pub target_price: Option<f64>,
    pub baseline_price: Option<f64>,
    pub pct_threshold: Option<f64>,
    pub frequency: String,
    pub min_interval_seconds: i64,
    pub active: bool,
    pub last_triggered_at: Option<DateTime<Utc>>,
    pub trigger_count: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Request to create a new alert rule.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewAlertRule {
    pub user_id: Uuid,
    pub workspace_id: Option<Uuid>,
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
}

/// Inserts a new alert rule.
pub async fn create_alert_rule(pool: &PgPool, rule: &NewAlertRule) -> Result<AlertRule, Error> {
    let id = crate::new_id();
    let frequency = rule.frequency.as_deref().unwrap_or("repeating");
    let min_interval = rule.min_interval_seconds.unwrap_or(86400);

    let row = sqlx::query_as::<_, AlertRule>(
        r"
        INSERT INTO alert_rules (
            id, user_id, workspace_id, name, condition_type, symbol, formula,
            screen_id, target_price, baseline_price, pct_threshold, frequency,
            min_interval_seconds, active
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true)
        RETURNING
            id, user_id, workspace_id, name, condition_type, symbol, formula,
            screen_id, target_price::float8 AS target_price, baseline_price::float8 AS baseline_price, pct_threshold, frequency,
            min_interval_seconds, active, last_triggered_at, trigger_count,
            created_at, updated_at
        ",
    )
    .bind(id)
    .bind(rule.user_id)
    .bind(rule.workspace_id)
    .bind(&rule.name)
    .bind(&rule.condition_type)
    .bind(rule.symbol.as_deref())
    .bind(rule.formula.as_deref())
    .bind(rule.screen_id)
    .bind(rule.target_price)
    .bind(rule.baseline_price)
    .bind(rule.pct_threshold)
    .bind(frequency)
    .bind(min_interval)
    .fetch_one(pool)
    .await?;

    Ok(row)
}

/// Fetches a single alert rule by ID for a user.
pub async fn get_alert_rule(pool: &PgPool, id: Uuid, user_id: Uuid) -> Result<Option<AlertRule>, Error> {
    let row = sqlx::query_as::<_, AlertRule>(
        r"
        SELECT id, user_id, workspace_id, name, condition_type, symbol, formula,
               screen_id, target_price::float8 AS target_price, baseline_price::float8 AS baseline_price, pct_threshold, frequency,
               min_interval_seconds, active, last_triggered_at, trigger_count,
               created_at, updated_at
        FROM alert_rules
        WHERE id = $1 AND user_id = $2
        ",
    )
    .bind(id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;

    Ok(row)
}

/// Lists all alert rules for a user, optionally filtered by workspace and active status.
pub async fn list_alert_rules(
    pool: &PgPool,
    user_id: Uuid,
    workspace_id: Option<Uuid>,
    active_only: bool,
) -> Result<Vec<AlertRule>, Error> {
    let rows = sqlx::query_as::<_, AlertRule>(
        r"
        SELECT id, user_id, workspace_id, name, condition_type, symbol, formula,
               screen_id, target_price::float8 AS target_price, baseline_price::float8 AS baseline_price, pct_threshold, frequency,
               min_interval_seconds, active, last_triggered_at, trigger_count,
               created_at, updated_at
        FROM alert_rules
        WHERE user_id = $1
          AND ($2::uuid IS NULL OR workspace_id = $2)
          AND (NOT $3 OR active = true)
        ORDER BY created_at DESC
        ",
    )
    .bind(user_id)
    .bind(workspace_id)
    .bind(active_only)
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

/// Updates an alert rule's active state or name.
pub async fn update_alert_rule(
    pool: &PgPool,
    id: Uuid,
    user_id: Uuid,
    active: Option<bool>,
    name: Option<&str>,
) -> Result<Option<AlertRule>, Error> {
    let row = sqlx::query_as::<_, AlertRule>(
        r"
        UPDATE alert_rules
        SET active = COALESCE($3, active),
            name = COALESCE($4, name),
            updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING
            id, user_id, workspace_id, name, condition_type, symbol, formula,
            screen_id, target_price::float8 AS target_price, baseline_price::float8 AS baseline_price, pct_threshold, frequency,
            min_interval_seconds, active, last_triggered_at, trigger_count,
            created_at, updated_at
        ",
    )
    .bind(id)
    .bind(user_id)
    .bind(active)
    .bind(name)
    .fetch_optional(pool)
    .await?;

    Ok(row)
}

/// Deletes an alert rule.
pub async fn delete_alert_rule(pool: &PgPool, id: Uuid, user_id: Uuid) -> Result<bool, Error> {
    let res = sqlx::query(
        r"
        DELETE FROM alert_rules
        WHERE id = $1 AND user_id = $2
        ",
    )
    .bind(id)
    .bind(user_id)
    .execute(pool)
    .await?;

    Ok(res.rows_affected() > 0)
}

/// Lists all active alert rules across the entire platform for scanner daemons.
pub async fn list_active_alert_rules(pool: &PgPool) -> Result<Vec<AlertRule>, Error> {
    let rows = sqlx::query_as::<_, AlertRule>(
        r"
        SELECT id, user_id, workspace_id, name, condition_type, symbol, formula,
               screen_id, target_price::float8 AS target_price, baseline_price::float8 AS baseline_price, pct_threshold, frequency,
               min_interval_seconds, active, last_triggered_at, trigger_count,
               created_at, updated_at
        FROM alert_rules
        WHERE active = true
        ORDER BY id
        ",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

/// Active rules for a single workspace. Used by the user-triggered scan so that one
/// workspace can never evaluate or fire another workspace's alert rules (D-003).
pub async fn list_active_alert_rules_for_workspace(
    pool: &PgPool,
    workspace_id: Uuid,
) -> Result<Vec<AlertRule>, Error> {
    let rows = sqlx::query_as::<_, AlertRule>(
        r"
        SELECT id, user_id, workspace_id, name, condition_type, symbol, formula,
               screen_id, target_price::float8 AS target_price, baseline_price::float8 AS baseline_price, pct_threshold, frequency,
               min_interval_seconds, active, last_triggered_at, trigger_count,
               created_at, updated_at
        FROM alert_rules
        WHERE active = true AND workspace_id = $1
        ORDER BY id
        ",
    )
    .bind(workspace_id)
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

/// Records that an alert rule was triggered, incrementing trigger_count and updating active state.
pub async fn record_rule_trigger(
    pool: &PgPool,
    id: Uuid,
    triggered_at: DateTime<Utc>,
    once_only: bool,
) -> Result<(), Error> {
    sqlx::query(
        r"
        UPDATE alert_rules
        SET last_triggered_at = $2,
            trigger_count = trigger_count + 1,
            active = CASE WHEN $3 THEN false ELSE active END,
            updated_at = now()
        WHERE id = $1
        ",
    )
    .bind(id)
    .bind(triggered_at)
    .bind(once_only)
    .execute(pool)
    .await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn clip_cuts_on_a_character_boundary() {
        assert_eq!(clip("abc", 5), "abc");
        assert_eq!(clip("abcdef", 3), "abc");
        assert_eq!(clip("₹₹₹₹", 2), "₹₹");
    }

    #[test]
    fn test_quiet_hours_at_3am_ist_is_held_until_8am() {
        let prefs = AlertPreferences {
            user_id: crate::new_id(),
            email_enabled: true,
            webhook_enabled: false,
            in_app_enabled: true,
            telegram_enabled: false,
            web_push_enabled: false,
            telegram_chat_id: None,
            unsubscribe_token: "test".to_string(),
            digest_enabled: true,
            quiet_hours_enabled: true,
            quiet_hours_start: "22:00".to_string(),
            quiet_hours_end: "08:00".to_string(),
            timezone: "IST".to_string(), // +05:30
            updated_at: Utc::now(),
        };

        // 3:00 am IST on 2026-11-17 is 2026-11-16 21:30:00 UTC
        let at_3am_ist = Utc.with_ymd_and_hms(2026, 11, 16, 21, 30, 0).unwrap();

        // Non-urgent alert (BacktestFinished) must be held until 8:00 am IST (02:30:00 UTC)
        let next_backtest = compute_next_attempt_at(AlertKind::BacktestFinished, &prefs, at_3am_ist);
        let expected_8am_ist = Utc.with_ymd_and_hms(2026, 11, 17, 2, 30, 0).unwrap();
        assert_eq!(next_backtest, expected_8am_ist);

        // Risk breach at 3:00 am IST must be sent at once (immediate)
        let next_risk = compute_next_attempt_at(AlertKind::RiskBreach, &prefs, at_3am_ist);
        assert_eq!(next_risk, at_3am_ist);
    }

    #[test]
    fn test_outside_quiet_hours_is_immediate() {
        let prefs = AlertPreferences {
            user_id: crate::new_id(),
            email_enabled: true,
            webhook_enabled: false,
            in_app_enabled: true,
            telegram_enabled: false,
            web_push_enabled: false,
            telegram_chat_id: None,
            unsubscribe_token: "test".to_string(),
            digest_enabled: true,
            quiet_hours_enabled: true,
            quiet_hours_start: "22:00".to_string(),
            quiet_hours_end: "08:00".to_string(),
            timezone: "IST".to_string(),
            updated_at: Utc::now(),
        };

        // 10:00 am IST is 04:30:00 UTC (outside quiet hours)
        let at_10am_ist = Utc.with_ymd_and_hms(2026, 11, 17, 4, 30, 0).unwrap();
        let next_attempt = compute_next_attempt_at(AlertKind::BacktestFinished, &prefs, at_10am_ist);
        assert_eq!(next_attempt, at_10am_ist);
    }
}
