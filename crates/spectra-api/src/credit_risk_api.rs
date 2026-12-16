//! `/api/v1/risk/credit/*` (PR 1): Institutional Credit Risk Analytics API.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_risk::credit::{
    analyze_credit_portfolio, default_stress_scenarios, default_transition_matrix,
    illustrative_credit_portfolio, ConcentrationBucket, ConcentrationSummary, CreditFacility,
    CreditPortfolioSummary, CreditRating, CreditRiskAnalysis, CreditRiskConfig, CreditStage,
    CreditStressResult, CreditStressScenario, FacilityCreditResult, IncompleteFacility,
    RatingMigrationAnalysis,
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
pub enum CreditRatingDto {
    AAA,
    AA,
    A,
    BBB,
    BB,
    B,
    CCC,
    D,
    Unrated,
}

impl From<CreditRatingDto> for CreditRating {
    fn from(v: CreditRatingDto) -> Self {
        match v {
            CreditRatingDto::AAA => Self::AAA,
            CreditRatingDto::AA => Self::AA,
            CreditRatingDto::A => Self::A,
            CreditRatingDto::BBB => Self::BBB,
            CreditRatingDto::BB => Self::BB,
            CreditRatingDto::B => Self::B,
            CreditRatingDto::CCC => Self::CCC,
            CreditRatingDto::D => Self::D,
            CreditRatingDto::Unrated => Self::Unrated,
        }
    }
}

impl From<CreditRating> for CreditRatingDto {
    fn from(v: CreditRating) -> Self {
        match v {
            CreditRating::AAA => Self::AAA,
            CreditRating::AA => Self::AA,
            CreditRating::A => Self::A,
            CreditRating::BBB => Self::BBB,
            CreditRating::BB => Self::BB,
            CreditRating::B => Self::B,
            CreditRating::CCC => Self::CCC,
            CreditRating::D => Self::D,
            CreditRating::Unrated => Self::Unrated,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CreditStageDto {
    #[default]
    Stage1,
    Stage2,
    Stage3,
}

impl From<CreditStageDto> for CreditStage {
    fn from(v: CreditStageDto) -> Self {
        match v {
            CreditStageDto::Stage1 => Self::Stage1,
            CreditStageDto::Stage2 => Self::Stage2,
            CreditStageDto::Stage3 => Self::Stage3,
        }
    }
}

impl From<CreditStage> for CreditStageDto {
    fn from(v: CreditStage) -> Self {
        match v {
            CreditStage::Stage1 => Self::Stage1,
            CreditStage::Stage2 => Self::Stage2,
            CreditStage::Stage3 => Self::Stage3,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditFacilityDto {
    pub facility_id: String,
    pub borrower_id: String,
    pub borrower_name: String,
    pub sector: String,
    pub geography: String,
    pub rating: CreditRatingDto,
    #[serde(default)]
    pub stage: CreditStageDto,
    pub ead: Option<f64>,
    pub drawn_amount: Option<f64>,
    pub undrawn_commitment: Option<f64>,
    pub ccf: Option<f64>,
    pub pd_12m: Option<f64>,
    pub pd_lifetime: Option<f64>,
    pub lgd: Option<f64>,
    pub maturity_years: Option<f64>,
    pub effective_interest_rate: Option<f64>,
    pub asset_correlation: Option<f64>,
    pub collateral_value: Option<f64>,
    #[serde(default = "default_origin")]
    pub data_origin: String,
}

fn default_origin() -> String {
    "user_input".to_string()
}

impl From<CreditFacilityDto> for CreditFacility {
    fn from(d: CreditFacilityDto) -> Self {
        Self {
            facility_id: d.facility_id,
            borrower_id: d.borrower_id,
            borrower_name: d.borrower_name,
            sector: d.sector,
            geography: d.geography,
            rating: d.rating.into(),
            stage: d.stage.into(),
            ead: d.ead,
            drawn_amount: d.drawn_amount,
            undrawn_commitment: d.undrawn_commitment,
            ccf: d.ccf,
            pd_12m: d.pd_12m,
            pd_lifetime: d.pd_lifetime,
            lgd: d.lgd,
            maturity_years: d.maturity_years,
            effective_interest_rate: d.effective_interest_rate,
            asset_correlation: d.asset_correlation,
            collateral_value: d.collateral_value,
            data_origin: d.data_origin,
        }
    }
}

impl From<CreditFacility> for CreditFacilityDto {
    fn from(f: CreditFacility) -> Self {
        Self {
            facility_id: f.facility_id,
            borrower_id: f.borrower_id,
            borrower_name: f.borrower_name,
            sector: f.sector,
            geography: f.geography,
            rating: f.rating.into(),
            stage: f.stage.into(),
            ead: f.ead,
            drawn_amount: f.drawn_amount,
            undrawn_commitment: f.undrawn_commitment,
            ccf: f.ccf,
            pd_12m: f.pd_12m,
            pd_lifetime: f.pd_lifetime,
            lgd: f.lgd,
            maturity_years: f.maturity_years,
            effective_interest_rate: f.effective_interest_rate,
            asset_correlation: f.asset_correlation,
            collateral_value: f.collateral_value,
            data_origin: f.data_origin,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreditRiskConfigDto {
    #[serde(default = "default_confidence")]
    pub confidence: f64,
    #[serde(default = "default_migration_horizon")]
    pub migration_horizon_years: u32,
    pub transition_matrix: Option<Vec<Vec<f64>>>,
}

fn default_confidence() -> f64 {
    0.999
}
fn default_migration_horizon() -> u32 {
    1
}

impl Default for CreditRiskConfigDto {
    fn default() -> Self {
        Self {
            confidence: default_confidence(),
            migration_horizon_years: default_migration_horizon(),
            transition_matrix: None,
        }
    }
}

impl From<CreditRiskConfigDto> for CreditRiskConfig {
    fn from(d: CreditRiskConfigDto) -> Self {
        Self {
            confidence: d.confidence,
            migration_horizon_years: d.migration_horizon_years,
            transition_matrix: d.transition_matrix,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditStressScenarioDto {
    pub id: String,
    pub name: String,
    pub description: String,
    pub pd_multiplier: f64,
    pub pd_addon_bps: f64,
    pub lgd_addon: f64,
    pub notch_downgrades: usize,
    pub target_sector: Option<String>,
}

impl From<CreditStressScenarioDto> for CreditStressScenario {
    fn from(d: CreditStressScenarioDto) -> Self {
        Self {
            id: d.id,
            name: d.name,
            description: d.description,
            pd_multiplier: d.pd_multiplier,
            pd_addon_bps: d.pd_addon_bps,
            lgd_addon: d.lgd_addon,
            notch_downgrades: d.notch_downgrades,
            target_sector: d.target_sector,
        }
    }
}

impl From<CreditStressScenario> for CreditStressScenarioDto {
    fn from(s: CreditStressScenario) -> Self {
        Self {
            id: s.id,
            name: s.name,
            description: s.description,
            pd_multiplier: s.pd_multiplier,
            pd_addon_bps: s.pd_addon_bps,
            lgd_addon: s.lgd_addon,
            notch_downgrades: s.notch_downgrades,
            target_sector: s.target_sector,
        }
    }
}

fn bucket_json(b: &ConcentrationBucket) -> serde_json::Value {
    json!({
        "key": b.key,
        "facility_count": b.facility_count,
        "ead": b.ead,
        "ead_share": b.ead_share,
        "ecl_12m": b.ecl_12m,
        "ecl_lifetime": b.ecl_lifetime,
        "ecl_stage_active": b.ecl_stage_active,
        "ul_vasicek": b.ul_vasicek,
        "weighted_pd_12m": b.weighted_pd_12m,
        "weighted_lgd": b.weighted_lgd,
    })
}

fn summary_json(s: &CreditPortfolioSummary) -> serde_json::Value {
    json!({
        "facility_count": s.facility_count,
        "incomplete_count": s.incomplete_count,
        "completeness_ratio": s.completeness_ratio,
        "total_ead": s.total_ead,
        "total_ecl_12m": s.total_ecl_12m,
        "total_ecl_lifetime": s.total_ecl_lifetime,
        "total_ecl_stage_active": s.total_ecl_stage_active,
        "total_ul_standalone_undiversified": s.total_ul_standalone_undiversified,
        "total_ul_standalone_independent": s.total_ul_standalone_independent,
        "total_ul_vasicek": s.total_ul_vasicek,
        "total_credit_var": s.total_credit_var,
        "confidence": s.confidence,
        "weighted_avg_pd_12m": s.weighted_avg_pd_12m,
        "weighted_avg_pd_lifetime": s.weighted_avg_pd_lifetime,
        "weighted_avg_lgd": s.weighted_avg_lgd,
        "expected_loss_rate": s.expected_loss_rate,
    })
}

fn facility_res_json(f: &FacilityCreditResult) -> serde_json::Value {
    json!({
        "facility_id": f.facility_id,
        "borrower_id": f.borrower_id,
        "borrower_name": f.borrower_name,
        "sector": f.sector,
        "geography": f.geography,
        "rating": CreditRatingDto::from(f.rating),
        "stage": CreditStageDto::from(f.stage),
        "ead": f.ead,
        "ead_source": f.ead_source,
        "pd_12m": f.pd_12m,
        "pd_lifetime": f.pd_lifetime,
        "pd_lifetime_source": f.pd_lifetime_source,
        "lgd": f.lgd,
        "recovery_rate": f.recovery_rate,
        "maturity_years": f.maturity_years,
        "asset_correlation": f.asset_correlation,
        "ecl_12m": f.ecl_12m,
        "ecl_lifetime": f.ecl_lifetime,
        "ecl_stage_active": f.ecl_stage_active,
        "ul_standalone": f.ul_standalone,
        "ul_vasicek": f.ul_vasicek,
        "credit_var": f.credit_var,
        "ead_share": f.ead_share,
        "ecl_share": f.ecl_share,
        "collateral_value": f.collateral_value,
        "data_origin": f.data_origin,
    })
}

fn incomplete_json(i: &IncompleteFacility) -> serde_json::Value {
    json!({
        "facility_id": i.facility_id,
        "borrower_name": i.borrower_name,
        "missing_or_invalid_fields": i.missing_or_invalid_fields,
    })
}

fn concentration_json(c: &ConcentrationSummary) -> serde_json::Value {
    json!({
        "borrower_hhi": c.borrower_hhi,
        "sector_hhi": c.sector_hhi,
        "geography_hhi": c.geography_hhi,
        "top_1_borrower_share": c.top_1_borrower_share,
        "top_5_borrower_share": c.top_5_borrower_share,
        "by_borrower": c.by_borrower.iter().map(bucket_json).collect::<Vec<_>>(),
        "by_sector": c.by_sector.iter().map(bucket_json).collect::<Vec<_>>(),
        "by_geography": c.by_geography.iter().map(bucket_json).collect::<Vec<_>>(),
        "by_rating": c.by_rating.iter().map(bucket_json).collect::<Vec<_>>(),
    })
}

fn migration_json(m: &RatingMigrationAnalysis) -> serde_json::Value {
    json!({
        "horizon_years": m.horizon_years,
        "ratings": m.ratings,
        "transition_matrix": m.transition_matrix,
        "matrix_source": m.matrix_source,
        "current_rated_ead": m.current_rated_ead,
        "projected_rated_ead": m.projected_rated_ead,
        "expected_upgrade_share": m.expected_upgrade_share,
        "expected_stable_share": m.expected_stable_share,
        "expected_downgrade_share": m.expected_downgrade_share,
        "expected_default_share": m.expected_default_share,
    })
}

fn stress_json(s: &CreditStressResult) -> serde_json::Value {
    json!({
        "scenario": CreditStressScenarioDto::from(s.scenario.clone()),
        "baseline_ecl_12m": s.baseline_ecl_12m,
        "stressed_ecl_12m": s.stressed_ecl_12m,
        "ecl_12m_delta": s.ecl_12m_delta,
        "ecl_12m_pct_change": s.ecl_12m_pct_change,
        "baseline_ecl_lifetime": s.baseline_ecl_lifetime,
        "stressed_ecl_lifetime": s.stressed_ecl_lifetime,
        "baseline_ul_vasicek": s.baseline_ul_vasicek,
        "stressed_ul_vasicek": s.stressed_ul_vasicek,
        "stressed_credit_var": s.stressed_credit_var,
        "credit_var_delta": s.credit_var_delta,
        "impacted_facilities": s.impacted_facilities,
    })
}

pub(crate) fn credit_analysis_json(a: &CreditRiskAnalysis) -> serde_json::Value {
    json!({
        "summary": summary_json(&a.summary),
        "facilities": a.facilities.iter().map(facility_res_json).collect::<Vec<_>>(),
        "incomplete_facilities": a.incomplete_facilities.iter().map(incomplete_json).collect::<Vec<_>>(),
        "concentration": concentration_json(&a.concentration),
        "migration": migration_json(&a.migration),
        "stress_scenarios": a.stress_scenarios.iter().map(stress_json).collect::<Vec<_>>(),
        "warnings": a.warnings,
        "model_assumptions": a.model_assumptions,
    })
}

#[derive(Debug, Deserialize)]
pub struct CreditAnalyzeRequest {
    pub facilities: Vec<CreditFacilityDto>,
    #[serde(default)]
    pub config: CreditRiskConfigDto,
    pub custom_scenarios: Option<Vec<CreditStressScenarioDto>>,
}

#[derive(Debug, Deserialize)]
pub struct CreditStressRequest {
    pub facilities: Vec<CreditFacilityDto>,
    #[serde(default)]
    pub config: CreditRiskConfigDto,
    pub scenarios: Option<Vec<CreditStressScenarioDto>>,
}

#[derive(Debug, Serialize)]
pub struct SampleCreditResponse {
    pub data_origin: &'static str,
    pub note: &'static str,
    pub facilities: Vec<CreditFacilityDto>,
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
    let facilities: Vec<CreditFacility> = req.facilities.into_iter().map(Into::into).collect();
    let cfg: CreditRiskConfig = req.config.into();
    let custom: Option<Vec<CreditStressScenario>> =
        req.custom_scenarios.map(|v| v.into_iter().map(Into::into).collect());
    match analyze_credit_portfolio(&facilities, &cfg, custom.as_deref()) {
        Ok(analysis) => ok_json(&credit_analysis_json(&analysis)),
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
    let facilities: Vec<CreditFacility> = req.facilities.into_iter().map(Into::into).collect();
    let cfg: CreditRiskConfig = req.config.into();
    let scenarios: Vec<CreditStressScenario> = req
        .scenarios
        .map(|v| v.into_iter().map(Into::into).collect())
        .unwrap_or_else(default_stress_scenarios);
    match analyze_credit_portfolio(&facilities, &cfg, Some(&scenarios)) {
        Ok(analysis) => ok_json(&json!({
            "summary": summary_json(&analysis.summary),
            "stress_scenarios": analysis.stress_scenarios.iter().map(stress_json).collect::<Vec<_>>(),
            "incomplete_facilities": analysis.incomplete_facilities.iter().map(incomplete_json).collect::<Vec<_>>(),
            "warnings": analysis.warnings,
        })),
        Err(e) => error_response(422, format!("Credit stress test failed: {e}")),
    }
}

/// `GET /api/v1/risk/credit/sample`
pub async fn sample() -> Response {
    ok_json(&SampleCreditResponse {
        data_origin: "illustrative_sample",
        note: "Explicitly labeled illustrative corporate credit book for analytics exploration. Not live market or borrower data.",
        facilities: illustrative_credit_portfolio().into_iter().map(Into::into).collect(),
    })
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
        "default_stress_scenarios": default_stress_scenarios().into_iter().map(CreditStressScenarioDto::from).collect::<Vec<_>>(),
        "limitations": [
            "Vasicek ASRF assumes infinitely granular idiosyncratic risk; single-name concentration is tracked separately via Borrower HHI.",
            "Constant hazard-rate lifetime PD extrapolation does not capture point-in-time macroeconomic cyclicality unless explicit PD_lifetime is supplied.",
            "Does not constitute regulatory capital certification without jurisdiction-specific supervisory validation."
        ]
    }))
}
