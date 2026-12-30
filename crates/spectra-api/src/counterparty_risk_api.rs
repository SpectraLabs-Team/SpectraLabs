//! `/api/v1/risk/counterparty/*` (PR 2): Institutional Counterparty Credit Risk (CCR) API.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_risk::counterparty::{
    analyze_counterparty_risk, default_ccr_stress_scenarios, illustrative_counterparty_book, CcrStressResult,
    CcrStressScenario, CollateralAgreement, CounterpartyPortfolioSummary, CounterpartyRiskAnalysis,
    CounterpartyRiskConfig, CounterpartySummaryRow, CounterpartyTrade, DerivativeInstrument,
    ExposureProfilePoint, IncompleteTrade,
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

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DerivativeInstrumentDto {
    InterestRateSwap,
    FxForward,
    EquitySwap,
    CreditDefaultSwap,
    CommoditySwap,
}

impl From<DerivativeInstrumentDto> for DerivativeInstrument {
    fn from(v: DerivativeInstrumentDto) -> Self {
        match v {
            DerivativeInstrumentDto::InterestRateSwap => Self::InterestRateSwap,
            DerivativeInstrumentDto::FxForward => Self::FxForward,
            DerivativeInstrumentDto::EquitySwap => Self::EquitySwap,
            DerivativeInstrumentDto::CreditDefaultSwap => Self::CreditDefaultSwap,
            DerivativeInstrumentDto::CommoditySwap => Self::CommoditySwap,
        }
    }
}

impl From<DerivativeInstrument> for DerivativeInstrumentDto {
    fn from(v: DerivativeInstrument) -> Self {
        match v {
            DerivativeInstrument::InterestRateSwap => Self::InterestRateSwap,
            DerivativeInstrument::FxForward => Self::FxForward,
            DerivativeInstrument::EquitySwap => Self::EquitySwap,
            DerivativeInstrument::CreditDefaultSwap => Self::CreditDefaultSwap,
            DerivativeInstrument::CommoditySwap => Self::CommoditySwap,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CollateralAgreementDto {
    pub netting_enabled: bool,
    pub posted_collateral: f64,
    pub csa_threshold: f64,
    pub mta: f64,
    pub independent_amount: f64,
    pub mpor_days: u32,
}

impl From<CollateralAgreementDto> for CollateralAgreement {
    fn from(d: CollateralAgreementDto) -> Self {
        Self {
            netting_enabled: d.netting_enabled,
            posted_collateral: d.posted_collateral,
            csa_threshold: d.csa_threshold,
            mta: d.mta,
            independent_amount: d.independent_amount,
            mpor_days: d.mpor_days,
        }
    }
}

impl From<CollateralAgreement> for CollateralAgreementDto {
    fn from(c: CollateralAgreement) -> Self {
        Self {
            netting_enabled: c.netting_enabled,
            posted_collateral: c.posted_collateral,
            csa_threshold: c.csa_threshold,
            mta: c.mta,
            independent_amount: c.independent_amount,
            mpor_days: c.mpor_days,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CounterpartyTradeDto {
    pub trade_id: String,
    pub counterparty_id: String,
    pub counterparty_name: String,
    pub sector: String,
    pub rating: String,
    pub netting_set_id: String,
    pub instrument_type: DerivativeInstrumentDto,
    pub notional: Option<f64>,
    pub mtm: Option<f64>,
    pub annualized_volatility: Option<f64>,
    pub maturity_years: Option<f64>,
    pub counterparty_pd_12m: Option<f64>,
    pub counterparty_lgd: Option<f64>,
    #[serde(default)]
    pub wrong_way_correlation: f64,
    #[serde(default)]
    pub collateral: CollateralAgreementDto,
    #[serde(default = "default_origin")]
    pub data_origin: String,
}

fn default_origin() -> String {
    "user_input".to_string()
}

impl From<CounterpartyTradeDto> for CounterpartyTrade {
    fn from(d: CounterpartyTradeDto) -> Self {
        Self {
            trade_id: d.trade_id,
            counterparty_id: d.counterparty_id,
            counterparty_name: d.counterparty_name,
            sector: d.sector,
            rating: d.rating,
            netting_set_id: d.netting_set_id,
            instrument_type: d.instrument_type.into(),
            notional: d.notional,
            mtm: d.mtm,
            annualized_volatility: d.annualized_volatility,
            maturity_years: d.maturity_years,
            counterparty_pd_12m: d.counterparty_pd_12m,
            counterparty_lgd: d.counterparty_lgd,
            wrong_way_correlation: d.wrong_way_correlation,
            collateral: d.collateral.into(),
            data_origin: d.data_origin,
        }
    }
}

impl From<CounterpartyTrade> for CounterpartyTradeDto {
    fn from(t: CounterpartyTrade) -> Self {
        Self {
            trade_id: t.trade_id,
            counterparty_id: t.counterparty_id,
            counterparty_name: t.counterparty_name,
            sector: t.sector,
            rating: t.rating,
            netting_set_id: t.netting_set_id,
            instrument_type: t.instrument_type.into(),
            notional: t.notional,
            mtm: t.mtm,
            annualized_volatility: t.annualized_volatility,
            maturity_years: t.maturity_years,
            counterparty_pd_12m: t.counterparty_pd_12m,
            counterparty_lgd: t.counterparty_lgd,
            wrong_way_correlation: t.wrong_way_correlation,
            collateral: t.collateral.into(),
            data_origin: t.data_origin,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct CounterpartyRiskConfigDto {
    #[serde(default = "default_pfe_conf")]
    pub pfe_confidence: f64,
    #[serde(default = "default_horizon")]
    pub horizon_years: f64,
    #[serde(default = "default_paths")]
    pub simulations: usize,
    #[serde(default = "default_seed")]
    pub seed: u64,
}

fn default_pfe_conf() -> f64 {
    0.99
}
fn default_horizon() -> f64 {
    5.0
}
fn default_paths() -> usize {
    2000
}
fn default_seed() -> u64 {
    42
}

impl Default for CounterpartyRiskConfigDto {
    fn default() -> Self {
        Self {
            pfe_confidence: default_pfe_conf(),
            horizon_years: default_horizon(),
            simulations: default_paths(),
            seed: default_seed(),
        }
    }
}

impl From<CounterpartyRiskConfigDto> for CounterpartyRiskConfig {
    fn from(d: CounterpartyRiskConfigDto) -> Self {
        Self {
            pfe_confidence: d.pfe_confidence,
            horizon_years: d.horizon_years,
            simulations: d.simulations,
            seed: d.seed,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CcrStressScenarioDto {
    pub id: String,
    pub name: String,
    pub description: String,
    pub volatility_multiplier: f64,
    pub collateral_haircut: f64,
    pub mpor_addon_days: u32,
    pub wwr_correlation_addon: f64,
}

impl From<CcrStressScenarioDto> for CcrStressScenario {
    fn from(d: CcrStressScenarioDto) -> Self {
        Self {
            id: d.id,
            name: d.name,
            description: d.description,
            volatility_multiplier: d.volatility_multiplier,
            collateral_haircut: d.collateral_haircut,
            mpor_addon_days: d.mpor_addon_days,
            wwr_correlation_addon: d.wwr_correlation_addon,
        }
    }
}

impl From<CcrStressScenario> for CcrStressScenarioDto {
    fn from(s: CcrStressScenario) -> Self {
        Self {
            id: s.id,
            name: s.name,
            description: s.description,
            volatility_multiplier: s.volatility_multiplier,
            collateral_haircut: s.collateral_haircut,
            mpor_addon_days: s.mpor_addon_days,
            wwr_correlation_addon: s.wwr_correlation_addon,
        }
    }
}

fn summary_json(s: &CounterpartyPortfolioSummary) -> serde_json::Value {
    json!({
        "trade_count": s.trade_count,
        "incomplete_count": s.incomplete_count,
        "completeness_ratio": s.completeness_ratio,
        "counterparty_count": s.counterparty_count,
        "netting_set_count": s.netting_set_count,
        "total_notional": s.total_notional,
        "gross_current_exposure": s.gross_current_exposure,
        "netted_current_exposure": s.netted_current_exposure,
        "total_replacement_cost": s.total_replacement_cost,
        "total_posted_collateral": s.total_posted_collateral,
        "aggregate_epe": s.aggregate_epe,
        "aggregate_effective_epe": s.aggregate_effective_epe,
        "aggregate_peak_pfe": s.aggregate_peak_pfe,
        "aggregate_ene": s.aggregate_ene,
        "netting_benefit_pct": s.netting_benefit_pct,
        "collateral_coverage_pct": s.collateral_coverage_pct,
        "wwr_adjusted_epe": s.wwr_adjusted_epe,
        "wwr_uplift_pct": s.wwr_uplift_pct,
        "counterparty_hhi": s.counterparty_hhi,
        "top_1_counterparty_share": s.top_1_counterparty_share,
        "pfe_confidence": s.pfe_confidence,
    })
}

fn profile_json(p: &ExposureProfilePoint) -> serde_json::Value {
    json!({
        "time_years": p.time_years,
        "label": p.label,
        "ee": p.ee,
        "effective_ee": p.effective_ee,
        "pfe_95": p.pfe_95,
        "pfe_primary": p.pfe_primary,
        "ene": p.ene,
        "gross_ee": p.gross_ee,
    })
}

fn cp_row_json(r: &CounterpartySummaryRow) -> serde_json::Value {
    json!({
        "counterparty_id": r.counterparty_id,
        "counterparty_name": r.counterparty_name,
        "sector": r.sector,
        "rating": r.rating,
        "trade_count": r.trade_count,
        "netting_set_count": r.netting_set_count,
        "total_notional": r.total_notional,
        "gross_mtm": r.gross_mtm,
        "current_exposure_gross": r.current_exposure_gross,
        "current_exposure_netted": r.current_exposure_netted,
        "replacement_cost": r.replacement_cost,
        "posted_collateral": r.posted_collateral,
        "epe": r.epe,
        "effective_epe": r.effective_epe,
        "peak_pfe": r.peak_pfe,
        "ene": r.ene,
        "netting_benefit_pct": r.netting_benefit_pct,
        "wwr_adjusted_epe": r.wwr_adjusted_epe,
        "wwr_uplift_pct": r.wwr_uplift_pct,
        "estimated_cva": r.estimated_cva,
        "epe_share": r.epe_share,
    })
}

fn incomplete_json(i: &IncompleteTrade) -> serde_json::Value {
    json!({
        "trade_id": i.trade_id,
        "counterparty_name": i.counterparty_name,
        "missing_or_invalid_fields": i.missing_or_invalid_fields,
    })
}

fn stress_json(s: &CcrStressResult) -> serde_json::Value {
    json!({
        "scenario": CcrStressScenarioDto::from(s.scenario.clone()),
        "baseline_rc": s.baseline_rc,
        "stressed_rc": s.stressed_rc,
        "baseline_epe": s.baseline_epe,
        "stressed_epe": s.stressed_epe,
        "epe_pct_change": s.epe_pct_change,
        "baseline_peak_pfe": s.baseline_peak_pfe,
        "stressed_peak_pfe": s.stressed_peak_pfe,
        "stressed_wwr_epe": s.stressed_wwr_epe,
    })
}

pub(crate) fn ccr_analysis_json(a: &CounterpartyRiskAnalysis) -> serde_json::Value {
    json!({
        "summary": summary_json(&a.summary),
        "exposure_profile": a.exposure_profile.iter().map(profile_json).collect::<Vec<_>>(),
        "counterparties": a.counterparties.iter().map(cp_row_json).collect::<Vec<_>>(),
        "incomplete_trades": a.incomplete_trades.iter().map(incomplete_json).collect::<Vec<_>>(),
        "stress_scenarios": a.stress_scenarios.iter().map(stress_json).collect::<Vec<_>>(),
        "wwr_sensitivity_curve": a.wwr_sensitivity_curve.iter().map(|p| json!({
            "rho": p.rho,
            "wwr_epe": p.wwr_epe,
            "uplift_pct": p.uplift_pct,
        })).collect::<Vec<_>>(),
        "warnings": a.warnings,
        "model_assumptions": a.model_assumptions,
    })
}

#[derive(Debug, Deserialize)]
pub struct CounterpartyAnalyzeRequest {
    pub trades: Vec<CounterpartyTradeDto>,
    #[serde(default)]
    pub config: CounterpartyRiskConfigDto,
    pub custom_scenarios: Option<Vec<CcrStressScenarioDto>>,
}

#[derive(Debug, Deserialize)]
pub struct CounterpartyStressRequest {
    pub trades: Vec<CounterpartyTradeDto>,
    #[serde(default)]
    pub config: CounterpartyRiskConfigDto,
    pub scenarios: Option<Vec<CcrStressScenarioDto>>,
}

#[derive(Debug, Serialize)]
pub struct SampleCounterpartyResponse {
    pub data_origin: &'static str,
    pub note: &'static str,
    pub trades: Vec<CounterpartyTradeDto>,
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
    let trades: Vec<CounterpartyTrade> = req.trades.into_iter().map(Into::into).collect();
    let cfg: CounterpartyRiskConfig = req.config.into();
    let custom: Option<Vec<CcrStressScenario>> =
        req.custom_scenarios.map(|v| v.into_iter().map(Into::into).collect());
    match analyze_counterparty_risk(&trades, &cfg, custom.as_deref()) {
        Ok(analysis) => ok_json(&ccr_analysis_json(&analysis)),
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
    let trades: Vec<CounterpartyTrade> = req.trades.into_iter().map(Into::into).collect();
    let cfg: CounterpartyRiskConfig = req.config.into();
    let scenarios: Vec<CcrStressScenario> =
        req.scenarios.map_or_else(default_ccr_stress_scenarios, |v| v.into_iter().map(Into::into).collect());
    match analyze_counterparty_risk(&trades, &cfg, Some(&scenarios)) {
        Ok(analysis) => ok_json(&json!({
            "summary": summary_json(&analysis.summary),
            "stress_scenarios": analysis.stress_scenarios.iter().map(stress_json).collect::<Vec<_>>(),
            "incomplete_trades": analysis.incomplete_trades.iter().map(incomplete_json).collect::<Vec<_>>(),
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
        trades: illustrative_counterparty_book().into_iter().map(Into::into).collect(),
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
        "default_stress_scenarios": default_ccr_stress_scenarios().into_iter().map(CcrStressScenarioDto::from).collect::<Vec<_>>(),
        "limitations": [
            "OTC diffusion uses a single-factor + idiosyncratic Brownian-bridge approximation rather than full multi-currency HJM/Black-Scholes pathwise repricing.",
            "Collateral modeling approximates Margin Period of Risk (MPOR) leakage and does not replace legal CSA dispute workflows."
        ]
    }))
}
