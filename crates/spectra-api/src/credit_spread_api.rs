//! `/api/v1/risk/spread/*` & `/api/v1/risk/unified-overview` (PR 3):
//! Institutional Credit Spread Risk Analytics API & Unified Non-Double-Counting Overview.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_risk::counterparty::{
    analyze_counterparty_risk, illustrative_counterparty_book, CounterpartyRiskConfig,
};
use spectra_risk::credit::{analyze_credit_portfolio, illustrative_credit_portfolio, CreditRiskConfig};
use spectra_risk::credit_spread::{
    analyze_credit_spread_risk, default_spread_stress_scenarios, illustrative_spread_portfolio,
    CreditSpreadConfig, SpreadPosition, SpreadStressScenario,
};

use crate::{error_response, json_response};

fn ok_json<T: Serialize>(value: &T) -> Response {
    match serde_json::to_string(value) {
        Ok(s) => json_response(200, s),
        Err(e) => error_response(500, format!("Failed to serialize response: {e}")),
    }
}

#[allow(clippy::result_large_err)]
fn parse_body<T: serde::de::DeserializeOwned>(body: Result<Bytes, BytesRejection>) -> Result<T, Response> {
    let Ok(bytes) = body else {
        return Err(error_response(400, "Could not read the request body."));
    };
    serde_json::from_slice(&bytes).map_err(|e| error_response(422, format!("Invalid JSON payload: {e}")))
}

#[derive(Debug, Deserialize)]
pub struct SpreadAnalyzeRequest {
    pub positions: Vec<SpreadPosition>,
    #[serde(default)]
    pub config: CreditSpreadConfig,
    pub custom_scenarios: Option<Vec<SpreadStressScenario>>,
}

#[derive(Debug, Deserialize)]
pub struct SpreadStressRequest {
    pub positions: Vec<SpreadPosition>,
    #[serde(default)]
    pub config: CreditSpreadConfig,
    pub scenarios: Option<Vec<SpreadStressScenario>>,
}

#[derive(Debug, Serialize)]
pub struct SampleSpreadResponse {
    pub data_origin: &'static str,
    pub note: &'static str,
    pub positions: Vec<SpreadPosition>,
}

/// `POST /api/v1/risk/spread/analyze`
pub async fn analyze(body: Result<Bytes, BytesRejection>) -> Response {
    let req: SpreadAnalyzeRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.positions.len() > 10_000 {
        return error_response(422, "Spread portfolio exceeds maximum of 10,000 instruments.");
    }
    match analyze_credit_spread_risk(&req.positions, &req.config, req.custom_scenarios.as_deref()) {
        Ok(analysis) => ok_json(&analysis),
        Err(e) => error_response(422, format!("Credit spread calculation failed: {e}")),
    }
}

/// `POST /api/v1/risk/spread/stress`
pub async fn stress(body: Result<Bytes, BytesRejection>) -> Response {
    let req: SpreadStressRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.positions.len() > 10_000 {
        return error_response(422, "Spread portfolio exceeds maximum of 10,000 instruments.");
    }
    let scenarios = req.scenarios.unwrap_or_else(default_spread_stress_scenarios);
    match analyze_credit_spread_risk(&req.positions, &req.config, Some(&scenarios)) {
        Ok(analysis) => ok_json(&json!({
            "summary": analysis.summary,
            "shock_ladder": analysis.shock_ladder,
            "stress_scenarios": analysis.stress_scenarios,
            "incomplete_positions": analysis.incomplete_positions,
            "warnings": analysis.warnings,
        })),
        Err(e) => error_response(422, format!("Credit spread stress test failed: {e}")),
    }
}

/// `GET /api/v1/risk/spread/sample`
pub async fn sample() -> Response {
    ok_json(&SampleSpreadResponse {
        data_origin: "illustrative_sample",
        note: "Explicitly labeled illustrative corporate bond & credit-spread portfolio. Not live market quotes.",
        positions: illustrative_spread_portfolio(),
    })
}

/// `GET /api/v1/risk/spread/methodology`
pub async fn methodology() -> Response {
    ok_json(&json!({
        "module": "credit_spread_risk",
        "title": "Credit Spread Risk Methodology & Assumptions",
        "formulas": [
            {
                "metric": "CS01 (Credit Spread 01)",
                "formula": "CS01 = Market_Value × Spread_Duration × 0.0001",
                "notes": "Dollar mark-to-market loss for a +1 bps parallel OAS widening."
            },
            {
                "metric": "Convexity-Adjusted Spread MtM Impact",
                "formula": "ΔV = −CS01 × Δs_bps + 0.5 × Convexity × MV × (Δs_dec)²",
                "notes": "Captures non-linear convexity relief under large spread widening/tightening shocks."
            },
            {
                "metric": "Credit Spread VaR & CVaR",
                "formula": "VaR_α = Quantile_α(Σ CS01_i · Δs_i) × √horizon_days",
                "notes": "Uses historical OAS simulation when aligned histories (≥10 obs) are available; parametric OAS vol otherwise."
            }
        ],
        "default_stress_scenarios": default_spread_stress_scenarios(),
        "limitations": [
            "Assumes parallel or rating-tiered OAS shifts without issuer-specific basis curve twists.",
            "Does not double-count jump-to-default ECL (PR 1) or OTC replacement exposure (PR 2)."
        ]
    }))
}

/// `GET /api/v1/risk/unified-overview`
/// Reconciles Credit Risk (PR 1), Counterparty Credit Risk (PR 2), and Credit Spread Risk (PR 3)
/// into a non-double-counting institutional summary.
pub async fn unified_overview() -> Response {
    let credit = match analyze_credit_portfolio(
        &illustrative_credit_portfolio(),
        &CreditRiskConfig::default(),
        None,
    ) {
        Ok(c) => c,
        Err(e) => return error_response(500, format!("Credit overview failed: {e}")),
    };
    let ccr = match analyze_counterparty_risk(
        &illustrative_counterparty_book(),
        &CounterpartyRiskConfig { simulations: 500, ..CounterpartyRiskConfig::default() },
        None,
    ) {
        Ok(c) => c,
        Err(e) => return error_response(500, format!("Counterparty overview failed: {e}")),
    };
    let spread = match analyze_credit_spread_risk(
        &illustrative_spread_portfolio(),
        &CreditSpreadConfig::default(),
        None,
    ) {
        Ok(s) => s,
        Err(e) => return error_response(500, format!("Spread overview failed: {e}")),
    };

    ok_json(&json!({
        "data_origin": "illustrative_sample",
        "no_double_counting_boundary": "Credit Risk measures loan/facility jump-to-default (EAD, ECL, Vasicek UL); Counterparty Risk measures OTC derivative replacement & future netting-set exposure (RC, EPE, PFE); Credit Spread Risk measures mark-to-market bond OAS sensitivity (CS01, Spread VaR/CVaR). Exposures and losses are reported in orthogonal risk buckets and never summed across overlapping books.",
        "credit_risk": {
            "total_ead": credit.summary.total_ead,
            "ecl_12m": credit.summary.total_ecl_12m,
            "ecl_lifetime": credit.summary.total_ecl_lifetime,
            "ul_vasicek": credit.summary.total_ul_vasicek,
            "borrower_hhi": credit.concentration.borrower_hhi,
        },
        "counterparty_risk": {
            "net_replacement_cost": ccr.summary.total_replacement_cost,
            "aggregate_epe": ccr.summary.aggregate_epe,
            "wwr_adjusted_epe": ccr.summary.wwr_adjusted_epe,
            "peak_pfe": ccr.summary.aggregate_peak_pfe,
            "netting_benefit_pct": ccr.summary.netting_benefit_pct,
        },
        "credit_spread_risk": {
            "total_market_value": spread.summary.total_market_value,
            "total_cs01": spread.summary.total_cs01,
            "weighted_avg_oas_bps": spread.summary.weighted_avg_oas_bps,
            "spread_var": spread.summary.spread_var,
            "spread_cvar": spread.summary.spread_cvar,
        }
    }))
}
