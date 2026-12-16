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
    CreditSpreadAnalysis, CreditSpreadConfig, CreditSpreadSummary, HistoricalSpreadPoint,
    HistoricalSpreadStats, IncompleteSpreadPosition, SpreadGroupSummary, SpreadPosition,
    SpreadPositionResult, SpreadShockLadderPoint, SpreadStressResult, SpreadStressScenario,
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpreadPositionDto {
    pub instrument_id: String,
    pub issuer: String,
    pub sector: String,
    pub rating: String,
    pub market_value: Option<f64>,
    pub notional: Option<f64>,
    pub current_oas_bps: Option<f64>,
    pub spread_duration: Option<f64>,
    pub maturity_years: Option<f64>,
    pub spread_convexity: Option<f64>,
    #[serde(default)]
    pub historical_oas_bps: Vec<f64>,
    #[serde(default = "default_origin")]
    pub data_origin: String,
}

fn default_origin() -> String {
    "user_input".to_string()
}

impl From<SpreadPositionDto> for SpreadPosition {
    fn from(d: SpreadPositionDto) -> Self {
        Self {
            instrument_id: d.instrument_id,
            issuer: d.issuer,
            sector: d.sector,
            rating: d.rating,
            market_value: d.market_value,
            notional: d.notional,
            current_oas_bps: d.current_oas_bps,
            spread_duration: d.spread_duration,
            maturity_years: d.maturity_years,
            spread_convexity: d.spread_convexity,
            historical_oas_bps: d.historical_oas_bps,
            data_origin: d.data_origin,
        }
    }
}

impl From<SpreadPosition> for SpreadPositionDto {
    fn from(p: SpreadPosition) -> Self {
        Self {
            instrument_id: p.instrument_id,
            issuer: p.issuer,
            sector: p.sector,
            rating: p.rating,
            market_value: p.market_value,
            notional: p.notional,
            current_oas_bps: p.current_oas_bps,
            spread_duration: p.spread_duration,
            maturity_years: p.maturity_years,
            spread_convexity: p.spread_convexity,
            historical_oas_bps: p.historical_oas_bps,
            data_origin: p.data_origin,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreditSpreadConfigDto {
    #[serde(default = "default_conf")]
    pub confidence: f64,
    #[serde(default = "default_horizon_days")]
    pub horizon_days: f64,
}

fn default_conf() -> f64 {
    0.99
}
fn default_horizon_days() -> f64 {
    10.0
}

impl Default for CreditSpreadConfigDto {
    fn default() -> Self {
        Self { confidence: default_conf(), horizon_days: default_horizon_days() }
    }
}

impl From<CreditSpreadConfigDto> for CreditSpreadConfig {
    fn from(d: CreditSpreadConfigDto) -> Self {
        Self { confidence: d.confidence, horizon_days: d.horizon_days }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpreadStressScenarioDto {
    pub id: String,
    pub name: String,
    pub description: String,
    pub ig_shock_bps: f64,
    pub hy_shock_bps: f64,
    pub target_sector: Option<String>,
}

impl From<SpreadStressScenarioDto> for SpreadStressScenario {
    fn from(d: SpreadStressScenarioDto) -> Self {
        Self {
            id: d.id,
            name: d.name,
            description: d.description,
            ig_shock_bps: d.ig_shock_bps,
            hy_shock_bps: d.hy_shock_bps,
            target_sector: d.target_sector,
        }
    }
}

impl From<SpreadStressScenario> for SpreadStressScenarioDto {
    fn from(s: SpreadStressScenario) -> Self {
        Self {
            id: s.id,
            name: s.name,
            description: s.description,
            ig_shock_bps: s.ig_shock_bps,
            hy_shock_bps: s.hy_shock_bps,
            target_sector: s.target_sector,
        }
    }
}

fn summary_json(s: &CreditSpreadSummary) -> serde_json::Value {
    json!({
        "instrument_count": s.instrument_count,
        "incomplete_count": s.incomplete_count,
        "completeness_ratio": s.completeness_ratio,
        "total_market_value": s.total_market_value,
        "total_cs01": s.total_cs01,
        "weighted_avg_oas_bps": s.weighted_avg_oas_bps,
        "weighted_avg_spread_duration": s.weighted_avg_spread_duration,
        "spread_var": s.spread_var,
        "spread_cvar": s.spread_cvar,
        "confidence": s.confidence,
        "horizon_days": s.horizon_days,
        "mtm_impact_plus_100bps": s.mtm_impact_plus_100bps,
        "mtm_impact_minus_50bps": s.mtm_impact_minus_50bps,
    })
}

fn pos_json(p: &SpreadPositionResult) -> serde_json::Value {
    json!({
        "instrument_id": p.instrument_id,
        "issuer": p.issuer,
        "sector": p.sector,
        "rating": p.rating,
        "market_value": p.market_value,
        "current_oas_bps": p.current_oas_bps,
        "spread_duration": p.spread_duration,
        "spread_duration_source": p.spread_duration_source,
        "spread_convexity": p.spread_convexity,
        "cs01": p.cs01,
        "daily_spread_vol_bps": p.daily_spread_vol_bps,
        "historical_percentile": p.historical_percentile,
        "spread_var": p.spread_var,
        "spread_cvar": p.spread_cvar,
        "var_method": p.var_method,
        "cs01_share": p.cs01_share,
        "data_origin": p.data_origin,
    })
}

fn incomplete_json(i: &IncompleteSpreadPosition) -> serde_json::Value {
    json!({
        "instrument_id": i.instrument_id,
        "issuer": i.issuer,
        "missing_or_invalid_fields": i.missing_or_invalid_fields,
    })
}

fn group_json(g: &SpreadGroupSummary) -> serde_json::Value {
    json!({
        "key": g.key,
        "instrument_count": g.instrument_count,
        "market_value": g.market_value,
        "weighted_oas_bps": g.weighted_oas_bps,
        "weighted_spread_duration": g.weighted_spread_duration,
        "total_cs01": g.total_cs01,
        "cs01_share": g.cs01_share,
        "spread_var": g.spread_var,
    })
}

fn ladder_json(l: &SpreadShockLadderPoint) -> serde_json::Value {
    json!({
        "shock_bps": l.shock_bps,
        "linear_mtm_impact": l.linear_mtm_impact,
        "convexity_adjusted_mtm_impact": l.convexity_adjusted_mtm_impact,
        "pct_of_market_value": l.pct_of_market_value,
    })
}

fn stress_json(s: &SpreadStressResult) -> serde_json::Value {
    json!({
        "scenario": SpreadStressScenarioDto::from(s.scenario.clone()),
        "mtm_impact": s.mtm_impact,
        "pct_of_market_value": s.pct_of_market_value,
        "stressed_portfolio_oas_bps": s.stressed_portfolio_oas_bps,
        "impacted_instruments": s.impacted_instruments,
    })
}

fn hist_point_json(p: &HistoricalSpreadPoint) -> serde_json::Value {
    json!({
        "day_index": p.day_index,
        "portfolio_weighted_oas_bps": p.portfolio_weighted_oas_bps,
        "daily_change_bps": p.daily_change_bps,
    })
}

fn historical_json(h: &HistoricalSpreadStats) -> serde_json::Value {
    json!({
        "observation_days": h.observation_days,
        "mean_daily_change_bps": h.mean_daily_change_bps,
        "std_daily_change_bps": h.std_daily_change_bps,
        "p95_widening_bps": h.p95_widening_bps,
        "p99_widening_bps": h.p99_widening_bps,
        "p05_tightening_bps": h.p05_tightening_bps,
        "widening_days_share": h.widening_days_share,
        "series": h.series.iter().map(hist_point_json).collect::<Vec<_>>(),
    })
}

fn spread_analysis_json(a: &CreditSpreadAnalysis) -> serde_json::Value {
    json!({
        "summary": summary_json(&a.summary),
        "positions": a.positions.iter().map(pos_json).collect::<Vec<_>>(),
        "incomplete_positions": a.incomplete_positions.iter().map(incomplete_json).collect::<Vec<_>>(),
        "by_rating": a.by_rating.iter().map(group_json).collect::<Vec<_>>(),
        "by_sector": a.by_sector.iter().map(group_json).collect::<Vec<_>>(),
        "shock_ladder": a.shock_ladder.iter().map(ladder_json).collect::<Vec<_>>(),
        "stress_scenarios": a.stress_scenarios.iter().map(stress_json).collect::<Vec<_>>(),
        "historical": a.historical.as_ref().map(historical_json),
        "warnings": a.warnings,
        "model_assumptions": a.model_assumptions,
    })
}

#[derive(Debug, Deserialize)]
pub struct SpreadAnalyzeRequest {
    pub positions: Vec<SpreadPositionDto>,
    #[serde(default)]
    pub config: CreditSpreadConfigDto,
    pub custom_scenarios: Option<Vec<SpreadStressScenarioDto>>,
}

#[derive(Debug, Deserialize)]
pub struct SpreadStressRequest {
    pub positions: Vec<SpreadPositionDto>,
    #[serde(default)]
    pub config: CreditSpreadConfigDto,
    pub scenarios: Option<Vec<SpreadStressScenarioDto>>,
}

#[derive(Debug, Serialize)]
pub struct SampleSpreadResponse {
    pub data_origin: &'static str,
    pub note: &'static str,
    pub positions: Vec<SpreadPositionDto>,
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
    let positions: Vec<SpreadPosition> = req.positions.into_iter().map(Into::into).collect();
    let cfg: CreditSpreadConfig = req.config.into();
    let custom: Option<Vec<SpreadStressScenario>> =
        req.custom_scenarios.map(|v| v.into_iter().map(Into::into).collect());
    match analyze_credit_spread_risk(&positions, &cfg, custom.as_deref()) {
        Ok(analysis) => ok_json(&spread_analysis_json(&analysis)),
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
    let positions: Vec<SpreadPosition> = req.positions.into_iter().map(Into::into).collect();
    let cfg: CreditSpreadConfig = req.config.into();
    let scenarios: Vec<SpreadStressScenario> = req
        .scenarios
        .map(|v| v.into_iter().map(Into::into).collect())
        .unwrap_or_else(default_spread_stress_scenarios);
    match analyze_credit_spread_risk(&positions, &cfg, Some(&scenarios)) {
        Ok(analysis) => ok_json(&json!({
            "summary": summary_json(&analysis.summary),
            "shock_ladder": analysis.shock_ladder.iter().map(ladder_json).collect::<Vec<_>>(),
            "stress_scenarios": analysis.stress_scenarios.iter().map(stress_json).collect::<Vec<_>>(),
            "incomplete_positions": analysis.incomplete_positions.iter().map(incomplete_json).collect::<Vec<_>>(),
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
        positions: illustrative_spread_portfolio().into_iter().map(Into::into).collect(),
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
        "default_stress_scenarios": default_spread_stress_scenarios().into_iter().map(SpreadStressScenarioDto::from).collect::<Vec<_>>(),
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
