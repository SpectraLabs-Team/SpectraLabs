//! Durable PostgreSQL store for Maker-Checker enterprise approvals.

#![allow(clippy::missing_errors_doc)]

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::Error;

/// Row in `enterprise_approvals`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, FromRow)]
pub struct EnterpriseApprovalRow {
    pub id: String,
    pub workspace_id: Uuid,
    pub category: String,
    pub title: String,
    pub resource_id: String,
    pub summary: String,
    pub maker_email: String,
    pub maker_role: String,
    pub status: String,
    pub checker_email: Option<String>,
    pub checker_role: Option<String>,
    pub decision_note: Option<String>,
    pub attestation_sha256: String,
    pub created_at: DateTime<Utc>,
    pub decided_at: Option<DateTime<Utc>>,
    pub executed_at: Option<DateTime<Utc>>,
}

/// List all approval requests for a workspace, newest first.
pub async fn list_for_workspace(
    pool: &PgPool,
    workspace_id: Uuid,
) -> Result<Vec<EnterpriseApprovalRow>, Error> {
    let rows = sqlx::query_as::<_, EnterpriseApprovalRow>(
        "SELECT id, workspace_id, category, title, resource_id, summary, \
                maker_email, maker_role, status, checker_email, checker_role, \
                decision_note, attestation_sha256, created_at, decided_at, executed_at \
         FROM enterprise_approvals \
         WHERE workspace_id = $1 \
         ORDER BY created_at DESC",
    )
    .bind(workspace_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

/// Insert a new approval request row.
pub async fn insert(pool: &PgPool, row: &EnterpriseApprovalRow) -> Result<(), Error> {
    sqlx::query(
        "INSERT INTO enterprise_approvals \
         (id, workspace_id, category, title, resource_id, summary, \
          maker_email, maker_role, status, attestation_sha256, created_at) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    )
    .bind(&row.id)
    .bind(row.workspace_id)
    .bind(&row.category)
    .bind(&row.title)
    .bind(&row.resource_id)
    .bind(&row.summary)
    .bind(&row.maker_email)
    .bind(&row.maker_role)
    .bind(&row.status)
    .bind(&row.attestation_sha256)
    .bind(row.created_at)
    .execute(pool)
    .await?;
    Ok(())
}

/// Fetch a single approval request by id scoped to a workspace.
pub async fn get_by_id(
    pool: &PgPool,
    workspace_id: Uuid,
    id: &str,
) -> Result<Option<EnterpriseApprovalRow>, Error> {
    let row = sqlx::query_as::<_, EnterpriseApprovalRow>(
        "SELECT id, workspace_id, category, title, resource_id, summary, \
                maker_email, maker_role, status, checker_email, checker_role, \
                decision_note, attestation_sha256, created_at, decided_at, executed_at \
         FROM enterprise_approvals \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(workspace_id)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    Ok(row)
}

/// Transition a Draft approval request to PendingApproval.
pub async fn update_status_and_hash(
    pool: &PgPool,
    workspace_id: Uuid,
    id: &str,
    status: &str,
    attestation_sha256: &str,
) -> Result<(), Error> {
    sqlx::query(
        "UPDATE enterprise_approvals \
         SET status = $3, attestation_sha256 = $4 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(workspace_id)
    .bind(id)
    .bind(status)
    .bind(attestation_sha256)
    .execute(pool)
    .await?;
    Ok(())
}

/// Record a Checker decision (approved / rejected).
#[allow(clippy::too_many_arguments)]
pub async fn record_decision(
    pool: &PgPool,
    workspace_id: Uuid,
    id: &str,
    status: &str,
    checker_email: &str,
    checker_role: &str,
    decision_note: Option<&str>,
    decided_at: DateTime<Utc>,
    attestation_sha256: &str,
) -> Result<(), Error> {
    sqlx::query(
        "UPDATE enterprise_approvals \
         SET status = $3, checker_email = $4, checker_role = $5, \
             decision_note = $6, decided_at = $7, attestation_sha256 = $8 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(workspace_id)
    .bind(id)
    .bind(status)
    .bind(checker_email)
    .bind(checker_role)
    .bind(decision_note)
    .bind(decided_at)
    .bind(attestation_sha256)
    .execute(pool)
    .await?;
    Ok(())
}

/// Mark an approved request as executed.
pub async fn mark_executed(
    pool: &PgPool,
    workspace_id: Uuid,
    id: &str,
    executed_at: DateTime<Utc>,
    attestation_sha256: &str,
) -> Result<(), Error> {
    sqlx::query(
        "UPDATE enterprise_approvals \
         SET status = 'executed', executed_at = $3, attestation_sha256 = $4 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(workspace_id)
    .bind(id)
    .bind(executed_at)
    .bind(attestation_sha256)
    .execute(pool)
    .await?;
    Ok(())
}
