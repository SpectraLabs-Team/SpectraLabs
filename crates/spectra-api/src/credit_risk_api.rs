//! `/api/v1/risk/credit/*` (PR 1): Institutional Credit Risk Analytics API.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_risk::credit::{
    analyze_credit_portfolio, default_stress_scenarios, default_transition_matrix,
    illustrative_credit_portfolio, CreditFacility, CreditRiskConfig, CreditStressScenario,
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
pub struct CreditAnalyzeRequest {
    pub facilities: Vec<CreditFacility>,
    #[serde(default)]
    pub config: CreditRiskConfig,
    pub custom_scenarios: Option<Vec<CreditStressScenario>>,
}

#[derive(Debug, Deserialize)]
pub struct CreditStressRequest {
    pub facilities: Vec<CreditFacility>,
    #[serde(default)]
    pub config: CreditRiskConfig,
    pub scenarios: Option<Vec<CreditStressScenario>>,
}

#[derive(Debug, Serialize)]
pub struct SampleCreditResponse {
    pub data_origin: &'static str,
    pub note: &'static str,
    pub facilities: Vec<CreditFacility>,
}

/// `POST /api/v1/risk/credit/analyze`
pub async fn analyze(body: Result<Bytes, BytesRejection>) -> Response {
    let req: CreditAnalyzeRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.facilities.len() > 10_000 {
        return error_response(422, "Credit portfolio exceeds maximum of 10,000 facilities.");
    }
    match analyze_credit_portfolio(&req.facilities, &req.config, req.custom_scenarios.as_deref()) {
        Ok(analysis) => ok_json(&analysis),
        Err(e) => error_response(422, format!("Credit risk calculation failed: {e}")),
    }
}

/// `POST /api/v1/risk/credit/stress`
pub async fn stress(body: Result<Bytes, BytesRejection>) -> Response {
    let req: CreditStressRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.facilities.len() > 10_000 {
        return error_response(422, "Credit portfolio exceeds maximum of 10,000 facilities.");
    }
    let scenarios = req.scenarios.unwrap_or_else(default_stress_scenarios);
    match analyze_credit_portfolio(&req.facilities, &req.config, Some(&scenarios)) {
        Ok(analysis) => ok_json(&json!({
            "summary": analysis.summary,
            "stress_scenarios": analysis.stress_scenarios,
            "incomplete_facilities": analysis.incomplete_facilities,
            "warnings": analysis.warnings,
        })),
        Err(e) => error_response(422, format!("Credit stress test failed: {e}")),
    }
}

/// `GET /api/v1/risk/credit/sample`
pub async fn sample() -> Response {
    ok_json(
        &SampleCreditResponse {
            data_origin: "illustrative_sample",
            note: "Explicitly labeled illustrative corporate credit book for analytics exploration. Not live market or borrower data.",
            facilities: illustrative_credit_portfolio(),
        },
    )
}

/// `GET /api/v1/risk/credit/methodology`
pub async fn methodology() -> Response {
    ok_json(&json!({
        "module": "credit_risk",
        "title": "Institutional Credit Risk Methodology & Assumptions",
        "formulas": [
            {
                "metric": "Exposure at Default (EAD)",
                "formula": "EAD = Drawn + CCF × Undrawn (or observed EAD)",
                "notes": "Requires explicit EAD or drawn/undrawn + CCF; never fabricated when missing."
            },
            {
                "metric": "12-Month Expected Credit Loss (ECL_12m)",
                "formula": "ECL_12m = EAD × PD_12m × LGD",
                "notes": "IFRS 9 Stage 1 expected loss over a 12-month horizon."
            },
            {
                "metric": "Lifetime Expected Credit Loss (ECL_lifetime)",
                "formula": "ECL_lifetime = Σ_t DF_t × (PD_cum(t) - PD_cum(t-1)) × LGD × EAD",
                "notes": "Uses observed PD_lifetime if provided, otherwise constant hazard rate PD_cum(t) = 1 - (1 - PD_12m)^t."
            },
            {
                "metric": "Vasicek Unexpected Loss & Credit VaR",
                "formula": "CreditVaR(α) = EAD × LGD × Φ((Φ⁻¹(PD) + √R · Φ⁻¹(α)) / √(1 - R)); UL = CreditVaR(α) - ECL_12m",
                "notes": "Single-factor Gaussian copula (ASRF) with Basel corporate asset correlation R(PD) ∈ [0.12, 0.24]."
            },
            {
                "metric": "Rating Migration",
                "formula": "P(horizon) = T^horizon",
                "notes": "Time-homogeneous discrete Markov chain on 8x8 row-stochastic transition matrix."
            }
        ],
        "default_transition_matrix": default_transition_matrix(),
        "default_stress_scenarios": default_stress_scenarios(),
        "limitations": [
            "Vasicek ASRF assumes infinitely granular idiosyncratic risk; single-name concentration is tracked separately via Borrower HHI.",
            "Constant hazard-rate lifetime PD extrapolation does not capture point-in-time macroeconomic cyclicality unless explicit PD_lifetime is supplied.",
            "Does not constitute regulatory capital certification without jurisdiction-specific supervisory validation."
        ]
    }))
}
