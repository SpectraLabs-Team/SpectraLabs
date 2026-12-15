//! `/api/v1/risk/counterparty/*` (PR 2): Institutional Counterparty Credit Risk (CCR) API.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_risk::counterparty::{
    analyze_counterparty_risk, default_ccr_stress_scenarios, illustrative_counterparty_book,
    CcrStressScenario, CounterpartyRiskConfig, CounterpartyTrade,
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
pub struct CounterpartyAnalyzeRequest {
    pub trades: Vec<CounterpartyTrade>,
    #[serde(default)]
    pub config: CounterpartyRiskConfig,
    pub custom_scenarios: Option<Vec<CcrStressScenario>>,
}

#[derive(Debug, Deserialize)]
pub struct CounterpartyStressRequest {
    pub trades: Vec<CounterpartyTrade>,
    #[serde(default)]
    pub config: CounterpartyRiskConfig,
    pub scenarios: Option<Vec<CcrStressScenario>>,
}

#[derive(Debug, Serialize)]
pub struct SampleCounterpartyResponse {
    pub data_origin: &'static str,
    pub note: &'static str,
    pub trades: Vec<CounterpartyTrade>,
}

/// `POST /api/v1/risk/counterparty/analyze`
pub async fn analyze(body: Result<Bytes, BytesRejection>) -> Response {
    let req: CounterpartyAnalyzeRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.trades.len() > 5_000 {
        return error_response(422, "Counterparty trade book exceeds maximum of 5,000 trades.");
    }
    match analyze_counterparty_risk(&req.trades, &req.config, req.custom_scenarios.as_deref()) {
        Ok(analysis) => ok_json(&analysis),
        Err(e) => error_response(422, format!("Counterparty risk calculation failed: {e}")),
    }
}

/// `POST /api/v1/risk/counterparty/stress`
pub async fn stress(body: Result<Bytes, BytesRejection>) -> Response {
    let req: CounterpartyStressRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.trades.len() > 5_000 {
        return error_response(422, "Counterparty trade book exceeds maximum of 5,000 trades.");
    }
    let scenarios = req.scenarios.unwrap_or_else(default_ccr_stress_scenarios);
    match analyze_counterparty_risk(&req.trades, &req.config, Some(&scenarios)) {
        Ok(analysis) => ok_json(&json!({
            "summary": analysis.summary,
            "stress_scenarios": analysis.stress_scenarios,
            "incomplete_trades": analysis.incomplete_trades,
            "warnings": analysis.warnings,
        })),
        Err(e) => error_response(422, format!("Counterparty stress test failed: {e}")),
    }
}

/// `GET /api/v1/risk/counterparty/sample`
pub async fn sample() -> Response {
    ok_json(&SampleCounterpartyResponse {
        data_origin: "illustrative_sample",
        note: "Explicitly labeled illustrative OTC derivatives book for Counterparty Credit Risk exploration. Not live market or counterparty data.",
        trades: illustrative_counterparty_book(),
    })
}

/// `GET /api/v1/risk/counterparty/methodology`
pub async fn methodology() -> Response {
    ok_json(&json!({
        "module": "counterparty_credit_risk",
        "title": "Counterparty Credit Risk (CCR) Methodology & Assumptions",
        "formulas": [
            {
                "metric": "Replacement Cost (RC)",
                "formula": "RC = max(Net_MtM - Collateral, 0)",
                "notes": "Current Exposure net of ISDA close-out netting and CSA collateral."
            },
            {
                "metric": "Expected Exposure EE(t) & EPE",
                "formula": "EE(t) = E[max(V(t), 0)]; EPE = (1/T) ∫ EE(t) dt",
                "notes": "Monte Carlo exposure diffusion across netting sets; Effective EPE uses non-decreasing Effective EE(t)."
            },
            {
                "metric": "Potential Future Exposure PFE(t)",
                "formula": "PFE_α(t) = Quantile_α(max(V(t), 0))",
                "notes": "High-quantile future credit exposure (e.g. 95% or 99%) over the 5Y horizon."
            },
            {
                "metric": "Expected Negative Exposure ENE(t)",
                "formula": "ENE(t) = E[min(V(t), 0)]",
                "notes": "Expected liability to the counterparty under bilateral netting."
            },
            {
                "metric": "Wrong-Way Risk (WWR)",
                "formula": "EPE_WWR = EPE × (1 + 0.45 · ρ · Φ⁻¹(0.95))",
                "notes": "Penalizes positive correlation ρ between counterparty default risk and exposure."
            }
        ],
        "default_stress_scenarios": default_ccr_stress_scenarios(),
        "limitations": [
            "OTC diffusion uses a single-factor + idiosyncratic Brownian-bridge approximation rather than full multi-currency HJM/Black-Scholes pathwise repricing.",
            "Collateral modeling approximates Margin Period of Risk (MPOR) leakage and does not replace legal CSA dispute workflows."
        ]
    }))
}
