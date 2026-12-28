//! Holdout Vault handlers for `/api/v1/optimization/holdout/*`.

use axum::body::Bytes;
use axum::extract::rejection::{BytesRejection, PathRejection};
use axum::extract::{Path, State};
use axum::response::Response;
use axum::Extension;
use serde_json::json;
use spectra_db::datasets::{self, Access, Resolved};
use spectra_db::optimization;
use uuid::Uuid;

use crate::jobs_api::{context, db_error, to_json};
use crate::optimization_api::{
    ensure_can_edit, ensure_can_view_holdout, metrics_to_json, user_of, EvaluateHoldoutRequest,
    HoldoutEvaluationView, HoldoutVaultView, SealHoldoutRequest, NOT_FOUND,
};
use crate::{error_response, error_with_code, AppState, Identity};

/// Seal a dataset version as a holdout with an evaluation budget.
#[utoipa::path(post, path = "/api/v1/optimization/holdout/seal", tag = "optimization",
    request_body = SealHoldoutRequest,
    responses((status = 201, body = HoldoutVaultView), (status = 403, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn seal_holdout(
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
    let req: SealHoldoutRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid seal holdout request: {e}")),
    };
    if let Some(r) = crate::text_too_long("name", &req.name, crate::text_limits::NAME) {
        return r;
    }
    if let Some(r) =
        crate::text_too_long("notes", req.notes.as_deref().unwrap_or(""), crate::text_limits::NOTE)
    {
        return r;
    }

    if req.name.trim().is_empty() {
        return error_response(422, "Holdout name cannot be empty.");
    }
    if req.budget <= 0 {
        return error_response(422, "Holdout evaluation budget must be at least 1.");
    }

    match datasets::resolve_version(
        &pool,
        ws,
        req.dataset_version_id,
        Access { purpose: "seal", user: user_of(&id) },
    )
    .await
    {
        Ok(Resolved::Found(_)) => {}
        Ok(Resolved::Sealed { .. }) => {
            return error_with_code(
                422,
                "dataset_already_sealed",
                "This dataset version is already sealed in the holdout vault.",
            );
        }
        Ok(Resolved::Missing) => return error_response(404, "Dataset version not found in this workspace."),
        Err(e) => return db_error(&e),
    }

    let holdout_id = spectra_db::new_id();
    match optimization::insert_holdout(
        &pool,
        holdout_id,
        ws,
        &req.name,
        req.dataset_version_id,
        req.budget,
        req.notes.as_deref().unwrap_or(""),
        user_of(&id),
    )
    .await
    {
        Ok(h) => to_json(201, &HoldoutVaultView::from(h)),
        Err(e) => db_error(&e),
    }
}

/// List sealed holdout datasets in workspace.
#[utoipa::path(get, path = "/api/v1/optimization/holdout", tag = "optimization",
    responses((status = 200, body = Vec<HoldoutVaultView>)))]
pub(crate) async fn list_holdouts(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
) -> Response {
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    if let Err(r) = ensure_can_view_holdout(&pool, ws, user_of(&id)).await {
        return r;
    }
    match optimization::list_holdouts(&pool, ws).await {
        Ok(items) => {
            let views: Vec<HoldoutVaultView> = items.into_iter().map(HoldoutVaultView::from).collect();
            to_json(200, &json!({ "items": views }))
        }
        Err(e) => db_error(&e),
    }
}

/// Get holdout status and evaluations history.
#[utoipa::path(get, path = "/api/v1/optimization/holdout/{id}", tag = "optimization",
    params(("id" = Uuid, Path, description = "Holdout id")),
    responses((status = 200, body = serde_json::Value), (status = 404, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn get_holdout(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    holdout_id: Result<Path<Uuid>, PathRejection>,
) -> Response {
    let Ok(Path(holdout_id)) = holdout_id else { return error_response(404, NOT_FOUND) };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    if let Err(r) = ensure_can_view_holdout(&pool, ws, user_of(&id)).await {
        return r;
    }
    let holdout = match optimization::get_holdout(&pool, ws, holdout_id).await {
        Ok(Some(h)) => HoldoutVaultView::from(h),
        Ok(None) => return error_response(404, NOT_FOUND),
        Err(e) => return db_error(&e),
    };
    let evals = match optimization::evaluations_of_holdout(&pool, holdout_id).await {
        Ok(e) => e,
        Err(e) => return db_error(&e),
    };
    let eval_views: Vec<HoldoutEvaluationView> = evals.into_iter().map(HoldoutEvaluationView::from).collect();
    to_json(
        200,
        &json!({
            "holdout": holdout,
            "evaluations": eval_views,
        }),
    )
}

/// Evaluate a strategy against a sealed holdout (metered access, permanently consumes budget).
#[utoipa::path(post, path = "/api/v1/optimization/holdout/{id}/evaluate", tag = "optimization",
    params(("id" = Uuid, Path, description = "Holdout id")),
    request_body = EvaluateHoldoutRequest,
    responses((status = 200, body = HoldoutEvaluationView), (status = 403, body = crate::openapi::ErrorDoc)))]
pub(crate) async fn evaluate_holdout(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    holdout_id: Result<Path<Uuid>, PathRejection>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Ok(Path(holdout_id)) = holdout_id else { return error_response(404, NOT_FOUND) };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    if let Err(r) = ensure_can_edit(&pool, ws, user_of(&id)).await {
        return r;
    }
    let Ok(bytes) = body else { return error_response(400, "Could not read the request body.") };
    let req: EvaluateHoldoutRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid evaluate request: {e}")),
    };

    let holdout = match optimization::get_holdout(&pool, ws, holdout_id).await {
        Ok(Some(h)) => h,
        Ok(None) => return error_response(404, NOT_FOUND),
        Err(e) => return db_error(&e),
    };

    // Validate and resolve the requested strategy before spending non-refundable evaluation budget.
    enum StrategySource {
        Builtin { builtin: &'static spectra_backtest::BuiltinStrategy, params: spectra_research::ParamSet },
        Dsl { program: spectra_engine::dsl::Program, overrides: std::collections::HashMap<String, f64> },
    }

    macro_rules! parse_core_json {
        ($val:expr) => {
            match $val {
                Some(v) if !v.is_null() => {
                    let text = v.to_string();
                    match spectra_core::Json::parse(&text) {
                        Ok(j) => Some(j),
                        Err(e) => return error_response(422, format!("Failed to parse parameters: {e}")),
                    }
                }
                _ => None,
            }
        };
    }

    let mut resolved_version_id = req.strategy_version_id;
    let strategy_source = if let Some(vid) = req.strategy_version_id {
        let version = match spectra_db::strategies::get_version(&pool, ws, vid).await {
            Ok(Some(v)) => v,
            Ok(None) => return error_response(404, "Strategy version not found in this workspace."),
            Err(e) => return db_error(&e),
        };
        if version.builtin == "dsl" || version.code.is_some() {
            let code = version.code.as_deref().unwrap_or("");
            let program = match spectra_engine::dsl::parse_and_validate(code) {
                Ok(p) => p,
                Err(e) => return error_response(422, format!("Invalid DSL strategy: {e}")),
            };
            let mut overrides = std::collections::HashMap::new();
            let params_val = req.parameters.as_ref().unwrap_or(&version.parameters);
            if let Some(obj) = params_val.as_object() {
                for (k, v) in obj {
                    if let Some(num) = v.as_f64() {
                        overrides.insert(k.clone(), num);
                    } else if let Some(b) = v.as_bool() {
                        overrides.insert(k.clone(), if b { 1.0 } else { 0.0 });
                    }
                }
            }
            StrategySource::Dsl { program, overrides }
        } else {
            let Ok(builtin) = spectra_backtest::builtin(&version.builtin) else {
                return error_response(422, format!("Unknown built-in strategy '{}'", version.builtin));
            };
            let params_val = req.parameters.as_ref().unwrap_or(&version.parameters);
            let parsed_params = parse_core_json!(Some(params_val));
            let params = match builtin.resolve_params_json(parsed_params.as_ref()) {
                Ok(p) => p,
                Err(e) => return error_response(422, format!("Invalid strategy parameters: {e}")),
            };
            StrategySource::Builtin { builtin, params }
        }
    } else if let Some(code) =
        req.dsl_code.as_deref().or(if req.strategy.as_deref() == Some("dsl") { Some("") } else { None })
    {
        let program = match spectra_engine::dsl::parse_and_validate(code) {
            Ok(p) => p,
            Err(e) => return error_response(422, format!("Invalid DSL strategy: {e}")),
        };
        let mut overrides = std::collections::HashMap::new();
        if let Some(obj) = req.parameters.as_ref().and_then(|p| p.as_object()) {
            for (k, v) in obj {
                if let Some(num) = v.as_f64() {
                    overrides.insert(k.clone(), num);
                } else if let Some(b) = v.as_bool() {
                    overrides.insert(k.clone(), if b { 1.0 } else { 0.0 });
                }
            }
        }
        StrategySource::Dsl { program, overrides }
    } else if let Some(strat_str) = req.strategy.as_deref() {
        if strat_str.starts_with("custom:") || strat_str.starts_with("Custom:") {
            let id_str = strat_str.trim_start_matches("custom:").trim_start_matches("Custom:").trim();
            let Ok(uuid) = Uuid::parse_str(id_str) else {
                return error_response(422, format!("Invalid custom strategy ID '{id_str}'."));
            };
            let version = match spectra_db::strategies::get_version(&pool, ws, uuid).await {
                Ok(Some(v)) => Some(v),
                Ok(None) => match spectra_db::strategies::get(&pool, ws, uuid).await {
                    Ok(Some(s)) => {
                        if let Some(lvid) = s.latest_version_id {
                            match spectra_db::strategies::get_version(&pool, ws, lvid).await {
                                Ok(v) => v,
                                Err(e) => return db_error(&e),
                            }
                        } else {
                            None
                        }
                    }
                    Ok(None) => return error_response(404, "Custom strategy not found in this workspace."),
                    Err(e) => return db_error(&e),
                },
                Err(e) => return db_error(&e),
            };
            let Some(version) = version else {
                return error_response(404, "Custom strategy has no saved versions.");
            };
            resolved_version_id = Some(version.id);
            if version.builtin == "dsl" || version.code.is_some() {
                let code = version.code.as_deref().unwrap_or("");
                let program = match spectra_engine::dsl::parse_and_validate(code) {
                    Ok(p) => p,
                    Err(e) => return error_response(422, format!("Invalid DSL strategy: {e}")),
                };
                let mut overrides = std::collections::HashMap::new();
                let params_val = req.parameters.as_ref().unwrap_or(&version.parameters);
                if let Some(obj) = params_val.as_object() {
                    for (k, v) in obj {
                        if let Some(num) = v.as_f64() {
                            overrides.insert(k.clone(), num);
                        } else if let Some(b) = v.as_bool() {
                            overrides.insert(k.clone(), if b { 1.0 } else { 0.0 });
                        }
                    }
                }
                StrategySource::Dsl { program, overrides }
            } else {
                let Ok(builtin) = spectra_backtest::builtin(&version.builtin) else {
                    return error_response(422, format!("Unknown built-in strategy '{}'", version.builtin));
                };
                let params_val = req.parameters.as_ref().unwrap_or(&version.parameters);
                let parsed_params = parse_core_json!(Some(params_val));
                let params = match builtin.resolve_params_json(parsed_params.as_ref()) {
                    Ok(p) => p,
                    Err(e) => return error_response(422, format!("Invalid strategy parameters: {e}")),
                };
                StrategySource::Builtin { builtin, params }
            }
        } else {
            let clean_name = if strat_str.starts_with("Custom: ") {
                strat_str.trim_start_matches("Custom: ").trim()
            } else {
                strat_str
            };
            let Ok(builtin) = spectra_backtest::builtin(clean_name) else {
                return error_response(422, format!("Unknown strategy '{strat_str}'."));
            };
            let parsed_params = parse_core_json!(req.parameters.as_ref());
            let params = match builtin.resolve_params_json(parsed_params.as_ref()) {
                Ok(p) => p,
                Err(e) => return error_response(422, format!("Invalid strategy parameters: {e}")),
            };
            StrategySource::Builtin { builtin, params }
        }
    } else {
        let Ok(builtin) = spectra_backtest::builtin("buy_and_hold") else {
            return error_response(500, "Default strategy error");
        };
        let parsed_params = parse_core_json!(req.parameters.as_ref());
        let params = match builtin.resolve_params_json(parsed_params.as_ref()) {
            Ok(p) => p,
            Err(e) => return error_response(422, format!("Invalid strategy parameters: {e}")),
        };
        StrategySource::Builtin { builtin, params }
    };
    // Checked before the grant, so a refused run spends none of the holdout's budget.
    if matches!(strategy_source, StrategySource::Dsl { .. }) && st.kill_switch.user_code_disabled() {
        return crate::error_with_code(
            503,
            "user_code_disabled",
            "User code execution is temporarily disabled by administrative kill switch.",
        );
    }

    // The database spends one evaluation and logs the grant before it hands out the sealed data,
    // under the holdout's row lock: no read without a logged evaluation, and no overspending.
    let grant =
        match optimization::grant_holdout_evaluation(&pool, ws, holdout_id, "evaluate", user_of(&id)).await {
            Ok(Some(g)) => g,
            Ok(None) => {
                return error_with_code(
                    403,
                    "holdout_budget_exhausted",
                    format!(
                        "Holdout '{}' budget is exhausted ({} of {} evaluations used).",
                        holdout.name, holdout.budget, holdout.budget
                    ),
                );
            }
            Err(e) => return db_error(&e),
        };
    let eval_num = grant.evaluation_num;
    let version = grant.data;

    let default_dir = std::path::PathBuf::from("data");
    let data_dir = st.cfg.data_dir.as_deref().unwrap_or(&default_dir);
    // The grant above already spent one evaluation. If the dataset cannot be loaded, say so: never
    // evaluate on invented bars (M26 task 5: the old code ran on synthetic bars silently).
    let Ok(bars) = spectra_backtest::load_bars(data_dir, &version.checksum) else {
        return error_response(
            500,
            "The holdout dataset could not be loaded, so no result was produced. This evaluation was logged and its budget is spent.",
        );
    };
    let cfg = spectra_engine::BacktestConfig::default();
    let strat_name = match &strategy_source {
        StrategySource::Builtin { builtin, .. } => builtin.name.to_string(),
        StrategySource::Dsl { .. } => "dsl".to_string(),
    };
    let (metrics_json, returns_opt): (serde_json::Value, Option<Vec<f64>>) = {
        let mut strat: Box<dyn spectra_engine::Strategy> = match strategy_source {
            StrategySource::Builtin { builtin, params } => match builtin.build(&params) {
                Ok(s) => s,
                Err(e) => return error_response(422, format!("Could not build strategy: {e}")),
            },
            StrategySource::Dsl { program, overrides } => {
                let sandbox = crate::sandbox::WasmSandbox::new(
                    crate::sandbox::SandboxConfig::default(),
                    crate::kill_switch::KillSwitch::new(),
                );
                match sandbox.sandboxed_dsl_strategy(program, &overrides) {
                    Ok(s) => Box::new(s),
                    Err(e) => return error_response(503, format!("User code execution refused: {e}")),
                }
            }
        };
        match spectra_engine::run_backtest(&bars, strat.as_mut(), &cfg) {
            Ok(r) => {
                let rets = spectra_engine::returns_from_curve(&r.equity_curve);
                (metrics_to_json(&r.metrics), Some(rets))
            }
            Err(_) => {
                return error_response(
                    500,
                    "The holdout backtest failed, so no result was produced. This evaluation was logged and its budget is spent.",
                );
            }
        }
    };

    // Compute Deflated Sharpe Ratio using recorded trial Sharpes scoped to `strategy_version_id`
    // when available (falling back to workspace-wide trials otherwise). Leave as None when fewer
    // than 2 finite trials exist with positive variance (never invent variance).
    let dsr_val: Option<f64> = if let Some(rets) = returns_opt.as_deref() {
        let raw_sharpes: Vec<f64> = if let Some(vid) = resolved_version_id {
            sqlx::query_scalar(
                "SELECT sharpe_per_period FROM runs \
                 WHERE workspace_id = $1 AND strategy_version_id = $2 \
                 AND counts_as_trial = true AND sharpe_per_period IS NOT NULL",
            )
            .bind(ws)
            .bind(vid)
            .fetch_all(&pool)
            .await
            .unwrap_or_default()
        } else {
            sqlx::query_scalar(
                "SELECT sharpe_per_period FROM runs \
                 WHERE workspace_id = $1 AND counts_as_trial = true AND sharpe_per_period IS NOT NULL",
            )
            .bind(ws)
            .fetch_all(&pool)
            .await
            .unwrap_or_default()
        };
        let trial_sharpes: Vec<f64> = raw_sharpes.into_iter().filter(|v: &f64| v.is_finite()).collect();
        let n_trials = trial_sharpes.len();
        if n_trials >= 2 {
            let mean = trial_sharpes.iter().sum::<f64>() / n_trials as f64;
            let sr_var =
                trial_sharpes.iter().map(|s| (s - mean).powi(2)).sum::<f64>() / (n_trials - 1) as f64;
            if sr_var.is_finite() && sr_var > 0.0 {
                spectra_research::deflated_sharpe(rets, n_trials, sr_var).ok()
            } else {
                None
            }
        } else {
            None
        }
    } else {
        None
    };

    let warnings = if eval_num == holdout.budget {
        vec!["This was the final evaluation; holdout is now exhausted.".to_string()]
    } else {
        vec![format!("Evaluation {} of {}. Budget decremented.", eval_num, holdout.budget)]
    };

    match optimization::insert_holdout_evaluation(
        &pool,
        holdout_id,
        ws,
        resolved_version_id,
        eval_num,
        &metrics_json,
        dsr_val,
        &json!(warnings),
        user_of(&id),
    )
    .await
    {
        Ok(eval) => {
            if let Err(e) = sqlx::query(
                "INSERT INTO runs (id, workspace_id, strategy_version_id, dataset_version_id, kind, status, params, metrics, counts_as_trial, strategy, dataset_id, finished_at) \
                 VALUES ($1, $2, $3, $4, 'holdout_evaluation', 'succeeded', $5, $6, true, $7, $8, now()) \
                 ON CONFLICT (id) DO NOTHING",
            )
            .bind(eval.id)
            .bind(ws)
            .bind(resolved_version_id)
            .bind(version.id)
            .bind(req.parameters.clone().unwrap_or(json!({})))
            .bind(&metrics_json)
            .bind(&strat_name)
            .bind(&version.checksum)
            .execute(&pool)
            .await
            {
                tracing::error!(error = %e, workspace_id = %ws, eval_id = %eval.id, "failed to record holdout evaluation run lineage");
            }

            to_json(200, &HoldoutEvaluationView::from(eval))
        }
        Err(e) => db_error(&e),
    }
}
