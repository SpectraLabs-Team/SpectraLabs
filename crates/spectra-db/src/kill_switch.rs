//! The platform kill switch (M32 task 4) as stored: one row every process reads.

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::Error;

/// The stored kill switch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KillSwitchRow {
    /// Outbound webhooks are off.
    pub webhooks_disabled: bool,
    /// User code (DSL strategies, formulas) is refused.
    pub user_code_disabled: bool,
    /// Why, as the admin gave it.
    pub reason: Option<String>,
    /// The admin who last changed it.
    pub updated_by: Option<String>,
    /// When.
    pub updated_at: Option<DateTime<Utc>>,
}

/// The stored kill switch.
///
/// # Errors
/// Any database error.
pub async fn get(pool: &PgPool) -> Result<KillSwitchRow, Error> {
    let (webhooks_disabled, user_code_disabled, reason, updated_by, updated_at) = sqlx::query_as(
        "SELECT webhooks_disabled, user_code_disabled, reason, updated_by, updated_at FROM platform_kill_switch",
    )
    .fetch_one(pool)
    .await?;
    Ok(KillSwitchRow { webhooks_disabled, user_code_disabled, reason, updated_by, updated_at })
}

/// Stores `row` (its `updated_at` is set to now).
///
/// # Errors
/// Any database error.
pub async fn set(pool: &PgPool, row: &KillSwitchRow) -> Result<(), Error> {
    sqlx::query(
        "UPDATE platform_kill_switch SET webhooks_disabled = $1, user_code_disabled = $2, reason = $3, \
         updated_by = $4, updated_at = now()",
    )
    .bind(row.webhooks_disabled)
    .bind(row.user_code_disabled)
    .bind(&row.reason)
    .bind(&row.updated_by)
    .execute(pool)
    .await?;
    Ok(())
}
