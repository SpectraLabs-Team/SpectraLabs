//! Strategy Templates & 1-Click Cloner API (M48).
//!
//! Exposes the 5 battle-tested Indian F&O / Equity research baseline templates,
//! 1-click workspace cloning, immutable system-template protection (403 on edit/delete),
//! and the SEBI mandatory parameter customization gate.

use std::collections::HashMap;

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{Path, Query, State};
use axum::response::Response;
use axum::Extension;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value as JsonValue};
use spectra_engine::templates::{
    find_indian_template, indian_templates, validate_sebi_parameter_customization, IndianStrategyTemplate,
    SEBI_TEMPLATE_DISCLAIMER,
};
use uuid::Uuid;

use crate::jobs_api::context;
use crate::{error_response, json_response, AppState, Identity};

#[derive(Debug, Serialize)]
struct TemplateParamView {
    name: &'static str,
    label: &'static str,
    #[serde(rename = "type")]
    param_type: &'static str,
    min: f64,
    max: f64,
    step: f64,
    default_value: f64,
    unit: &'static str,
}

#[derive(Debug, Serialize)]
struct TemplateBenchmarkView {
    cagr_pct: f64,
    max_drawdown_pct: f64,
    sharpe: f64,
    dsr_prob: f64,
    overfitting_grade: &'static str,
    period: &'static str,
}

#[derive(Debug, Serialize)]
struct TemplateView {
    id: &'static str,
    slug: &'static str,
    name: &'static str,
    category: &'static str,
    universe: &'static str,
    description: &'static str,
    code: &'static str,
    default_params: HashMap<&'static str, f64>,
    parameter_schema: Vec<TemplateParamView>,
    benchmark_metrics: TemplateBenchmarkView,
    immutable: bool,
}

fn to_view(t: &IndianStrategyTemplate) -> TemplateView {
    let mut default_params = HashMap::new();
    let parameter_schema = t
        .params
        .iter()
        .map(|p| {
            default_params.insert(p.name, p.default_value);
            TemplateParamView {
                name: p.name,
                label: p.label,
                param_type: p.param_type,
                min: p.min,
                max: p.max,
                step: p.step,
                default_value: p.default_value,
                unit: p.unit,
            }
        })
        .collect();

    TemplateView {
        id: t.id,
        slug: t.slug,
        name: t.name,
        category: t.category,
        universe: t.universe,
        description: t.description,
        code: t.code,
        default_params,
        parameter_schema,
        benchmark_metrics: TemplateBenchmarkView {
            cagr_pct: t.benchmark.cagr_pct,
            max_drawdown_pct: t.benchmark.max_drawdown_pct,
            sharpe: t.benchmark.sharpe,
            dsr_prob: t.benchmark.dsr_prob,
            overfitting_grade: t.benchmark.overfitting_grade,
            period: t.benchmark.period,
        },
        immutable: true,
    }
}

#[derive(Debug, Deserialize)]
pub struct ListTemplatesQuery {
    pub category: Option<String>,
}

/// Lists the 5 battle-tested Indian strategy templates with optional category filter.
pub(crate) async fn list_strategy_templates(Query(q): Query<ListTemplatesQuery>) -> Response {
    let cat_filter = q.category.as_deref().map(|s| s.trim().to_ascii_lowercase());
    let templates: Vec<TemplateView> = indian_templates()
        .iter()
        .filter(|t| {
            cat_filter
                .as_deref()
                .is_none_or(|c| c.is_empty() || c == "all" || t.category.to_ascii_lowercase() == c)
        })
        .map(to_view)
        .collect();

    json_response(
        200,
        json!({
            "templates": templates,
            "count": templates.len(),
            "sebi_disclaimer": SEBI_TEMPLATE_DISCLAIMER,
        })
        .to_string(),
    )
}

/// Returns a single Indian strategy template by ID or slug.
pub(crate) async fn get_strategy_template(Path(id): Path<String>) -> Response {
    let Some(t) = find_indian_template(&id) else {
        return error_response(404, format!("Strategy template '{id}' not found."));
    };
    json_response(
        200,
        json!({
            "template": to_view(t),
            "sebi_disclaimer": SEBI_TEMPLATE_DISCLAIMER,
        })
        .to_string(),
    )
}

/// System templates are immutable and cannot be modified or deleted by any tenant.
pub(crate) async fn forbid_template_mutation(Path(id): Path<String>) -> Response {
    error_response(
        403,
        format!("System strategy template '{id}' is immutable. Clone it into your workspace to customize."),
    )
}

#[derive(Debug, Deserialize, Default)]
pub struct CloneTemplateRequest {
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub params: Option<HashMap<String, f64>>,
}

/// 1-Click Cloner: copies a system template into the caller's workspace as a new Strategy Version 1.
pub(crate) async fn clone_strategy_template(
    State(st): State<AppState>,
    Extension(identity): Extension<Identity>,
    Path(id): Path<String>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Some(tmpl) = find_indian_template(&id) else {
        return error_response(404, format!("Strategy template '{id}' not found."));
    };

    let req: CloneTemplateRequest = match body {
        Ok(b) if !b.is_empty() => match serde_json::from_slice(&b) {
            Ok(r) => r,
            Err(e) => return error_response(422, format!("Invalid clone request: {e}")),
        },
        _ => CloneTemplateRequest::default(),
    };

    let cloned_name = req
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map_or_else(|| format!("{} (Clone)", tmpl.name), ToString::to_string);

    let mut effective_params: HashMap<String, f64> = HashMap::new();
    for p in tmpl.params {
        effective_params.insert(p.name.to_string(), p.default_value);
    }
    if let Some(overrides) = req.params {
        for (k, v) in overrides {
            if effective_params.contains_key(&k) && v.is_finite() {
                effective_params.insert(k, v);
            }
        }
    }

    let param_pairs: Vec<(String, f64)> = effective_params.iter().map(|(k, v)| (k.clone(), *v)).collect();
    let customized_params = validate_sebi_parameter_customization(tmpl.id, &param_pairs).unwrap_or_default();

    // If database is connected, persist the cloned strategy into the caller's workspace.
    let mut persisted_strategy_id: Option<String> = None;
    if let Ok((pool, ws)) = context(&st, &identity) {
        let user_id = crate::risk_center_api::user_of(&identity);
        let params_json = JsonValue::Object(
            effective_params
                .iter()
                .filter_map(|(k, v)| {
                    serde_json::Number::from_f64(*v).map(|n| (k.clone(), JsonValue::Number(n)))
                })
                .collect(),
        );
        if let Ok(Some(strat)) = spectra_db::strategies::create(
            &pool,
            ws,
            &cloned_name,
            &format!("Cloned from {} — {}", tmpl.name, tmpl.description),
            user_id,
        )
        .await
        {
            persisted_strategy_id = Some(strat.id.to_string());
            let _ =
                spectra_db::strategies::save_draft(&pool, ws, strat.id, tmpl.code, &params_json, user_id, 0)
                    .await;
        }
    }

    let strategy_id = persisted_strategy_id.unwrap_or_else(|| Uuid::now_v7().to_string());

    json_response(
        201,
        json!({
            "strategy_id": strategy_id,
            "origin_template_id": tmpl.id,
            "name": cloned_name,
            "category": tmpl.category,
            "universe": tmpl.universe,
            "code": tmpl.code,
            "params": effective_params,
            "customized_params": customized_params,
            "sebi_customized": !customized_params.is_empty(),
            "sebi_disclaimer": SEBI_TEMPLATE_DISCLAIMER,
        })
        .to_string(),
    )
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VerifyCustomizationRequest {
    pub params: HashMap<String, f64>,
}

/// SEBI Mandatory Parameter Customization Gate (M48 Task 8).
pub(crate) async fn verify_template_customization(
    Path(id): Path<String>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let Ok(bytes) = body else {
        return error_response(400, "Could not read request body.");
    };
    let req: VerifyCustomizationRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Malformed JSON: {e}")),
    };
    let pairs: Vec<(String, f64)> = req.params.into_iter().collect();
    match validate_sebi_parameter_customization(&id, &pairs) {
        Ok(modified) => json_response(
            200,
            json!({
                "sebi_customized": true,
                "modified_params": modified,
                "sebi_disclaimer": SEBI_TEMPLATE_DISCLAIMER,
            })
            .to_string(),
        ),
        Err(msg) => error_response(422, msg),
    }
}
