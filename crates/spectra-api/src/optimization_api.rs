//! `/api/v1/optimization` (Module 4): Parameter Sweeps, Walk-Forward Validation,
//! Overfitting Statistics (PSR, DSR, MinTRL, CSCV PBO), and Holdout Vault.

use axum::body::Bytes;
use axum::extract::rejection::{BytesRejection, PathRejection};
use axum::extract::{Path, State};
use axum::response::Response;
use axum::Extension;
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use spectra_db::datasets::{self, Access, Resolved};
use spectra_db::jobs::{self, NewJob};
use spectra_db::optimization::{
    self, HoldoutEvaluation, HoldoutVault, OptimizationSweep, OptimizationTrial, WalkForwardReport,
};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::jobs_api::{context, db_error, to_json};
use crate::{error_response, error_with_code, AppState, Identity};

pub(super) const NOT_FOUND: &str = "Resource not found.";
const FORBIDDEN_VIEWER: &str = "Viewers have read-only access to optimization workflows.";

/// 403 `holdout_sealed`: `what` (e.g. "backtests") may not use a sealed holdout's data directly.
/// The database has already refused the data and logged the attempt.
pub(crate) fn sealed_response(holdout: &str, what: &str) -> Response {
    error_with_code(
        403,
        "holdout_sealed",
        format!(
            "This dataset version is sealed as holdout '{holdout}', so it cannot be used directly for {what}. \
             Use /api/v1/optimization/holdout/{{id}}/evaluate."
        ),
    )
}

pub(super) fn user_of(id: &Identity) -> Option<Uuid> {
    Uuid::parse_str(&id.user).ok()
}

const FORBIDDEN_HOLDOUT_ROLE: &str =
    "Viewers are not permitted to view sealed holdout evaluations or results.";

#[allow(clippy::result_large_err)]
pub(super) async fn ensure_can_edit(
    pool: &spectra_db::PgPool,
    ws: Uuid,
    user_id: Option<Uuid>,
) -> Result<(), Response> {
    if let Some(uid) = user_id {
        let role: Option<(String,)> =
            sqlx::query_as("SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2")
                .bind(ws)
                .bind(uid)
                .fetch_optional(pool)
                .await
                .map_err(|e| db_error(&e))?;

        if let Some((r,)) = role {
            if r == "viewer" {
                return Err(error_with_code(403, "viewer_read_only", FORBIDDEN_VIEWER));
            }
        }
    }
    Ok(())
}

#[allow(clippy::result_large_err)]
pub(super) async fn ensure_can_view_holdout(
    pool: &spectra_db::PgPool,
    ws: Uuid,
    user_id: Option<Uuid>,
) -> Result<(), Response> {
    if let Some(uid) = user_id {
        let role: Option<(String,)> =
            sqlx::query_as("SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2")
                .bind(ws)
                .bind(uid)
                .fetch_optional(pool)
                .await
                .map_err(|e| db_error(&e))?;

        if let Some((r,)) = role {
            if r == "viewer" {
                return Err(error_with_code(403, "holdout_role_forbidden", FORBIDDEN_HOLDOUT_ROLE));
            }
        }
    }
    Ok(())
}

pub(super) fn metrics_to_json(m: &spectra_engine::Metrics) -> serde_json::Value {
    json!({
        "valid": m.valid,
        "periods": m.periods,
        "total_return": m.total_return,
        "annualized_return": m.annualized_return,
        "annualized_volatility": m.annualized_volatility,
        "sharpe": m.sharpe,
        "max_drawdown": m.max_drawdown,
    })
}

// ---------------------------------------------------------------- Data Transfer Objects

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct OptimizationSweepView {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub job_id: Option<Uuid>,
    pub experiment_id: Option<Uuid>,
    pub strategy_id: Option<Uuid>,
    pub strategy_version_id: Option<Uuid>,
    pub dataset_version_id: Uuid,
    pub status: String,
    pub method: String,
    pub objective: String,
    pub param_grid: serde_json::Value,
    pub trial_count: i32,
    pub best_trial_num: Option<i32>,
    pub best_params: Option<serde_json::Value>,
    pub best_metrics: Option<serde_json::Value>,
    pub best_objective: Option<f64>,
    pub dsr: Option<f64>,
    pub psr: Option<f64>,
    pub min_trl: Option<f64>,
    pub pbo: Option<f64>,
    pub created_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

impl From<OptimizationSweep> for OptimizationSweepView {
    fn from(s: OptimizationSweep) -> Self {
        Self {
            id: s.id,
            workspace_id: s.workspace_id,
            job_id: s.job_id,
            experiment_id: s.experiment_id,
            strategy_id: s.strategy_id,
            strategy_version_id: s.strategy_version_id,
            dataset_version_id: s.dataset_version_id,
            status: s.status,
            method: s.method,
            objective: s.objective,
            param_grid: s.param_grid,
            trial_count: s.trial_count,
            best_trial_num: s.best_trial_num,
            best_params: s.best_params,
            best_metrics: s.best_metrics,
            best_objective: s.best_objective,
            dsr: s.dsr,
            psr: s.psr,
            min_trl: s.min_trl,
            pbo: s.pbo,
            created_by: s.created_by,
            created_at: s.created_at,
            finished_at: s.finished_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct SweepTrialView {
    pub id: Uuid,
    pub sweep_id: Uuid,
    pub trial_num: i32,
    pub params: serde_json::Value,
    pub metrics: serde_json::Value,
    pub objective_value: f64,
    pub returns_mean: Option<f64>,
    pub returns_vol: Option<f64>,
    pub created_at: DateTime<Utc>,
}

impl From<OptimizationTrial> for SweepTrialView {
    fn from(t: OptimizationTrial) -> Self {
        Self {
            id: t.id,
            sweep_id: t.sweep_id,
            trial_num: t.trial_num,
            params: t.params,
            metrics: t.metrics,
            objective_value: t.objective_value,
            returns_mean: t.returns_mean,
            returns_vol: t.returns_vol,
            created_at: t.created_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct WalkForwardReportView {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub job_id: Option<Uuid>,
    pub strategy_id: Option<Uuid>,
    pub strategy_version_id: Option<Uuid>,
    pub dataset_version_id: Uuid,
    pub status: String,
    pub mode: String,
    pub train_size: i32,
    pub test_size: i32,
    pub step_size: i32,
    pub embargo: i32,
    pub objective: String,
    pub param_grid: serde_json::Value,
    pub folds: serde_json::Value,
    pub efficiency_ratio: Option<f64>,
    pub in_sample_sharpe: Option<f64>,
    pub out_of_sample_sharpe: Option<f64>,
    pub created_by: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub finished_at: Option<DateTime<Utc>>,
}

impl From<WalkForwardReport> for WalkForwardReportView {
    fn from(w: WalkForwardReport) -> Self {
        Self {
            id: w.id,
            workspace_id: w.workspace_id,
            job_id: w.job_id,
            strategy_id: w.strategy_id,
            strategy_version_id: w.strategy_version_id,
            dataset_version_id: w.dataset_version_id,
            status: w.status,
            mode: w.mode,
            train_size: w.train_size,
            test_size: w.test_size,
            step_size: w.step_size,
            embargo: w.embargo,
            objective: w.objective,
            param_grid: w.param_grid,
            folds: w.folds,
            efficiency_ratio: w.efficiency_ratio,
            in_sample_sharpe: w.in_sample_sharpe,
            out_of_sample_sharpe: w.out_of_sample_sharpe,
            created_by: w.created_by,
            created_at: w.created_at,
            finished_at: w.finished_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct HoldoutVaultView {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub name: String,
    pub dataset_version_id: Uuid,
    pub budget: i32,
    pub evaluations_used: i32,
    pub notes: String,
    pub sealed_by: Option<Uuid>,
    pub sealed_at: DateTime<Utc>,
}

impl From<HoldoutVault> for HoldoutVaultView {
    fn from(h: HoldoutVault) -> Self {
        Self {
            id: h.id,
            workspace_id: h.workspace_id,
            name: h.name,
            dataset_version_id: h.dataset_version_id,
            budget: h.budget,
            evaluations_used: h.evaluations_used,
            notes: h.notes,
            sealed_by: h.sealed_by,
            sealed_at: h.sealed_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct HoldoutEvaluationView {
    pub id: Uuid,
    pub holdout_id: Uuid,
    pub workspace_id: Uuid,
    pub strategy_version_id: Option<Uuid>,
    pub run_id: Option<Uuid>,
    pub status: String,
    pub evaluation_num: i32,
    pub metrics: serde_json::Value,
    pub dsr: Option<f64>,
    pub warnings: serde_json::Value,
    pub evaluated_by: Option<Uuid>,
    pub evaluated_at: DateTime<Utc>,
}

impl From<HoldoutEvaluation> for HoldoutEvaluationView {
    fn from(e: HoldoutEvaluation) -> Self {
        let is_valid = e.metrics.get("valid").and_then(serde_json::Value::as_bool).unwrap_or(true);
        let status = if is_valid { "succeeded".to_string() } else { "failed".to_string() };
        Self {
            id: e.id,
            holdout_id: e.holdout_id,
            workspace_id: e.workspace_id,
            strategy_version_id: e.strategy_version_id,
            run_id: Some(e.id),
            status,
            evaluation_num: e.evaluation_num,
            metrics: e.metrics,
            dsr: e.dsr,
            warnings: e.warnings,
            evaluated_by: e.evaluated_by,
            evaluated_at: e.evaluated_at,
        }
    }
}

pub use crate::optimization_dtos::{
    ComputeOverfittingRequest, CreateSweepRequest, CreateWalkForwardRequest, EvaluateHoldoutRequest,
    OverfittingResponse, SealHoldoutRequest,
};

// ---------------------------------------------------------------- Parameter Sweeps

/// Queue a parameter sweep (grid or random search).
#[utoipa::path(post, path = "/api/v1/optimization/sweep", tag = "optimization",
    request_body = CreateSweepRequest,
    responses((status = 202, body = OptimizationSweepView), (status = 403, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn queue_sweep(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    if let Err(r) = ensure_can_edit(&pool, ws, user_of(&id)).await {
        return r;
    }
    let Ok(bytes) = body else { return error_response(400, "Could not read the request body.") };
    let req: CreateSweepRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid sweep request: {e}")),
    };

    // The database refuses (and logs) a sealed holdout: only an evaluation may read it.
    match datasets::resolve_version(
        &pool,
        ws,
        req.dataset_version_id,
        Access { purpose: "sweep", user: user_of(&id) },
    )
    .await
    {
        Ok(Resolved::Found(_)) => {}
        Ok(Resolved::Sealed { holdout }) => return sealed_response(&holdout, "parameter sweeps"),
        Ok(Resolved::Missing) => return error_response(404, "Dataset version not found in this workspace."),
        Err(e) => return db_error(&e),
    }

    // Enforce search budget cap (Task 10)
    let total_points: usize = if let Some(obj) = req.param_grid.as_object() {
        let mut count: usize = 1;
        for (_, vals) in obj {
            if let Some(arr) = vals.as_array() {
                count = count.saturating_mul(arr.len());
            }
        }
        count
    } else {
        1
    };
    if total_points > 1000 && req.max_trials.is_none_or(|m| m > 1000) {
        return error_with_code(
            422,
            "search_budget_exceeded",
            format!(
                "Search budget exceeded: parameter sweep capped at 1000 trials. Grid has {total_points} combinations; specify max_trials <= 1000 or reduce the parameter space."
            ),
        );
    }

    let experiment_id: Option<Uuid> = if let Some(exp_id) = req.experiment_id {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM experiments WHERE workspace_id = $1 AND id = $2)",
        )
        .bind(ws)
        .bind(exp_id)
        .fetch_one(&pool)
        .await
        .unwrap_or(false);
        if !exists {
            return error_response(404, "Experiment not found in this workspace.");
        }
        Some(exp_id)
    } else {
        sqlx::query_scalar("SELECT id FROM experiments WHERE workspace_id = $1 AND tags @> ARRAY['default']::text[] ORDER BY created_at, id LIMIT 1")
            .bind(ws)
            .fetch_optional(&pool)
            .await
            .unwrap_or(None)
    };

    let sweep_id = spectra_db::new_id();

    let job_payload = json!({
        "sweep_id": sweep_id,
        "dataset_version_id": req.dataset_version_id,
        "strategy_version_id": req.strategy_version_id,
        "experiment_id": experiment_id,
        "strategy": req.strategy,
        "dsl_code": req.dsl_code,
        "param_grid": req.param_grid,
        "method": req.method,
        "max_trials": req.max_trials,
        "seed": req.seed,
        "objective": req.objective,
    });

    let new_job = NewJob {
        workspace_id: ws,
        kind: "sweep".into(),
        payload: job_payload,
        priority: 5,
        max_attempts: 2,
        created_by: user_of(&id),
    };

    let queued_job = match jobs::enqueue(&pool, &new_job).await {
        Ok(j) => j,
        Err(e) => return db_error(&e),
    };

    match optimization::insert_sweep(
        &pool,
        sweep_id,
        ws,
        Some(queued_job.id),
        experiment_id,
        None,
        req.strategy_version_id,
        req.dataset_version_id,
        &req.method,
        &req.objective,
        &req.param_grid,
        user_of(&id),
    )
    .await
    {
        Ok(sweep) => to_json(202, &OptimizationSweepView::from(sweep)),
        Err(e) => db_error(&e),
    }
}

/// List parameter sweeps in workspace.
#[utoipa::path(get, path = "/api/v1/optimization/sweeps", tag = "optimization",
    responses((status = 200, body = Vec<OptimizationSweepView>)))]
pub(crate) async fn list_sweeps(State(st): State<AppState>, Extension(id): Extension<Identity>) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    match optimization::list_sweeps(&pool, ws, 100).await {
        Ok(items) => {
            let views: Vec<OptimizationSweepView> =
                items.into_iter().map(OptimizationSweepView::from).collect();
            to_json(200, &json!({ "items": views }))
        }
        Err(e) => db_error(&e),
    }
}

/// Get parameter sweep details with all trials and 2D sensitivity matrix.
#[utoipa::path(get, path = "/api/v1/optimization/sweep/{id}", tag = "optimization",
    params(("id" = Uuid, Path, description = "Sweep id")),
    responses((status = 200, body = serde_json::Value), (status = 404, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn get_sweep(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    sweep_id: Result<Path<Uuid>, PathRejection>,
) -> Response {
    let Ok(Path(sweep_id)) = sweep_id else { return error_response(404, NOT_FOUND) };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let sweep = match optimization::get_sweep(&pool, ws, sweep_id).await {
        Ok(Some(s)) => OptimizationSweepView::from(s),
        Ok(None) => return error_response(404, NOT_FOUND),
        Err(e) => return db_error(&e),
    };
    let trials = match optimization::trials_of_sweep(&pool, sweep_id).await {
        Ok(t) => t,
        Err(e) => return db_error(&e),
    };

    let sensitivity = compute_sensitivity_matrix(&trials);
    let trial_views: Vec<SweepTrialView> = trials.into_iter().map(SweepTrialView::from).collect();

    // Query child runs recorded for this sweep's trials
    let child_runs = if let Some(job_id) = sweep.job_id {
        sqlx::query(
            "SELECT id, status, params, metrics, sharpe_per_period, finished_at, created_at \
             FROM runs \
             WHERE workspace_id = $1 AND (job_id = $2 OR (kind = 'sweep_trial' AND strategy_version_id IS NOT DISTINCT FROM $3)) \
             ORDER BY created_at ASC",
        )
        .bind(ws)
        .bind(job_id)
        .bind(sweep.strategy_version_id)
        .fetch_all(&pool)
        .await
        .unwrap_or_default()
    } else {
        sqlx::query(
            "SELECT id, status, params, metrics, sharpe_per_period, finished_at, created_at \
             FROM runs \
             WHERE workspace_id = $1 AND kind = 'sweep_trial' AND strategy_version_id IS NOT DISTINCT FROM $2 \
             ORDER BY created_at ASC",
        )
        .bind(ws)
        .bind(sweep.strategy_version_id)
        .fetch_all(&pool)
        .await
        .unwrap_or_default()
    };

    let child_run_views: Vec<Value> = child_runs
        .into_iter()
        .map(|r| {
            use sqlx::Row;
            json!({
                "id": r.get::<Uuid, _>("id"),
                "status": r.get::<String, _>("status"),
                "params": r.get::<serde_json::Value, _>("params"),
                "metrics": r.get::<serde_json::Value, _>("metrics"),
                "sharpe_per_period": r.get::<Option<f64>, _>("sharpe_per_period"),
                "finished_at": r.get::<Option<chrono::DateTime<chrono::Utc>>, _>("finished_at"),
                "created_at": r.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
            })
        })
        .collect();

    let holdout_evals = if ensure_can_view_holdout(&pool, ws, user_of(&id)).await.is_err() {
        Vec::new()
    } else {
        optimization::evaluations_for_run_target(
            &pool,
            ws,
            sweep.strategy_version_id,
            Some(sweep.dataset_version_id),
        )
        .await
        .unwrap_or_default()
    };

    let holdout_history_views: Vec<Value> = holdout_evals
        .into_iter()
        .map(|h| {
            json!({
                "id": h.id,
                "holdout_id": h.holdout_id,
                "evaluation_num": h.evaluation_num,
                "metrics": h.metrics,
                "dsr": h.dsr,
                "warnings": h.warnings,
                "evaluated_at": h.evaluated_at,
            })
        })
        .collect();

    to_json(
        200,
        &json!({
            "sweep": sweep,
            "trials": trial_views,
            "sensitivity": sensitivity,
            "child_runs": child_run_views,
            "holdout_history": holdout_history_views,
        }),
    )
}

pub use crate::optimization_export::generate_validation_csv;
pub(crate) use crate::optimization_export::{__path_export_sweep, export_sweep};
#[cfg(test)]
use crate::optimization_export::{generate_validation_pdf, prefix_within};

use crate::optimization_sensitivity::compute_sensitivity_matrix;

// ---------------------------------------------------------------- Walk-Forward

/// Queue walk-forward validation.
#[utoipa::path(post, path = "/api/v1/optimization/walkforward", tag = "optimization",
    request_body = CreateWalkForwardRequest,
    responses((status = 202, body = WalkForwardReportView), (status = 403, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn queue_walk_forward(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    if let Err(r) = ensure_can_edit(&pool, ws, user_of(&id)).await {
        return r;
    }
    let Ok(bytes) = body else { return error_response(400, "Could not read the request body.") };
    let req: CreateWalkForwardRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid walk-forward request: {e}")),
    };

    if req.train_size == 0 {
        return error_response(400, "Invalid walk-forward request: train_size must be > 0.");
    }
    if req.test_size == 0 {
        return error_response(400, "Invalid walk-forward request: test_size must be > 0.");
    }
    if req.mode.parse::<spectra_research::WalkForwardMode>().is_err() {
        return error_response(400, "Invalid walk-forward request: mode must be 'rolling' or 'anchored'.");
    }
    if !spectra_research::VALID_OBJECTIVES.contains(&req.objective.as_str()) {
        return error_response(
            400,
            "Invalid walk-forward request: objective must be 'sharpe' or 'total_return'.",
        );
    }
    if req.strategy.is_none() && req.dsl_code.is_none() {
        return error_response(400, "Invalid walk-forward request: strategy or dsl_code is required.");
    }

    // Zero embargo (no skipped timestamps between train and test) is the defined value when omitted.
    let embargo = req.embargo.unwrap_or(0);

    // The database refuses (and logs) a sealed holdout: only an evaluation may read it.
    match datasets::resolve_version(
        &pool,
        ws,
        req.dataset_version_id,
        Access { purpose: "walkforward", user: user_of(&id) },
    )
    .await
    {
        Ok(Resolved::Found(_)) => {}
        Ok(Resolved::Sealed { holdout }) => return sealed_response(&holdout, "walk-forward validation"),
        Ok(Resolved::Missing) => return error_response(404, "Dataset version not found in this workspace."),
        Err(e) => return db_error(&e),
    }

    let report_id = spectra_db::new_id();

    let job_payload = json!({
        "report_id": report_id,
        "dataset_version_id": req.dataset_version_id,
        "strategy_version_id": req.strategy_version_id,
        "strategy": req.strategy,
        "dsl_code": req.dsl_code,
        "mode": req.mode,
        "train_size": req.train_size,
        "test_size": req.test_size,
        "step_size": match req.step_size {
            Some(s) => s,
            None => req.test_size,
        },
        "embargo": embargo,
        "param_grid": req.param_grid,
        "objective": req.objective,
    });

    let new_job = NewJob {
        workspace_id: ws,
        kind: "walk_forward".into(),
        payload: job_payload,
        priority: 5,
        max_attempts: 2,
        created_by: user_of(&id),
    };

    let queued_job = match jobs::enqueue(&pool, &new_job).await {
        Ok(j) => j,
        Err(e) => return db_error(&e),
    };

    match optimization::insert_walk_forward(
        &pool,
        report_id,
        ws,
        Some(queued_job.id),
        None,
        req.strategy_version_id,
        req.dataset_version_id,
        &req.mode,
        req.train_size as i32,
        req.test_size as i32,
        match req.step_size {
            Some(s) => s as i32,
            None => req.test_size as i32,
        },
        embargo as i32,
        &req.objective,
        &req.param_grid,
        user_of(&id),
    )
    .await
    {
        Ok(wf) => to_json(202, &WalkForwardReportView::from(wf)),
        Err(e) => db_error(&e),
    }
}

/// List walk-forward reports in workspace.
#[utoipa::path(get, path = "/api/v1/optimization/walkforward", tag = "optimization",
    responses((status = 200, body = Vec<WalkForwardReportView>)))]
pub(crate) async fn list_walk_forwards(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    match optimization::list_walk_forwards(&pool, ws, 100).await {
        Ok(items) => {
            let views: Vec<WalkForwardReportView> =
                items.into_iter().map(WalkForwardReportView::from).collect();
            to_json(200, &json!({ "items": views }))
        }
        Err(e) => db_error(&e),
    }
}

/// Get walk-forward report details.
#[utoipa::path(get, path = "/api/v1/optimization/walkforward/{id}", tag = "optimization",
    params(("id" = Uuid, Path, description = "Report id")),
    responses((status = 200, body = WalkForwardReportView), (status = 404, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn get_walk_forward(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    report_id: Result<Path<Uuid>, PathRejection>,
) -> Response {
    let Ok(Path(report_id)) = report_id else { return error_response(404, NOT_FOUND) };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    match optimization::get_walk_forward(&pool, ws, report_id).await {
        Ok(Some(wf)) => to_json(200, &WalkForwardReportView::from(wf)),
        Ok(None) => error_response(404, NOT_FOUND),
        Err(e) => db_error(&e),
    }
}

// ---------------------------------------------------------------- Overfitting Diagnostics

pub(crate) use crate::optimization_overfitting::{__path_compute_overfitting, compute_overfitting};

// ---------------------------------------------------------------- Holdout Vault

pub(crate) use crate::optimization_holdouts::{
    __path_evaluate_holdout, __path_get_holdout, __path_list_holdouts, __path_seal_holdout, evaluate_holdout,
    get_holdout, list_holdouts, seal_holdout,
};

#[cfg(test)]
mod tests {
    use super::*;

    fn at(s: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(s).unwrap().with_timezone(&Utc)
    }

    fn sweep() -> OptimizationSweep {
        OptimizationSweep {
            id: Uuid::parse_str("0193a1b2-0000-7000-8000-000000000001").unwrap(),
            workspace_id: Uuid::nil(),
            job_id: None,
            experiment_id: None,
            strategy_id: None,
            strategy_version_id: None,
            dataset_version_id: Uuid::nil(),
            status: "succeeded".into(),
            method: "grid".into(),
            objective: "sharpe".into(),
            param_grid: json!({"fast": [5, 10], "slow": [20, 50]}),
            trial_count: 3,
            best_trial_num: Some(2),
            best_params: Some(json!({"fast": 10, "slow": 50})),
            best_metrics: None,
            best_objective: Some(1.2345),
            dsr: Some(0.8123),
            psr: Some(0.9456),
            min_trl: Some(187.25),
            pbo: Some(0.1875),
            created_by: None,
            created_at: at("2026-10-28T09:00:00Z"),
            finished_at: Some(at("2026-10-28T09:05:00Z")),
        }
    }

    fn trials() -> Vec<OptimizationTrial> {
        [
            (1, 0.91, json!({"fast": 5, "slow": 20})),
            (2, 1.2345, json!({"fast": 10, "slow": 50})),
            (3, -0.2, json!({"fast": 5, "slow": 50})),
        ]
        .into_iter()
        .map(|(n, obj, params)| OptimizationTrial {
            id: Uuid::nil(),
            sweep_id: Uuid::nil(),
            trial_num: n,
            params,
            metrics: json!({}),
            objective_value: obj,
            returns_mean: Some(obj / 1000.0),
            returns_vol: if n == 3 { None } else { Some(0.012) },
            created_at: at("2026-10-28T09:01:00Z"),
        })
        .collect()
    }

    fn holdout() -> HoldoutEvaluation {
        HoldoutEvaluation {
            id: Uuid::nil(),
            holdout_id: Uuid::nil(),
            workspace_id: Uuid::nil(),
            strategy_version_id: None,
            evaluation_num: 1,
            metrics: json!({}),
            dsr: Some(0.6012),
            warnings: json!([]),
            evaluated_by: None,
            evaluated_at: at("2026-10-29T10:30:00Z"),
        }
    }

    /// The validation PDF is byte-for-byte what M4 produced before the PDF builder moved to the
    /// shared `pdf` module (M16 task 3). Regenerate these hashes only for a deliberate layout change.
    #[test]
    fn validation_pdf_is_unchanged() {
        let generated = at("2026-10-30T08:15:00Z");
        let without = generate_validation_pdf(&sweep(), &trials(), None, generated);
        let with = generate_validation_pdf(&sweep(), &trials(), Some(&holdout()), generated);
        assert!(without.starts_with(b"%PDF-1.4\n") && without.ends_with(b"%%EOF\n"));
        assert_eq!(
            spectra_core::sha256_hex(&without),
            "7e7c519a2fc3c5a2ab5340217c07ad9924fab71a7613077e0df4f361a2b0354c"
        );
        assert_eq!(
            spectra_core::sha256_hex(&with),
            "b5ba5086df1a8be27d86cb992b80376139eca954a19fe330e8c33950a37fdf23"
        );
    }

    #[test]
    fn params_are_cut_on_a_character_boundary() {
        // 34 ASCII bytes, then "é" (2 bytes) straddles byte 35.
        let params = format!("{{\"name\":\"{}é tail\"}}", "a".repeat(25));
        assert!(!params.is_char_boundary(35), "the test string must straddle byte 35");
        let cut = prefix_within(&params, 35);
        assert!(cut.len() <= 35);
        assert_eq!(cut, &params[..34]);
        assert!(std::str::from_utf8(cut.as_bytes()).is_ok());

        let ascii = "x".repeat(50);
        assert_eq!(prefix_within(&ascii, 35), &ascii[..35], "ASCII input is cut at byte 35 as before");
        assert_eq!(prefix_within("short", 35), "short");
    }

    #[test]
    fn validation_csv_contains_psr_assumption() {
        let csv = generate_validation_csv(&sweep(), &trials(), Some(&holdout()));
        assert!(csv.contains(
            "# PSR assumption: serially independent returns, normal distribution, and independent trials\n"
        ));
        assert!(csv.contains("# Holdout Evaluation Num: 1\n"));
    }
}
