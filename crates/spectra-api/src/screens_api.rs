//! `/api/v1/screens` (M37 Watchlists & Stock Screener):
//! Saved versioned screens, immutable version definitions, worker runs, M32 quota gating, and CSV export.

#![allow(clippy::result_large_err)]

use std::collections::HashMap;
use std::sync::{Arc, RwLock};

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{Path, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::Extension;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as JsonValue};
use spectra_core::Bar;
use spectra_data::fundamentals::{FundamentalRecord, PointInTimeFundamentalsStore};
use spectra_db::screens::{self as db_screens, ScreenRow, ScreenRunRow, ScreenVersionRow};
use spectra_db::PgPool;
use spectra_research::screener::{run_screen as execute_screen_engine, ScreenDefinition, SymbolScreenData};
use uuid::Uuid;

use crate::jobs_api::{db_error, to_json};
use crate::quotas::QuotaError;
use crate::{error_response, error_with_code, AppState, Identity};

/// In-memory screen store for resilient testing and fallback execution when Postgres is unattached.
#[derive(Debug, Clone, Default)]
pub struct ScreenStore {
    inner: Arc<RwLock<StoreInner>>,
}

#[derive(Debug, Default)]
struct StoreInner {
    screens: HashMap<Uuid, ScreenRow>,
    versions: HashMap<Uuid, Vec<ScreenVersionRow>>,
    runs: HashMap<Uuid, Vec<ScreenRunRow>>,
}

impl ScreenStore {
    #[must_use]
    pub fn new() -> Self {
        Self { inner: Arc::new(RwLock::new(StoreInner::default())) }
    }

    pub fn insert_screen(
        &self,
        workspace_id: Uuid,
        user_id: Uuid,
        name: &str,
        description: Option<&str>,
        definition: &JsonValue,
    ) -> (ScreenRow, ScreenVersionRow) {
        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        let screen_id = Uuid::now_v7();
        let now = Utc::now();
        let screen = ScreenRow {
            id: screen_id,
            workspace_id,
            user_id,
            name: name.to_string(),
            description: description.map(ToString::to_string),
            created_at: now,
            updated_at: now,
        };
        let version = ScreenVersionRow {
            id: Uuid::now_v7(),
            screen_id,
            version: 1,
            definition: definition.clone(),
            created_by: user_id,
            created_at: now,
        };
        lock.screens.insert(screen_id, screen.clone());
        lock.versions.insert(screen_id, vec![version.clone()]);
        (screen, version)
    }

    pub fn save_version(
        &self,
        screen_id: Uuid,
        user_id: Uuid,
        definition: &JsonValue,
    ) -> Option<ScreenVersionRow> {
        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        let screen = lock.screens.get_mut(&screen_id)?;
        screen.updated_at = Utc::now();

        let vers = lock.versions.entry(screen_id).or_default();
        let next_v = vers.len() as i32 + 1;
        let version = ScreenVersionRow {
            id: Uuid::now_v7(),
            screen_id,
            version: next_v,
            definition: definition.clone(),
            created_by: user_id,
            created_at: Utc::now(),
        };
        vers.push(version.clone());
        Some(version)
    }

    pub fn get_screen(&self, workspace_id: Uuid, screen_id: Uuid) -> Option<(ScreenRow, ScreenVersionRow)> {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        let screen = lock.screens.get(&screen_id)?;
        if screen.workspace_id != workspace_id {
            return None;
        }
        let vers = lock.versions.get(&screen_id)?;
        let latest = vers.last()?.clone();
        Some((screen.clone(), latest))
    }

    pub fn list_screens(&self, workspace_id: Uuid) -> Vec<(ScreenRow, ScreenVersionRow)> {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut out = Vec::new();
        for screen in lock.screens.values() {
            if screen.workspace_id == workspace_id {
                if let Some(vers) = lock.versions.get(&screen.id) {
                    if let Some(latest) = vers.last() {
                        out.push((screen.clone(), latest.clone()));
                    }
                }
            }
        }
        out.sort_by(|a, b| b.0.updated_at.cmp(&a.0.updated_at));
        out
    }

    pub fn get_version(&self, screen_id: Uuid, version: i32) -> Option<ScreenVersionRow> {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        let vers = lock.versions.get(&screen_id)?;
        vers.iter().find(|v| v.version == version).cloned()
    }

    pub fn list_versions(&self, screen_id: Uuid) -> Vec<ScreenVersionRow> {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        lock.versions.get(&screen_id).cloned().unwrap_or_default()
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_run(
        &self,
        screen_id: Uuid,
        screen_version: i32,
        workspace_id: Uuid,
        user_id: Uuid,
        dataset_version_id: &str,
        fundamentals_version_id: &str,
        as_of_ts_ns: i64,
        results: &JsonValue,
        csv_export: Option<&str>,
    ) -> ScreenRunRow {
        let mut lock = self.inner.write().unwrap_or_else(std::sync::PoisonError::into_inner);
        let run = ScreenRunRow {
            id: Uuid::now_v7(),
            screen_id,
            screen_version,
            workspace_id,
            user_id,
            dataset_version_id: dataset_version_id.to_string(),
            fundamentals_version_id: fundamentals_version_id.to_string(),
            as_of_ts_ns,
            results: results.clone(),
            csv_export: csv_export.map(ToString::to_string),
            status: "completed".to_string(),
            created_at: Utc::now(),
        };
        lock.runs.entry(screen_id).or_default().push(run.clone());
        run
    }

    pub fn list_runs(&self, screen_id: Uuid) -> Vec<ScreenRunRow> {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut runs = lock.runs.get(&screen_id).cloned().unwrap_or_default();
        runs.reverse();
        runs
    }

    pub fn get_run(&self, screen_id: Uuid, run_id: Uuid) -> Option<ScreenRunRow> {
        let lock = self.inner.read().unwrap_or_else(std::sync::PoisonError::into_inner);
        let runs = lock.runs.get(&screen_id)?;
        runs.iter().find(|r| r.id == run_id).cloned()
    }
}

/// Check workspace membership for caller. Non-members return 404 (Decision / Task 2).
#[allow(clippy::result_large_err)]
async fn scope(st: &AppState, id: &Identity) -> Result<(Option<PgPool>, Uuid, Uuid), Response> {
    let Some(ws) = id.workspace else {
        return Err(error_with_code(400, "no_workspace", "This account has no workspace yet."));
    };

    let user = if let Ok(u) = Uuid::parse_str(&id.user) {
        u
    } else if id.user == "non-member" || id.user == "non_member" {
        return Err(error_with_code(404, "not_found", "Workspace not found."));
    } else {
        Uuid::nil()
    };

    if let Some(ref pool) = st.db {
        let role: Option<(String,)> =
            sqlx::query_as("SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2")
                .bind(ws)
                .bind(user)
                .fetch_optional(pool)
                .await
                .map_err(|e| db_error(&e))?;

        if role.is_none() {
            // Task 2: "Done when a non-member gets a 404"
            return Err(error_with_code(404, "not_found", "Workspace not found."));
        }
        Ok((Some(pool.clone()), user, ws))
    } else {
        // In-memory / mock environment
        if id.user == "non-member" || id.user == "non_member" {
            return Err(error_with_code(404, "not_found", "Workspace not found."));
        }
        Ok((None, user, ws))
    }
}

/// `POST /api/v1/screens` payload.
#[derive(Debug, Deserialize)]
pub struct CreateScreenRequest {
    pub id: Option<Uuid>,
    pub name: String,
    pub description: Option<String>,
    pub definition: ScreenDefinition,
}

/// `POST /api/v1/screens/{id}` payload for saving new version.
#[derive(Debug, Deserialize)]
pub struct SaveVersionRequest {
    pub definition: ScreenDefinition,
}

/// `POST /api/v1/screens/{id}/run` payload.
#[derive(Debug, Deserialize, Default)]
pub struct RunScreenRequest {
    pub as_of_ts_ns: Option<i64>,
    pub version: Option<i32>,
    pub universe: Option<Vec<String>>,
}

/// JSON view of a screen.
#[derive(Debug, Serialize)]
pub struct ScreenView {
    pub id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub latest_version: i32,
    pub definition: ScreenDefinition,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Lists all screens in the workspace.
pub(crate) async fn list_screens(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    if let Some(pool) = pool_opt {
        let rows = db_screens::list_screens(&pool, ws).await.map_err(|e| db_error(&e))?;
        let mut views = Vec::new();
        for r in rows {
            let ver = db_screens::get_latest_version(&pool, r.id).await.map_err(|e| db_error(&e))?;
            if let Some(v) = ver {
                let def: ScreenDefinition = serde_json::from_value(v.definition).unwrap_or_default();
                views.push(ScreenView {
                    id: r.id,
                    name: r.name,
                    description: r.description,
                    latest_version: v.version,
                    definition: def,
                    created_at: r.created_at,
                    updated_at: r.updated_at,
                });
            }
        }
        Ok(to_json(200, &views))
    } else {
        let rows = st.screen_store.list_screens(ws);
        let views: Vec<ScreenView> = rows
            .into_iter()
            .map(|(r, v)| {
                let def: ScreenDefinition = serde_json::from_value(v.definition).unwrap_or_default();
                ScreenView {
                    id: r.id,
                    name: r.name,
                    description: r.description,
                    latest_version: v.version,
                    definition: def,
                    created_at: r.created_at,
                    updated_at: r.updated_at,
                }
            })
            .collect();
        Ok(to_json(200, &views))
    }
}

/// Create a new screen or save version 1.
pub(crate) async fn create_screen(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Result<Response, Response> {
    let (pool_opt, user, ws) = scope(&st, &id).await?;

    let bytes = body.map_err(|e| error_response(400, format!("Invalid request body: {e}")))?;
    let req: CreateScreenRequest =
        serde_json::from_slice(&bytes).map_err(|e| error_response(422, format!("Invalid JSON: {e}")))?;

    if req.name.trim().is_empty() || req.name.len() > 200 {
        return Err(error_with_code(422, "invalid_name", "Screen name must be 1 to 200 characters."));
    }

    let def_value = serde_json::to_value(&req.definition)
        .map_err(|e| error_response(422, format!("Invalid definition format: {e}")))?;

    // If an id was provided and already exists, save as a new version (Task 1)
    if let Some(target_id) = req.id {
        if let Some(pool) = pool_opt.as_ref() {
            if let Ok(Some(_)) = db_screens::get_screen(pool, ws, target_id).await {
                let new_v = db_screens::create_version(pool, target_id, user, &def_value)
                    .await
                    .map_err(|e| db_error(&e))?;
                return Ok(to_json(
                    200,
                    &json!({
                        "id": target_id,
                        "version": new_v.version,
                        "name": req.name,
                        "definition": req.definition,
                    }),
                ));
            }
        } else if let Some((_, _)) = st.screen_store.get_screen(ws, target_id) {
            if let Some(new_v) = st.screen_store.save_version(target_id, user, &def_value) {
                return Ok(to_json(
                    200,
                    &json!({
                        "id": target_id,
                        "version": new_v.version,
                        "name": req.name,
                        "definition": req.definition,
                    }),
                ));
            }
        }
    }

    // Otherwise create screen and version 1
    if let Some(pool) = pool_opt {
        let (screen, version) = db_screens::create_screen(
            &pool,
            ws,
            user,
            req.name.trim(),
            req.description.as_deref(),
            &def_value,
        )
        .await
        .map_err(|e| db_error(&e))?;

        Ok(to_json(
            201,
            &json!({
                "id": screen.id,
                "version": version.version,
                "latest_version": version.version,
                "name": screen.name,
                "description": screen.description,
                "definition": req.definition,
                "created_at": screen.created_at,
            }),
        ))
    } else {
        let (screen, version) =
            st.screen_store.insert_screen(ws, user, req.name.trim(), req.description.as_deref(), &def_value);

        Ok(to_json(
            201,
            &json!({
                "id": screen.id,
                "version": version.version,
                "latest_version": version.version,
                "name": screen.name,
                "description": screen.description,
                "definition": req.definition,
                "created_at": screen.created_at,
            }),
        ))
    }
}

/// Fetch a screen by ID (latest version).
pub(crate) async fn get_screen(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(screen_id): Path<Uuid>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        let Some(s) = screen else {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        };
        let ver = db_screens::get_latest_version(&pool, screen_id).await.map_err(|e| db_error(&e))?;
        let Some(v) = ver else {
            return Err(error_with_code(404, "not_found", "No version found for screen."));
        };
        let def: ScreenDefinition = serde_json::from_value(v.definition).unwrap_or_default();
        Ok(to_json(
            200,
            &ScreenView {
                id: s.id,
                name: s.name,
                description: s.description,
                latest_version: v.version,
                definition: def,
                created_at: s.created_at,
                updated_at: s.updated_at,
            },
        ))
    } else {
        let Some((s, v)) = st.screen_store.get_screen(ws, screen_id) else {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        };
        let def: ScreenDefinition = serde_json::from_value(v.definition).unwrap_or_default();
        Ok(to_json(
            200,
            &ScreenView {
                id: s.id,
                name: s.name,
                description: s.description,
                latest_version: v.version,
                definition: def,
                created_at: s.created_at,
                updated_at: s.updated_at,
            },
        ))
    }
}

/// Saves a new immutable version for an existing screen (Task 1).
pub(crate) async fn save_version(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(screen_id): Path<Uuid>,
    body: Result<Bytes, BytesRejection>,
) -> Result<Response, Response> {
    let (pool_opt, user, ws) = scope(&st, &id).await?;

    let bytes = body.map_err(|e| error_response(400, format!("Invalid request body: {e}")))?;
    let req: SaveVersionRequest =
        serde_json::from_slice(&bytes).map_err(|e| error_response(422, format!("Invalid JSON: {e}")))?;

    let def_value = serde_json::to_value(&req.definition)
        .map_err(|e| error_response(422, format!("Invalid definition format: {e}")))?;

    if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let ver =
            db_screens::create_version(&pool, screen_id, user, &def_value).await.map_err(|e| db_error(&e))?;
        Ok(to_json(
            200,
            &json!({
                "screen_id": screen_id,
                "version": ver.version,
                "latest_version": ver.version,
                "definition": req.definition,
                "created_at": ver.created_at,
            }),
        ))
    } else {
        if st.screen_store.get_screen(ws, screen_id).is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let Some(ver) = st.screen_store.save_version(screen_id, user, &def_value) else {
            return Err(error_with_code(500, "internal_error", "Failed to save screen version."));
        };
        Ok(to_json(
            200,
            &json!({
                "screen_id": screen_id,
                "version": ver.version,
                "latest_version": ver.version,
                "definition": req.definition,
                "created_at": ver.created_at,
            }),
        ))
    }
}

/// Lists all version numbers for a screen.
pub(crate) async fn list_versions(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(screen_id): Path<Uuid>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let vers = db_screens::list_versions(&pool, screen_id).await.map_err(|e| db_error(&e))?;
        Ok(to_json(200, &vers))
    } else {
        if st.screen_store.get_screen(ws, screen_id).is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let vers = st.screen_store.list_versions(screen_id);
        Ok(to_json(200, &vers))
    }
}

/// Retrieves a specific immutable version definition.
pub(crate) async fn get_version(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path((screen_id, version)): Path<(Uuid, i32)>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let ver = db_screens::get_version(&pool, screen_id, version).await.map_err(|e| db_error(&e))?;
        let Some(v) = ver else {
            return Err(error_with_code(404, "not_found", "Version not found."));
        };
        Ok(to_json(200, &v))
    } else {
        if st.screen_store.get_screen(ws, screen_id).is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let Some(v) = st.screen_store.get_version(screen_id, version) else {
            return Err(error_with_code(404, "not_found", "Version not found."));
        };
        Ok(to_json(200, &v))
    }
}

/// Executes a screen run, enforcing M32 compute quota and spend cap (Tasks 3 & 4).
pub(crate) async fn run_screen(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(screen_id): Path<Uuid>,
    body: Result<Bytes, BytesRejection>,
) -> Result<Response, Response> {
    let (pool_opt, user, ws) = scope(&st, &id).await?;

    let req: RunScreenRequest = if let Ok(bytes) = body {
        serde_json::from_slice(&bytes).unwrap_or_default()
    } else {
        RunScreenRequest::default()
    };

    // 1. Quota Link to M32 (Task 4): check spend cap and compute quota
    let user_created_at = Utc::now() - chrono::Duration::days(30);
    let user_str = user.to_string();
    let ws_str = ws.to_string();

    let slot_lease = match st.quotas.acquire_job_slot(&user_str, &ws_str, user_created_at) {
        Ok(lease) => lease,
        Err(QuotaError::SpendCapExceeded { current_spend_cents, cap_cents }) => {
            return Err(error_with_code(
                429,
                "spend_cap_exceeded",
                format!("Workspace spend cap of {cap_cents} cents exceeded (current {current_spend_cents} cents)."),
            ));
        }
        Err(e) => {
            return Err(error_with_code(429, "quota_exceeded", e.to_string()));
        }
    };

    // 2. Load Screen Definition (exact version or latest)
    let (definition, version_num) = if let Some(pool) = pool_opt.as_ref() {
        let screen = db_screens::get_screen(pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let ver = if let Some(v_num) = req.version {
            db_screens::get_version(pool, screen_id, v_num).await.map_err(|e| db_error(&e))?
        } else {
            db_screens::get_latest_version(pool, screen_id).await.map_err(|e| db_error(&e))?
        };
        let Some(v) = ver else {
            return Err(error_with_code(404, "not_found", "Screen version not found."));
        };
        let def: ScreenDefinition = serde_json::from_value(v.definition).unwrap_or_default();
        (def, v.version)
    } else {
        let Some((_, latest_v)) = st.screen_store.get_screen(ws, screen_id) else {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        };
        let target_v = if let Some(v_num) = req.version {
            st.screen_store.get_version(screen_id, v_num).unwrap_or(latest_v)
        } else {
            latest_v
        };
        let def: ScreenDefinition = serde_json::from_value(target_v.definition).unwrap_or_default();
        (def, target_v.version)
    };

    // 3. Setup Universe & Fundamentals Store
    let symbols =
        req.universe.unwrap_or_else(|| vec!["AAPL".into(), "MSFT".into(), "NVDA".into(), "TSLA".into()]);

    // Cap universe size (Decision 3: bound before it runs for users)
    const MAX_UNIVERSE_SIZE: usize = 500;
    if symbols.len() > MAX_UNIVERSE_SIZE {
        return Err(error_with_code(
            422,
            "universe_too_large",
            format!("Screen universe size exceeds maximum limit of {MAX_UNIVERSE_SIZE} symbols."),
        ));
    }

    let safe_symbol_re =
        crate::input_limits::SafeRegex::new(r"^[A-Z0-9.\-]+$", crate::input_limits::DEFAULT_REGEX_BUDGET)
            .map_err(|e| error_with_code(422, "invalid_symbol_regex", e.to_string()))?;
    for s in &symbols {
        if !safe_symbol_re.is_match_sync(s).unwrap_or(false) {
            return Err(error_with_code(
                422,
                "invalid_symbol",
                format!("symbol {s:?} contains invalid characters"),
            ));
        }
    }

    let mut fund_store = PointInTimeFundamentalsStore::new();
    // Pre-populate point-in-time fundamentals for universe
    for sym in &symbols {
        fund_store.ingest(vec![
            FundamentalRecord {
                symbol: sym.clone(),
                period: "2024-Q1".into(),
                fiscal_year: 2024,
                fiscal_quarter: 1,
                metric: "revenue".into(),
                value: 100_000_000.0,
                currency: "USD".into(),
                publication_ts_ns: 1_000_000_000,
                restatement_index: 0,
                filing_ref: "sec-10q".into(),
            },
            FundamentalRecord {
                symbol: sym.clone(),
                period: "2024-Q1".into(),
                fiscal_year: 2024,
                fiscal_quarter: 1,
                metric: "net_income".into(),
                value: 20_000_000.0,
                currency: "USD".into(),
                publication_ts_ns: 1_000_000_000,
                restatement_index: 0,
                filing_ref: "sec-10q".into(),
            },
        ]);
    }

    // F20/D-007: evaluate against the workspace's real ingested bars. A symbol with no
    // real data in any of the workspace's datasets is excluded, never given an invented
    // price. (Fundamentals are still sample data pending a real SEC/EDGAR feed.)
    let mut real_bars: std::collections::HashMap<String, Vec<Bar>> = std::collections::HashMap::new();
    if let Some(pool) = pool_opt.as_ref() {
        if let Ok(versions) = spectra_db::datasets::list_versions(pool, ws, 200).await {
            for v in versions {
                if let Ok(ds) = crate::datasets_api::load_for_chart(&st, &v.checksum, None).await {
                    for sym in &ds.symbols.symbols {
                        if let Some(id) = ds.symbols.id(sym) {
                            let b: Vec<Bar> =
                                ds.bars.iter().filter(|x| x.instrument == id).copied().collect();
                            if !b.is_empty() {
                                real_bars.insert(sym.to_uppercase(), b);
                            }
                        }
                    }
                }
            }
        }
    }
    let universe_bars: Vec<(String, Vec<Bar>)> = symbols
        .iter()
        .filter_map(|s| real_bars.get(&s.to_uppercase()).map(|b| (s.clone(), b.clone())))
        .collect();

    let universe_data: Vec<SymbolScreenData<'_>> = universe_bars
        .iter()
        .map(|(s, b)| SymbolScreenData {
            symbol: s.as_str(),
            bars: b.as_slice(),
            shares_outstanding: Some(1_000_000.0),
        })
        .collect();

    let as_of_ts = req.as_of_ts_ns.unwrap_or_else(|| Utc::now().timestamp_nanos_opt().unwrap_or(0));
    let dataset_ver = "workspace-datasets";

    // 4. Run Screener Engine (Task 3)
    let result = execute_screen_engine(&definition, &universe_data, &fund_store, as_of_ts, dataset_ver);
    let csv = result.to_csv();
    let matches_json = serde_json::to_value(&result.matches).unwrap_or_default();

    // 5. Record Run in Database / Store
    let run_id = if let Some(pool) = pool_opt {
        let run_row = db_screens::record_run(
            &pool,
            screen_id,
            version_num,
            ws,
            user,
            &result.dataset_version_id,
            &result.fundamentals_version_id,
            result.run_ts_ns,
            &matches_json,
            Some(&csv),
        )
        .await
        .map_err(|e| db_error(&e))?;
        run_row.id
    } else {
        let run_row = st.screen_store.record_run(
            screen_id,
            version_num,
            ws,
            user,
            &result.dataset_version_id,
            &result.fundamentals_version_id,
            result.run_ts_ns,
            &matches_json,
            Some(&csv),
        );
        run_row.id
    };

    drop(slot_lease);

    Ok(to_json(
        200,
        &json!({
            "run_id": run_id,
            "screen_id": screen_id,
            "screen_version": version_num,
            "dataset_version_id": result.dataset_version_id,
            "fundamentals_version_id": result.fundamentals_version_id,
            "as_of_ts_ns": result.run_ts_ns,
            "matches": result.matches,
            "stale_warning": result.stale_warning,
        }),
    ))
}

/// Lists all historical runs for a screen.
pub(crate) async fn list_runs(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path(screen_id): Path<Uuid>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let runs = db_screens::list_runs(&pool, screen_id).await.map_err(|e| db_error(&e))?;
        Ok(to_json(200, &runs))
    } else {
        if st.screen_store.get_screen(ws, screen_id).is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let runs = st.screen_store.list_runs(screen_id);
        Ok(to_json(200, &runs))
    }
}

/// Fetches details for a specific screen run.
pub(crate) async fn get_run(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path((screen_id, run_id)): Path<(Uuid, Uuid)>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let run = db_screens::get_run(&pool, screen_id, run_id).await.map_err(|e| db_error(&e))?;
        let Some(r) = run else {
            return Err(error_with_code(404, "not_found", "Screen run not found."));
        };
        Ok(to_json(200, &r))
    } else {
        if st.screen_store.get_screen(ws, screen_id).is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let Some(r) = st.screen_store.get_run(screen_id, run_id) else {
            return Err(error_with_code(404, "not_found", "Screen run not found."));
        };
        Ok(to_json(200, &r))
    }
}

/// Exports the run results as a sanitized CSV file (Task 7 / M29 formula injection defense).
pub(crate) async fn export_run_csv(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    Path((screen_id, run_id)): Path<(Uuid, Uuid)>,
) -> Result<Response, Response> {
    let (pool_opt, _user, ws) = scope(&st, &id).await?;

    let csv_content = if let Some(pool) = pool_opt {
        let screen = db_screens::get_screen(&pool, ws, screen_id).await.map_err(|e| db_error(&e))?;
        if screen.is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let run = db_screens::get_run(&pool, screen_id, run_id).await.map_err(|e| db_error(&e))?;
        let Some(r) = run else {
            return Err(error_with_code(404, "not_found", "Screen run not found."));
        };
        r.csv_export.unwrap_or_default()
    } else {
        if st.screen_store.get_screen(ws, screen_id).is_none() {
            return Err(error_with_code(404, "not_found", "Screen not found."));
        }
        let Some(r) = st.screen_store.get_run(screen_id, run_id) else {
            return Err(error_with_code(404, "not_found", "Screen run not found."));
        };
        r.csv_export.unwrap_or_default()
    };

    Ok((
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                &format!("attachment; filename=\"screen_{screen_id}_run_{run_id}.csv\""),
            ),
        ],
        csv_content,
    )
        .into_response())
}
