//! M37: Watchlists and Stock Screener Database Queries.
//!
//! Stores versioned saved screens, immutable version definitions, and historical runs
//! with workspace scoping, version citations, and auditability.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

/// A stored screen row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct ScreenRow {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub user_id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// An immutable screen version definition.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct ScreenVersionRow {
    pub id: Uuid,
    pub screen_id: Uuid,
    pub version: i32,
    pub definition: JsonValue,
    pub created_by: Uuid,
    pub created_at: DateTime<Utc>,
}

/// A recorded screen execution run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, FromRow)]
pub struct ScreenRunRow {
    pub id: Uuid,
    pub screen_id: Uuid,
    pub screen_version: i32,
    pub workspace_id: Uuid,
    pub user_id: Uuid,
    pub dataset_version_id: String,
    pub fundamentals_version_id: String,
    pub as_of_ts_ns: i64,
    pub results: JsonValue,
    pub csv_export: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

/// Creates a new screen and saves version 1 atomically.
pub async fn create_screen(
    pool: &PgPool,
    workspace_id: Uuid,
    user_id: Uuid,
    name: &str,
    description: Option<&str>,
    definition: &JsonValue,
) -> Result<(ScreenRow, ScreenVersionRow), sqlx::Error> {
    let mut tx = pool.begin().await?;

    let screen: ScreenRow = sqlx::query_as(
        "INSERT INTO screens (workspace_id, user_id, name, description) \
         VALUES ($1, $2, $3, $4) \
         RETURNING id, workspace_id, user_id, name, description, created_at, updated_at",
    )
    .bind(workspace_id)
    .bind(user_id)
    .bind(name)
    .bind(description)
    .fetch_one(&mut *tx)
    .await?;

    let version: ScreenVersionRow = sqlx::query_as(
        "INSERT INTO screen_versions (screen_id, version, definition, created_by) \
         VALUES ($1, 1, $2, $3) \
         RETURNING id, screen_id, version, definition, created_by, created_at",
    )
    .bind(screen.id)
    .bind(definition)
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;

    tx.commit().await?;

    Ok((screen, version))
}

/// Saves a new immutable version for an existing screen (Task 1).
pub async fn create_version(
    pool: &PgPool,
    screen_id: Uuid,
    user_id: Uuid,
    definition: &JsonValue,
) -> Result<ScreenVersionRow, sqlx::Error> {
    let mut tx = pool.begin().await?;

    let next_version: i32 =
        sqlx::query_scalar("SELECT COALESCE(MAX(version), 0) + 1 FROM screen_versions WHERE screen_id = $1")
            .bind(screen_id)
            .fetch_one(&mut *tx)
            .await?;

    let ver: ScreenVersionRow = sqlx::query_as(
        "INSERT INTO screen_versions (screen_id, version, definition, created_by) \
         VALUES ($1, $2, $3, $4) \
         RETURNING id, screen_id, version, definition, created_by, created_at",
    )
    .bind(screen_id)
    .bind(next_version)
    .bind(definition)
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query("UPDATE screens SET updated_at = clock_timestamp() WHERE id = $1")
        .bind(screen_id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;

    Ok(ver)
}

/// Retrieves a screen by ID in a workspace.
pub async fn get_screen(
    pool: &PgPool,
    workspace_id: Uuid,
    screen_id: Uuid,
) -> Result<Option<ScreenRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, workspace_id, user_id, name, description, created_at, updated_at \
         FROM screens \
         WHERE id = $1 AND workspace_id = $2",
    )
    .bind(screen_id)
    .bind(workspace_id)
    .fetch_optional(pool)
    .await
}

/// Lists all screens in a workspace.
pub async fn list_screens(pool: &PgPool, workspace_id: Uuid) -> Result<Vec<ScreenRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, workspace_id, user_id, name, description, created_at, updated_at \
         FROM screens \
         WHERE workspace_id = $1 \
         ORDER BY updated_at DESC",
    )
    .bind(workspace_id)
    .fetch_all(pool)
    .await
}

/// Retrieves a specific immutable version of a screen.
pub async fn get_version(
    pool: &PgPool,
    screen_id: Uuid,
    version: i32,
) -> Result<Option<ScreenVersionRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, screen_id, version, definition, created_by, created_at \
         FROM screen_versions \
         WHERE screen_id = $1 AND version = $2",
    )
    .bind(screen_id)
    .bind(version)
    .fetch_optional(pool)
    .await
}

/// Retrieves the latest version of a screen.
pub async fn get_latest_version(
    pool: &PgPool,
    screen_id: Uuid,
) -> Result<Option<ScreenVersionRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, screen_id, version, definition, created_by, created_at \
         FROM screen_versions \
         WHERE screen_id = $1 \
         ORDER BY version DESC \
         LIMIT 1",
    )
    .bind(screen_id)
    .fetch_optional(pool)
    .await
}

/// Lists all versions of a screen.
pub async fn list_versions(pool: &PgPool, screen_id: Uuid) -> Result<Vec<ScreenVersionRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, screen_id, version, definition, created_by, created_at \
         FROM screen_versions \
         WHERE screen_id = $1 \
         ORDER BY version ASC",
    )
    .bind(screen_id)
    .fetch_all(pool)
    .await
}

/// Records a screen execution run (Task 3).
#[allow(clippy::too_many_arguments)]
pub async fn record_run(
    pool: &PgPool,
    screen_id: Uuid,
    screen_version: i32,
    workspace_id: Uuid,
    user_id: Uuid,
    dataset_version_id: &str,
    fundamentals_version_id: &str,
    as_of_ts_ns: i64,
    results: &JsonValue,
    csv_export: Option<&str>,
) -> Result<ScreenRunRow, sqlx::Error> {
    sqlx::query_as(
        "INSERT INTO screen_runs ( \
             screen_id, screen_version, workspace_id, user_id, \
             dataset_version_id, fundamentals_version_id, as_of_ts_ns, \
             results, csv_export, status \
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'completed') \
         RETURNING id, screen_id, screen_version, workspace_id, user_id, \
                   dataset_version_id, fundamentals_version_id, as_of_ts_ns, \
                   results, csv_export, status, created_at",
    )
    .bind(screen_id)
    .bind(screen_version)
    .bind(workspace_id)
    .bind(user_id)
    .bind(dataset_version_id)
    .bind(fundamentals_version_id)
    .bind(as_of_ts_ns)
    .bind(results)
    .bind(csv_export)
    .fetch_one(pool)
    .await
}

/// Lists runs for a screen.
pub async fn list_runs(pool: &PgPool, screen_id: Uuid) -> Result<Vec<ScreenRunRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, screen_id, screen_version, workspace_id, user_id, \
                dataset_version_id, fundamentals_version_id, as_of_ts_ns, \
                results, csv_export, status, created_at \
         FROM screen_runs \
         WHERE screen_id = $1 \
         ORDER BY created_at DESC",
    )
    .bind(screen_id)
    .fetch_all(pool)
    .await
}

/// Fetches a specific run by ID.
pub async fn get_run(
    pool: &PgPool,
    screen_id: Uuid,
    run_id: Uuid,
) -> Result<Option<ScreenRunRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, screen_id, screen_version, workspace_id, user_id, \
                dataset_version_id, fundamentals_version_id, as_of_ts_ns, \
                results, csv_export, status, created_at \
         FROM screen_runs \
         WHERE screen_id = $1 AND id = $2",
    )
    .bind(screen_id)
    .bind(run_id)
    .fetch_optional(pool)
    .await
}
