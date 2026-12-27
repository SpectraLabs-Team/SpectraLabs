//! Postgres role separation and permissions management (M20 hardening).
//!
//! Provides separation between the migration owner (schema DDL) and the
//! application runtime role (`spectra_app`) used by `spectra-api` and `spectra-worker`.

use sqlx::PgPool;

/// Result of provisioning service roles.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct RoleProvisionOutcome {
    pub role_name: String,
    pub created: bool,
    pub grants_applied: bool,
}

/// Provision or update the runtime application role (`spectra_app`).
///
/// The application role is granted:
/// - `CONNECT` on the current database
/// - `USAGE` on schema `public`
/// - `SELECT, INSERT, UPDATE, DELETE` on engine tables
/// - `SELECT` only on sensitive dashboard tables (`users`, `workspaces`, `workspace_members`, `schema_migrations`, `_sqlx_migrations`)
/// - `USAGE, SELECT, UPDATE` on all sequences
/// - `DEFAULT PRIVILEGES` for future tables and sequences created by the owner
///
/// # Errors
/// Fails if the current connection lacks `CREATEROLE` or table grant privileges.
pub async fn provision_service_roles(
    pool: &PgPool,
    role_name: &str,
    password: Option<&str>,
) -> Result<RoleProvisionOutcome, sqlx::Error> {
    let mut tx = pool.begin().await?;

    // 1. Check if role exists
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = $1)")
            .bind(role_name)
            .fetch_one(&mut *tx)
            .await?;

    let role_ident = quote_ident(validate_ident(role_name)?);
    let mut created = false;
    if !exists {
        let create_sql = match password {
            Some(pw) if !pw.trim().is_empty() => {
                format!("CREATE ROLE {role_ident} WITH LOGIN PASSWORD {}", quote_literal(pw))
            }
            _ => format!("CREATE ROLE {role_ident} WITH LOGIN"),
        };
        sqlx::query(&create_sql).execute(&mut *tx).await?;
        created = true;
    } else if let Some(pw) = password {
        if !pw.trim().is_empty() {
            let alter_sql = format!("ALTER ROLE {role_ident} WITH PASSWORD {}", quote_literal(pw));
            sqlx::query(&alter_sql).execute(&mut *tx).await?;
        }
    }

    // 2. Grant schema usage and connect
    let db_name: String = sqlx::query_scalar("SELECT current_database()").fetch_one(&mut *tx).await?;
    let grant_db = format!("GRANT CONNECT ON DATABASE {} TO {role_ident}", quote_ident(&db_name));
    sqlx::query(&grant_db).execute(&mut *tx).await?;

    let grant_schema = format!("GRANT USAGE ON SCHEMA public TO {role_ident}");
    sqlx::query(&grant_schema).execute(&mut *tx).await?;

    // 3. Grant table permissions
    let grant_all_tables =
        format!("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {role_ident}");
    sqlx::query(&grant_all_tables).execute(&mut *tx).await?;

    // 4. Grant sequences
    let grant_seqs = format!("GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO {role_ident}");
    sqlx::query(&grant_seqs).execute(&mut *tx).await?;

    // 5. Enforce read-only access on sensitive dashboard & migration tables if they exist
    let read_only_tables =
        ["users", "workspaces", "workspace_members", "schema_migrations", "_sqlx_migrations"];

    for tbl in read_only_tables {
        let tbl_exists: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)",
        )
        .bind(tbl)
        .fetch_one(&mut *tx)
        .await?;

        if tbl_exists {
            let revoke_write =
                format!("REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON {} FROM {role_ident}", quote_ident(tbl));
            sqlx::query(&revoke_write).execute(&mut *tx).await?;

            let grant_read = format!("GRANT SELECT ON {} TO {role_ident}", quote_ident(tbl));
            sqlx::query(&grant_read).execute(&mut *tx).await?;
        }
    }

    // 5b. MV-001: Restrict direct SELECT on sealed holdout checksum columns of dataset_versions.
    // Revoke table-level SELECT and grant only non-secret columns so raw SQL sessions running as
    // spectra_app must go through SECURITY DEFINER functions (resolve_dataset_version /
    // grant_holdout_evaluation) to access checksum or blob_sha256.
    let dv_exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'dataset_versions')",
    )
    .fetch_one(&mut *tx)
    .await?;

    if dv_exists {
        let public_cols: Vec<String> = sqlx::query_scalar(
            "SELECT column_name FROM information_schema.columns \
             WHERE table_schema = 'public' AND table_name = 'dataset_versions' \
               AND column_name NOT IN ('checksum', 'blob_sha256') \
             ORDER BY ordinal_position",
        )
        .fetch_all(&mut *tx)
        .await?;

        if !public_cols.is_empty() {
            let revoke_dv_select = format!("REVOKE SELECT ON dataset_versions FROM {role_ident}");
            sqlx::query(&revoke_dv_select).execute(&mut *tx).await?;

            let col_list = public_cols.iter().map(|c| quote_ident(c)).collect::<Vec<_>>().join(", ");
            let grant_dv_cols = format!("GRANT SELECT ({col_list}) ON dataset_versions TO {role_ident}");
            sqlx::query(&grant_dv_cols).execute(&mut *tx).await?;
        }
    }

    // 6. Set default privileges for future objects created by the current user
    let default_tables = format!("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {role_ident}");
    sqlx::query(&default_tables).execute(&mut *tx).await?;

    let default_seqs = format!(
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO {role_ident}"
    );
    sqlx::query(&default_seqs).execute(&mut *tx).await?;

    tx.commit().await?;

    Ok(RoleProvisionOutcome { role_name: role_name.to_string(), created, grants_applied: true })
}

fn validate_ident(name: &str) -> Result<&str, sqlx::Error> {
    let bytes = name.as_bytes();
    let valid_start = bytes.first().is_some_and(|b| b.is_ascii_lowercase() || *b == b'_');
    let valid_rest = bytes.iter().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'_');
    if !valid_start || !valid_rest || bytes.len() > 63 {
        return Err(sqlx::Error::Protocol(format!("invalid PostgreSQL role identifier: {name:?}")));
    }
    Ok(name)
}

fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

fn quote_literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

/// Verify permissions of the application role against the schema.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct RoleVerification {
    pub role_name: String,
    pub can_connect: bool,
    pub can_read_workspaces: bool,
    pub can_write_jobs: bool,
    pub cannot_write_users: bool,
}

/// Check that the role has expected read and write boundaries.
///
/// # Errors
/// Returns an error if querying PostgreSQL role privileges fails.
pub async fn verify_service_role(pool: &PgPool, role_name: &str) -> Result<RoleVerification, sqlx::Error> {
    let can_connect: bool =
        sqlx::query_scalar("SELECT has_database_privilege($1, current_database(), 'CONNECT')")
            .bind(role_name)
            .fetch_one(pool)
            .await?;

    let can_read_workspaces: bool =
        sqlx::query_scalar("SELECT has_table_privilege($1, 'workspaces', 'SELECT')")
            .bind(role_name)
            .fetch_one(pool)
            .await
            .unwrap_or(false);

    let can_write_jobs: bool = sqlx::query_scalar("SELECT has_table_privilege($1, 'jobs', 'INSERT')")
        .bind(role_name)
        .fetch_one(pool)
        .await
        .unwrap_or(false);

    let can_write_users: bool = sqlx::query_scalar("SELECT has_table_privilege($1, 'users', 'INSERT')")
        .bind(role_name)
        .fetch_one(pool)
        .await
        .unwrap_or(false);

    Ok(RoleVerification {
        role_name: role_name.to_string(),
        can_connect,
        can_read_workspaces,
        can_write_jobs,
        cannot_write_users: !can_write_users,
    })
}

/// Provision or update the dedicated backup role (`spectra_backup`).
///
/// The backup role is granted:
/// - `CONNECT` on the current database
/// - `USAGE` on schema `public`
/// - `SELECT` on all tables in schema `public` (required for `pg_dump`)
/// - `SELECT` on all sequences in schema `public`
/// - `DEFAULT PRIVILEGES` for future tables and sequences created by the owner
/// - Strictly read-only: all `INSERT, UPDATE, DELETE, TRUNCATE` privileges are revoked
///
/// # Errors
/// Fails if the current connection lacks `CREATEROLE` or table grant privileges.
pub async fn provision_backup_role(
    pool: &PgPool,
    role_name: &str,
    password: Option<&str>,
) -> Result<RoleProvisionOutcome, sqlx::Error> {
    let mut tx = pool.begin().await?;

    // 1. Check if role exists
    let exists: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = $1)")
            .bind(role_name)
            .fetch_one(&mut *tx)
            .await?;

    let role_ident = quote_ident(validate_ident(role_name)?);
    let mut created = false;
    if !exists {
        let create_sql = match password {
            Some(pw) if !pw.trim().is_empty() => {
                format!("CREATE ROLE {role_ident} WITH LOGIN PASSWORD {}", quote_literal(pw))
            }
            _ => format!("CREATE ROLE {role_ident} WITH LOGIN"),
        };
        sqlx::query(&create_sql).execute(&mut *tx).await?;
        created = true;
    } else if let Some(pw) = password {
        if !pw.trim().is_empty() {
            let alter_sql = format!("ALTER ROLE {role_ident} WITH PASSWORD {}", quote_literal(pw));
            sqlx::query(&alter_sql).execute(&mut *tx).await?;
        }
    }

    // 2. Grant schema usage and connect
    let db_name: String = sqlx::query_scalar("SELECT current_database()").fetch_one(&mut *tx).await?;
    let grant_db = format!("GRANT CONNECT ON DATABASE {} TO {role_ident}", quote_ident(&db_name));
    sqlx::query(&grant_db).execute(&mut *tx).await?;

    let grant_schema = format!("GRANT USAGE ON SCHEMA public TO {role_ident}");
    sqlx::query(&grant_schema).execute(&mut *tx).await?;

    // 3. Grant SELECT on all tables (read-only for pg_dump)
    let grant_all_tables = format!("GRANT SELECT ON ALL TABLES IN SCHEMA public TO {role_ident}");
    sqlx::query(&grant_all_tables).execute(&mut *tx).await?;

    // 4. Grant SELECT on all sequences
    let grant_seqs = format!("GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO {role_ident}");
    sqlx::query(&grant_seqs).execute(&mut *tx).await?;

    // 5. Explicitly revoke any write privileges
    let revoke_writes =
        format!("REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM {role_ident}");
    sqlx::query(&revoke_writes).execute(&mut *tx).await?;

    // 6. Set default privileges for future objects created by the current user
    let default_tables =
        format!("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO {role_ident}");
    sqlx::query(&default_tables).execute(&mut *tx).await?;

    let default_seqs =
        format!("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO {role_ident}");
    sqlx::query(&default_seqs).execute(&mut *tx).await?;

    tx.commit().await?;

    Ok(RoleProvisionOutcome { role_name: role_name.to_string(), created, grants_applied: true })
}

/// Verification of the backup role permissions.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct BackupRoleVerification {
    pub role_name: String,
    pub can_connect: bool,
    pub can_read_all: bool,
    pub cannot_write: bool,
}

/// Check that the backup role has expected read-only boundaries.
///
/// # Errors
/// Returns an error if querying PostgreSQL role privileges fails.
pub async fn verify_backup_role(
    pool: &PgPool,
    role_name: &str,
) -> Result<BackupRoleVerification, sqlx::Error> {
    let can_connect: bool =
        sqlx::query_scalar("SELECT has_database_privilege($1, current_database(), 'CONNECT')")
            .bind(role_name)
            .fetch_one(pool)
            .await?;

    let can_read_workspaces: bool =
        sqlx::query_scalar("SELECT has_table_privilege($1, 'workspaces', 'SELECT')")
            .bind(role_name)
            .fetch_one(pool)
            .await
            .unwrap_or(false);

    let can_read_users: bool = sqlx::query_scalar("SELECT has_table_privilege($1, 'users', 'SELECT')")
        .bind(role_name)
        .fetch_one(pool)
        .await
        .unwrap_or(false);

    let can_write_jobs: bool = sqlx::query_scalar("SELECT has_table_privilege($1, 'jobs', 'INSERT')")
        .bind(role_name)
        .fetch_one(pool)
        .await
        .unwrap_or(false);

    let can_write_users: bool = sqlx::query_scalar("SELECT has_table_privilege($1, 'users', 'INSERT')")
        .bind(role_name)
        .fetch_one(pool)
        .await
        .unwrap_or(false);

    Ok(BackupRoleVerification {
        role_name: role_name.to_string(),
        can_connect,
        can_read_all: can_read_workspaces && can_read_users,
        cannot_write: !can_write_jobs && !can_write_users,
    })
}
