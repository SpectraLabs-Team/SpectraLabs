//! Request and response DTOs for the Optimization Lab API.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateSweepRequest {
    pub dataset_version_id: Uuid,
    #[serde(default)]
    pub strategy_version_id: Option<Uuid>,
    #[serde(default)]
    pub experiment_id: Option<Uuid>,
    #[serde(default)]
    pub strategy: Option<String>,
    #[serde(default)]
    pub dsl_code: Option<String>,
    pub param_grid: serde_json::Value,
    #[serde(default = "default_method")]
    pub method: String,
    #[serde(default)]
    pub max_trials: Option<usize>,
    #[serde(default)]
    pub seed: Option<u64>,
    #[serde(default = "default_objective")]
    pub objective: String,
}

fn default_method() -> String {
    "grid".to_string()
}

fn default_objective() -> String {
    "sharpe".to_string()
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CreateWalkForwardRequest {
    pub dataset_version_id: Uuid,
    #[serde(default)]
    pub strategy_version_id: Option<Uuid>,
    #[serde(default)]
    pub strategy: Option<String>,
    #[serde(default)]
    pub dsl_code: Option<String>,
    pub mode: String,
    pub train_size: usize,
    pub test_size: usize,
    #[serde(default)]
    pub step_size: Option<usize>,
    #[serde(default)]
    pub embargo: Option<usize>,
    pub param_grid: serde_json::Value,
    pub objective: String,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ComputeOverfittingRequest {
    pub returns_matrix: Vec<Vec<f64>>,
    #[serde(default)]
    pub benchmark_sharpe: Option<f64>,
    #[serde(default = "default_confidence")]
    pub confidence: f64,
    #[serde(default)]
    pub m_eff_override: Option<usize>,
}

fn default_confidence() -> f64 {
    0.95
}

#[derive(Debug, Serialize, ToSchema)]
pub struct OverfittingResponse {
    pub psr: f64,
    pub dsr: f64,
    pub min_trl: f64,
    pub pbo: f64,
    /// False when the value is not defined for this input (the number above is then 0 and
    /// means nothing). M26 task 5: previously an undefined value was reported as 0.
    pub psr_defined: bool,
    pub dsr_defined: bool,
    pub min_trl_defined: bool,
    pub pbo_defined: bool,
    pub expected_max_sharpe: f64,
    pub sharpe_variance: f64,
    pub best_sharpe: f64,
    pub num_trials: usize,
    pub num_observations: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dsr_autocorr: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub n_eff: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub m_eff: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dsr_m_eff: Option<f64>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SealHoldoutRequest {
    pub name: String,
    pub dataset_version_id: Uuid,
    pub budget: i32,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct EvaluateHoldoutRequest {
    #[serde(default)]
    pub strategy_version_id: Option<Uuid>,
    #[serde(default)]
    pub strategy: Option<String>,
    #[serde(default)]
    pub dsl_code: Option<String>,
    #[serde(default)]
    pub parameters: Option<serde_json::Value>,
}
