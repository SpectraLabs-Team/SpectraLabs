//! Institutional Credit Risk Analytics Engine (PR 1).
//!
//! Implements quantitative credit risk methodologies:
//! - Probability of Default (12-month PD and hazard-rate / observed Lifetime PD)
//! - Loss Given Default (LGD) & Recovery Rate
//! - Exposure at Default (EAD = drawn + CCF * undrawn, or explicit EAD)
//! - Expected Credit Loss: 12-month ECL, Lifetime ECL (discounted marginal PD), and Stage-aware ECL
//! - Unexpected Loss (UL): Standalone analytical UL and Vasicek / Basel IRB single-factor
//!   Gaussian copula Credit VaR & Unexpected Loss
//! - Concentration analysis (HHI & breakdowns by borrower, sector, and geography)
//! - Credit rating distribution & Markov rating migration / transition matrix exponentiation
//! - Credit portfolio stress testing (recession, severe crunch, sector contagion, custom shocks)
//!
//! Data integrity: facilities missing required numeric inputs (EAD, PD, LGD) are never
//! populated with arbitrary assumptions; they are isolated in `incomplete_facilities` with
//! explicit diagnostics.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use spectra_core::{Error, Result};

/// Standard institutional credit rating scale (plus Unrated).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum CreditRating {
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

impl CreditRating {
    pub const TRANSITION_RATINGS: [CreditRating; 8] = [
        CreditRating::AAA,
        CreditRating::AA,
        CreditRating::A,
        CreditRating::BBB,
        CreditRating::BB,
        CreditRating::B,
        CreditRating::CCC,
        CreditRating::D,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::AAA => "AAA",
            Self::AA => "AA",
            Self::A => "A",
            Self::BBB => "BBB",
            Self::BB => "BB",
            Self::B => "B",
            Self::CCC => "CCC/C",
            Self::D => "D",
            Self::Unrated => "Unrated",
        }
    }

    pub fn transition_index(self) -> Option<usize> {
        match self {
            Self::AAA => Some(0),
            Self::AA => Some(1),
            Self::A => Some(2),
            Self::BBB => Some(3),
            Self::BB => Some(4),
            Self::B => Some(5),
            Self::CCC => Some(6),
            Self::D => Some(7),
            Self::Unrated => None,
        }
    }

    #[must_use]
    pub fn downgrade_by(self, notches: usize) -> Self {
        let Some(idx) = self.transition_index() else {
            return Self::Unrated;
        };
        let next = (idx + notches).min(7);
        Self::TRANSITION_RATINGS[next]
    }
}

/// IFRS 9 / CECL credit impairment stage.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CreditStage {
    #[default]
    Stage1,
    Stage2,
    Stage3,
}

/// Input credit facility / exposure record.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditFacility {
    pub facility_id: String,
    pub borrower_id: String,
    pub borrower_name: String,
    pub sector: String,
    pub geography: String,
    pub rating: CreditRating,
    #[serde(default)]
    pub stage: CreditStage,
    /// Direct Exposure at Default (if omitted, computed from drawn + ccf * undrawn when available).
    pub ead: Option<f64>,
    pub drawn_amount: Option<f64>,
    pub undrawn_commitment: Option<f64>,
    /// Credit Conversion Factor for undrawn commitments in [0, 1].
    pub ccf: Option<f64>,
    /// 12-month Probability of Default in [0, 1].
    pub pd_12m: Option<f64>,
    /// Observed cumulative lifetime PD in [0, 1]. When None, modeled via constant hazard rate.
    pub pd_lifetime: Option<f64>,
    /// Loss Given Default in [0, 1].
    pub lgd: Option<f64>,
    /// Remaining maturity in years (e.g. 1.0..30.0). Defaults to 3.0 if omitted when modeling lifetime.
    pub maturity_years: Option<f64>,
    /// Effective interest rate (annualized decimal, e.g. 0.05) for lifetime ECL discounting.
    pub effective_interest_rate: Option<f64>,
    /// Optional explicit Basel/Vasicek asset correlation in (0, 1).
    pub asset_correlation: Option<f64>,
    /// Optional collateral market value for transparency.
    pub collateral_value: Option<f64>,
    /// Data provenance label (e.g. "observed", "user_input", "illustrative_sample").
    #[serde(default = "default_origin")]
    pub data_origin: String,
}

fn default_origin() -> String {
    "user_input".to_string()
}

/// Configuration for portfolio credit risk analysis.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditRiskConfig {
    /// Vasicek Credit VaR / Unexpected Loss confidence level in (0.5, 1.0). Default 0.999.
    #[serde(default = "default_confidence")]
    pub confidence: f64,
    /// Rating migration horizon in years (1..10). Default 1.
    #[serde(default = "default_migration_horizon")]
    pub migration_horizon_years: u32,
    /// Optional custom 8x8 annual transition matrix (rows: AAA..D, cols: AAA..D).
    pub transition_matrix: Option<Vec<Vec<f64>>>,
}

fn default_confidence() -> f64 {
    0.999
}

fn default_migration_horizon() -> u32 {
    1
}

impl Default for CreditRiskConfig {
    fn default() -> Self {
        Self {
            confidence: default_confidence(),
            migration_horizon_years: default_migration_horizon(),
            transition_matrix: None,
        }
    }
}

/// Facility-level computed credit risk metrics.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FacilityCreditResult {
    pub facility_id: String,
    pub borrower_id: String,
    pub borrower_name: String,
    pub sector: String,
    pub geography: String,
    pub rating: CreditRating,
    pub stage: CreditStage,
    pub ead: f64,
    pub ead_source: String,
    pub pd_12m: f64,
    pub pd_lifetime: f64,
    pub pd_lifetime_source: String,
    pub lgd: f64,
    pub recovery_rate: f64,
    pub maturity_years: f64,
    pub asset_correlation: f64,
    pub ecl_12m: f64,
    pub ecl_lifetime: f64,
    pub ecl_stage_active: f64,
    pub ul_standalone: f64,
    pub ul_vasicek: f64,
    pub credit_var: f64,
    pub ead_share: f64,
    pub ecl_share: f64,
    pub collateral_value: Option<f64>,
    pub data_origin: String,
}

/// Facility excluded due to missing or invalid quantitative inputs.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncompleteFacility {
    pub facility_id: String,
    pub borrower_name: String,
    pub missing_or_invalid_fields: Vec<String>,
}

/// Concentration bucket (borrower, sector, geography, or rating).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConcentrationBucket {
    pub key: String,
    pub facility_count: usize,
    pub ead: f64,
    pub ead_share: f64,
    pub ecl_12m: f64,
    pub ecl_lifetime: f64,
    pub ecl_stage_active: f64,
    pub ul_vasicek: f64,
    pub weighted_pd_12m: f64,
    pub weighted_lgd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConcentrationSummary {
    pub borrower_hhi: f64,
    pub sector_hhi: f64,
    pub geography_hhi: f64,
    pub top_1_borrower_share: f64,
    pub top_5_borrower_share: f64,
    pub by_borrower: Vec<ConcentrationBucket>,
    pub by_sector: Vec<ConcentrationBucket>,
    pub by_geography: Vec<ConcentrationBucket>,
    pub by_rating: Vec<ConcentrationBucket>,
}

/// Rating migration analysis over `horizon_years`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RatingMigrationAnalysis {
    pub horizon_years: u32,
    pub ratings: Vec<String>,
    /// Multi-year transition matrix T^horizon (8x8).
    pub transition_matrix: Vec<Vec<f64>>,
    /// Matrix provenance ("standard_sp_moodys_composite" or "custom").
    pub matrix_source: String,
    /// Current rated EAD by bucket (length 8).
    pub current_rated_ead: Vec<f64>,
    /// Expected rated EAD after `horizon_years` (length 8).
    pub projected_rated_ead: Vec<f64>,
    /// Expected migration percentages of rated EAD.
    pub expected_upgrade_share: f64,
    pub expected_stable_share: f64,
    pub expected_downgrade_share: f64,
    pub expected_default_share: f64,
}

/// Stress test scenario definition.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditStressScenario {
    pub id: String,
    pub name: String,
    pub description: String,
    /// Multiplicative PD shock (e.g. 2.0 doubles PD, capped at 1.0).
    pub pd_multiplier: f64,
    /// Additive PD shift in basis points (e.g. 150.0 adds +1.50% PD).
    pub pd_addon_bps: f64,
    /// Additive LGD shift in absolute decimal (e.g. 0.10 adds +10 percentage points, capped at 1.0).
    pub lgd_addon: f64,
    /// Uniform rating downgrade notches for migration projection.
    pub notch_downgrades: usize,
    /// Optional sector filter; if None, applies to entire portfolio.
    pub target_sector: Option<String>,
}

/// Stress test scenario result comparing stressed portfolio against baseline.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditStressResult {
    pub scenario: CreditStressScenario,
    pub baseline_ecl_12m: f64,
    pub stressed_ecl_12m: f64,
    pub ecl_12m_delta: f64,
    pub ecl_12m_pct_change: f64,
    pub baseline_ecl_lifetime: f64,
    pub stressed_ecl_lifetime: f64,
    pub baseline_ul_vasicek: f64,
    pub stressed_ul_vasicek: f64,
    pub stressed_credit_var: f64,
    pub credit_var_delta: f64,
    pub impacted_facilities: usize,
}

/// Portfolio-level credit risk summary.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditPortfolioSummary {
    pub facility_count: usize,
    pub incomplete_count: usize,
    pub completeness_ratio: f64,
    pub total_ead: f64,
    pub total_ecl_12m: f64,
    pub total_ecl_lifetime: f64,
    pub total_ecl_stage_active: f64,
    pub total_ul_standalone_undiversified: f64,
    pub total_ul_standalone_independent: f64,
    pub total_ul_vasicek: f64,
    pub total_credit_var: f64,
    pub confidence: f64,
    pub weighted_avg_pd_12m: f64,
    pub weighted_avg_pd_lifetime: f64,
    pub weighted_avg_lgd: f64,
    pub expected_loss_rate: f64,
}

/// Full Credit Risk Analysis output.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreditRiskAnalysis {
    pub summary: CreditPortfolioSummary,
    pub facilities: Vec<FacilityCreditResult>,
    pub incomplete_facilities: Vec<IncompleteFacility>,
    pub concentration: ConcentrationSummary,
    pub migration: RatingMigrationAnalysis,
    pub stress_scenarios: Vec<CreditStressResult>,
    pub warnings: Vec<String>,
    pub model_assumptions: Vec<String>,
}

/// Standard normal CDF Φ(x) using Abramowitz-Stegun / erf.
pub fn norm_cdf(x: f64) -> f64 {
    0.5 * (1.0 + libm_erf(x / std::f64::consts::SQRT_2))
}

/// Standard normal inverse CDF Φ⁻¹(p) via Acklam's rational approximation (error < 1.15e-9).
pub fn inv_norm_cdf(p: f64) -> Result<f64> {
    if !p.is_finite() || p <= 0.0 || p >= 1.0 {
        return Err(Error::InvalidArgument(format!(
            "probability for inverse normal CDF must be in (0, 1), got {p}"
        )));
    }
    const A: [f64; 6] = [
        -3.969683028665376e+01,
        2.209460984245205e+02,
        -2.759285104469687e+02,
        1.383577518672690e+02,
        -3.066479806614716e+01,
        2.506628277459239e+00,
    ];
    const B: [f64; 5] = [
        -5.447609879822406e+01,
        1.615858368580409e+02,
        -1.556989798598866e+02,
        6.680131188771972e+01,
        -1.328068155288572e+01,
    ];
    const C: [f64; 6] = [
        -7.784894002430293e-03,
        -3.223964580411365e-01,
        -2.400758277161838e+00,
        -2.549732539343734e+00,
        4.374664141464968e+00,
        2.938163982698783e+00,
    ];
    const D: [f64; 4] =
        [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const P_LOW: f64 = 0.02425;
    const P_HIGH: f64 = 1.0 - P_LOW;

    if p < P_LOW {
        let q = (-2.0 * p.ln()).sqrt();
        Ok((((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0))
    } else if p <= P_HIGH {
        let q = p - 0.5;
        let r = q * q;
        Ok((((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q
            / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1.0))
    } else {
        let q = (-2.0 * (1.0 - p).ln()).sqrt();
        Ok(-(((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5])
            / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1.0))
    }
}

fn libm_erf(x: f64) -> f64 {
    let sign = if x < 0.0 { -1.0 } else { 1.0 };
    let x = x.abs();
    let t = 1.0 / (1.0 + 0.3275911 * x);
    let y = 1.0
        - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592)
            * t
            * (-x * x).exp();
    sign * y
}

/// Basel IRB corporate/sovereign/bank asset correlation R(PD) in [0.12, 0.24].
pub fn basel_corporate_asset_correlation(pd: f64) -> f64 {
    let pd_clamped = pd.clamp(1e-6, 1.0);
    let exp_neg_50 = (-50.0_f64).exp();
    let weight = (1.0 - (-50.0 * pd_clamped).exp()) / (1.0 - exp_neg_50);
    0.12 * weight + 0.24 * (1.0 - weight)
}

/// Vasicek single-factor conditional default probability Φ((Φ⁻¹(PD) + √R Φ⁻¹(α)) / √(1 - R)).
pub fn vasicek_conditional_pd(pd: f64, asset_correlation: f64, confidence: f64) -> Result<f64> {
    if pd <= 0.0 {
        return Ok(0.0);
    }
    if pd >= 1.0 {
        return Ok(1.0);
    }
    if !asset_correlation.is_finite() || asset_correlation <= 0.0 || asset_correlation >= 1.0 {
        return Err(Error::InvalidArgument(format!(
            "asset_correlation must be in (0, 1), got {asset_correlation}"
        )));
    }
    let z_pd = inv_norm_cdf(pd)?;
    let z_alpha = inv_norm_cdf(confidence)?;
    let arg = (z_pd + asset_correlation.sqrt() * z_alpha) / (1.0 - asset_correlation).sqrt();
    Ok(norm_cdf(arg))
}

/// Standard 8x8 annual corporate rating transition matrix (AAA, AA, A, BBB, BB, B, CCC/C, D).
/// Rows sum strictly to 1.0 (absorbing default state D).
pub fn default_transition_matrix() -> Vec<Vec<f64>> {
    vec![
        // To: AAA     AA      A       BBB     BB      B       CCC     D
        vec![0.9081, 0.0833, 0.0068, 0.0006, 0.0008, 0.0002, 0.0001, 0.0001], // AAA
        vec![0.0070, 0.9065, 0.0779, 0.0064, 0.0006, 0.0010, 0.0002, 0.0004], // AA
        vec![0.0009, 0.0227, 0.9105, 0.0552, 0.0074, 0.0020, 0.0005, 0.0008], // A
        vec![0.0002, 0.0033, 0.0595, 0.8693, 0.0530, 0.0102, 0.0020, 0.0025], // BBB
        vec![0.0003, 0.0014, 0.0067, 0.0773, 0.8053, 0.0884, 0.0100, 0.0106], // BB
        vec![0.0001, 0.0011, 0.0024, 0.0043, 0.0648, 0.8346, 0.0450, 0.0477], // B
        vec![0.0002, 0.0005, 0.0022, 0.0130, 0.0238, 0.1124, 0.6486, 0.1993], // CCC/C
        vec![0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 0.0000, 1.0000], // D
    ]
}

/// Validate an 8x8 row-stochastic transition matrix.
pub fn validate_transition_matrix(matrix: &[Vec<f64>]) -> Result<()> {
    if matrix.len() != 8 {
        return Err(Error::InvalidArgument(format!(
            "transition matrix must have 8 rows, got {}",
            matrix.len()
        )));
    }
    for (i, row) in matrix.iter().enumerate() {
        if row.len() != 8 {
            return Err(Error::InvalidArgument(format!(
                "transition matrix row {i} must have 8 columns, got {}",
                row.len()
            )));
        }
        let mut sum = 0.0;
        for (j, &val) in row.iter().enumerate() {
            if !val.is_finite() || val < 0.0 || val > 1.0 {
                return Err(Error::InvalidArgument(format!(
                    "transition matrix entry [{i}][{j}] must be in [0, 1], got {val}"
                )));
            }
            sum += val;
        }
        if (sum - 1.0).abs() > 1e-4 {
            return Err(Error::InvalidArgument(format!(
                "transition matrix row {i} must sum to 1.0 (±1e-4), got {sum:.6}"
            )));
        }
    }
    Ok(())
}

/// Compute `matrix^power` for multi-year Markov rating migration.
pub fn matrix_power(matrix: &[Vec<f64>], power: u32) -> Result<Vec<Vec<f64>>> {
    validate_transition_matrix(matrix)?;
    let n = 8;
    let mut result = vec![vec![0.0; n]; n];
    for i in 0..n {
        result[i][i] = 1.0;
    }
    if power == 0 {
        return Ok(result);
    }
    let mut base = matrix.to_vec();
    let mut exp = power;
    while exp > 0 {
        if exp & 1 == 1 {
            result = mat_mul(&result, &base);
        }
        exp >>= 1;
        if exp > 0 {
            base = mat_mul(&base, &base);
        }
    }
    Ok(result)
}

fn mat_mul(a: &[Vec<f64>], b: &[Vec<f64>]) -> Vec<Vec<f64>> {
    let n = a.len();
    let mut out = vec![vec![0.0; n]; n];
    for i in 0..n {
        for k in 0..n {
            let aik = a[i][k];
            if aik == 0.0 {
                continue;
            }
            for j in 0..n {
                out[i][j] += aik * b[k][j];
            }
        }
    }
    out
}

/// Default institutional credit stress scenarios.
pub fn default_stress_scenarios() -> Vec<CreditStressScenario> {
    vec![
        CreditStressScenario {
            id: "mild_recession".to_string(),
            name: "Mild Recession (GDP -1.5%)".to_string(),
            description:
                "1.6x PD multiplier, +75 bps PD floor shift, +5% LGD recovery compression, 1-notch migration."
                    .to_string(),
            pd_multiplier: 1.6,
            pd_addon_bps: 75.0,
            lgd_addon: 0.05,
            notch_downgrades: 1,
            target_sector: None,
        },
        CreditStressScenario {
            id: "severe_credit_crunch".to_string(),
            name: "Severe Credit Crunch (2008/2020 Tail)".to_string(),
            description:
                "2.5x PD multiplier, +150 bps PD shift, +15% LGD collateral haircut, 2-notch downgrade."
                    .to_string(),
            pd_multiplier: 2.5,
            pd_addon_bps: 150.0,
            lgd_addon: 0.15,
            notch_downgrades: 2,
            target_sector: None,
        },
        CreditStressScenario {
            id: "stagflation_shock".to_string(),
            name: "Stagflation & Refinancing Wall".to_string(),
            description: "2.0x PD multiplier, +100 bps PD shift, +10% LGD deterioration, 1-notch downgrade."
                .to_string(),
            pd_multiplier: 2.0,
            pd_addon_bps: 100.0,
            lgd_addon: 0.10,
            notch_downgrades: 1,
            target_sector: None,
        },
        CreditStressScenario {
            id: "financials_contagion".to_string(),
            name: "Financials & Banking Contagion".to_string(),
            description: "Targeted 3.0x PD shock +200 bps and +18% LGD on Financials sector.".to_string(),
            pd_multiplier: 3.0,
            pd_addon_bps: 200.0,
            lgd_addon: 0.18,
            notch_downgrades: 2,
            target_sector: Some("Financials".to_string()),
        },
    ]
}

fn resolve_ead(f: &CreditFacility) -> std::result::Result<(f64, String), String> {
    if let Some(ead) = f.ead {
        if ead.is_finite() && ead >= 0.0 {
            return Ok((ead, "observed_ead".to_string()));
        }
        return Err("ead (must be finite and >= 0)".to_string());
    }
    match (f.drawn_amount, f.undrawn_commitment, f.ccf) {
        (Some(drawn), Some(undrawn), Some(ccf))
            if drawn.is_finite()
                && drawn >= 0.0
                && undrawn.is_finite()
                && undrawn >= 0.0
                && ccf.is_finite()
                && (0.0..=1.0).contains(&ccf) =>
        {
            Ok((drawn + ccf * undrawn, "drawn_plus_ccf_undrawn".to_string()))
        }
        (Some(drawn), None, _) if drawn.is_finite() && drawn >= 0.0 => {
            Ok((drawn, "drawn_amount".to_string()))
        }
        _ => Err("ead (or drawn_amount + undrawn_commitment + ccf)".to_string()),
    }
}

/// Compute discounted Lifetime ECL given 12m PD (constant hazard rate) or explicit lifetime PD.
fn compute_lifetime_ecl(
    ead: f64,
    pd_12m: f64,
    explicit_pd_lifetime: Option<f64>,
    lgd: f64,
    maturity_years: f64,
    eir: f64,
) -> (f64, f64, String) {
    let m = maturity_years.max(1.0);
    let steps = m.ceil() as usize;
    let (pd_life, source) = if let Some(explicit) = explicit_pd_lifetime {
        (explicit.clamp(0.0, 1.0), "observed".to_string())
    } else {
        // Constant annual hazard rate from 12m PD: PD_cum(T) = 1 - (1 - PD_12m)^T
        let cum = 1.0 - (1.0 - pd_12m).powf(m);
        (cum.clamp(0.0, 1.0), "hazard_model".to_string())
    };

    // Derive annual survival curve consistent with pd_life over `m` years.
    let effective_annual_pd =
        if m > 0.0 && pd_life < 1.0 { 1.0 - (1.0 - pd_life).powf(1.0 / m) } else { pd_12m };

    let mut ecl_life = 0.0;
    let mut prev_cum_pd = 0.0;
    for t in 1..=steps {
        let t_frac = (t as f64).min(m);
        let cum_pd_t = if t == steps { pd_life } else { 1.0 - (1.0 - effective_annual_pd).powf(t_frac) };
        let marginal_pd = (cum_pd_t - prev_cum_pd).max(0.0);
        let df = 1.0 / (1.0 + eir.max(0.0)).powf(t_frac);
        ecl_life += ead * lgd * marginal_pd * df;
        prev_cum_pd = cum_pd_t;
    }

    (pd_life, ecl_life, source)
}

struct ValidatedFacility<'a> {
    facility: &'a CreditFacility,
    ead: f64,
    ead_source: String,
    pd_12m: f64,
    lgd: f64,
    maturity: f64,
    eir: f64,
    corr: f64,
}

/// Analyze a portfolio of credit facilities with full quantitative rigor and transparent missing-data handling.
pub fn analyze_credit_portfolio(
    facilities: &[CreditFacility],
    config: &CreditRiskConfig,
    custom_scenarios: Option<&[CreditStressScenario]>,
) -> Result<CreditRiskAnalysis> {
    if !config.confidence.is_finite() || config.confidence <= 0.5 || config.confidence >= 1.0 {
        return Err(Error::InvalidArgument(format!(
            "confidence must be in (0.5, 1.0), got {}",
            config.confidence
        )));
    }
    if config.migration_horizon_years == 0 || config.migration_horizon_years > 20 {
        return Err(Error::InvalidArgument(format!(
            "migration_horizon_years must be in 1..=20, got {}",
            config.migration_horizon_years
        )));
    }

    let (base_matrix, matrix_source) = match &config.transition_matrix {
        Some(m) => {
            validate_transition_matrix(m)?;
            (m.clone(), "custom".to_string())
        }
        None => (default_transition_matrix(), "standard_sp_moodys_composite".to_string()),
    };
    let projected_matrix = matrix_power(&base_matrix, config.migration_horizon_years)?;

    let mut valid_inputs: Vec<ValidatedFacility<'_>> = Vec::new();
    let mut incomplete_facilities = Vec::new();
    let mut warnings = Vec::new();

    for f in facilities {
        let mut missing = Vec::new();
        let ead_res = resolve_ead(f);
        if let Err(ref msg) = ead_res {
            missing.push(msg.clone());
        }
        let pd_12m_ok = f.pd_12m.filter(|v| v.is_finite() && (0.0..=1.0).contains(v));
        if pd_12m_ok.is_none() {
            missing.push("pd_12m (must be in [0, 1])".to_string());
        }
        let lgd_ok = f.lgd.filter(|v| v.is_finite() && (0.0..=1.0).contains(v));
        if lgd_ok.is_none() {
            missing.push("lgd (must be in [0, 1])".to_string());
        }
        if let Some(pd_l) = f.pd_lifetime {
            if !pd_l.is_finite() || !(0.0..=1.0).contains(&pd_l) {
                missing.push("pd_lifetime (must be in [0, 1])".to_string());
            }
        }
        if !missing.is_empty() {
            incomplete_facilities.push(IncompleteFacility {
                facility_id: f.facility_id.clone(),
                borrower_name: f.borrower_name.clone(),
                missing_or_invalid_fields: missing,
            });
            continue;
        }

        let (ead, ead_source) = ead_res.unwrap();
        let pd_12m = pd_12m_ok.unwrap();
        let lgd = lgd_ok.unwrap();
        let maturity = f.maturity_years.unwrap_or(3.0).clamp(0.25, 30.0);
        let eir = f.effective_interest_rate.unwrap_or(0.0);
        let corr = f
            .asset_correlation
            .filter(|c| c.is_finite() && *c > 0.0 && *c < 1.0)
            .unwrap_or_else(|| basel_corporate_asset_correlation(pd_12m));
        valid_inputs.push(ValidatedFacility {
            facility: f,
            ead,
            ead_source,
            pd_12m,
            lgd,
            maturity,
            eir,
            corr,
        });
    }

    if !incomplete_facilities.is_empty() {
        warnings.push(format!(
            "{} facility(ies) excluded from quantitative totals due to missing or invalid EAD/PD/LGD inputs.",
            incomplete_facilities.len()
        ));
    }

    let total_ead: f64 = valid_inputs.iter().map(|x| x.ead).sum();
    let mut facility_results = Vec::with_capacity(valid_inputs.len());
    let mut total_ecl_12m = 0.0;
    let mut total_ecl_lifetime = 0.0;
    let mut total_ecl_stage_active = 0.0;
    let mut total_ul_standalone_undiv = 0.0;
    let mut total_ul_var_sum = 0.0;
    let mut total_ul_vasicek = 0.0;
    let mut total_credit_var = 0.0;

    for v in &valid_inputs {
        let f = v.facility;
        let ead = v.ead;
        let pd_12m = v.pd_12m;
        let lgd = v.lgd;
        let maturity = v.maturity;
        let eir = v.eir;
        let corr = v.corr;
        let ecl_12m = ead * pd_12m * lgd;
        let (pd_lifetime, ecl_lifetime, pd_lifetime_source) =
            compute_lifetime_ecl(ead, pd_12m, f.pd_lifetime, lgd, maturity, eir);
        let ecl_stage_active = match f.stage {
            CreditStage::Stage1 => ecl_12m,
            CreditStage::Stage2 | CreditStage::Stage3 => ecl_lifetime,
        };
        let ul_standalone = ead * lgd * (pd_12m * (1.0 - pd_12m)).max(0.0).sqrt();
        let cond_pd = vasicek_conditional_pd(pd_12m, corr, config.confidence)?;
        let credit_var = ead * lgd * cond_pd;
        let ul_vasicek = (credit_var - ecl_12m).max(0.0);

        total_ecl_12m += ecl_12m;
        total_ecl_lifetime += ecl_lifetime;
        total_ecl_stage_active += ecl_stage_active;
        total_ul_standalone_undiv += ul_standalone;
        total_ul_var_sum += ul_standalone * ul_standalone;
        total_ul_vasicek += ul_vasicek;
        total_credit_var += credit_var;

        facility_results.push(FacilityCreditResult {
            facility_id: f.facility_id.clone(),
            borrower_id: f.borrower_id.clone(),
            borrower_name: f.borrower_name.clone(),
            sector: f.sector.clone(),
            geography: f.geography.clone(),
            rating: f.rating,
            stage: f.stage,
            ead,
            ead_source: v.ead_source.clone(),
            pd_12m,
            pd_lifetime,
            pd_lifetime_source,
            lgd,
            recovery_rate: 1.0 - lgd,
            maturity_years: maturity,
            asset_correlation: corr,
            ecl_12m,
            ecl_lifetime,
            ecl_stage_active,
            ul_standalone,
            ul_vasicek,
            credit_var,
            ead_share: 0.0,
            ecl_share: 0.0,
            collateral_value: f.collateral_value,
            data_origin: f.data_origin.clone(),
        });
    }

    for r in &mut facility_results {
        r.ead_share = if total_ead > 0.0 { r.ead / total_ead } else { 0.0 };
        r.ecl_share = if total_ecl_12m > 0.0 { r.ecl_12m / total_ecl_12m } else { 0.0 };
    }

    let weighted_avg_pd_12m = if total_ead > 0.0 {
        facility_results.iter().map(|r| r.ead * r.pd_12m).sum::<f64>() / total_ead
    } else {
        0.0
    };
    let weighted_avg_pd_lifetime = if total_ead > 0.0 {
        facility_results.iter().map(|r| r.ead * r.pd_lifetime).sum::<f64>() / total_ead
    } else {
        0.0
    };
    let weighted_avg_lgd = if total_ead > 0.0 {
        facility_results.iter().map(|r| r.ead * r.lgd).sum::<f64>() / total_ead
    } else {
        0.0
    };

    let total_input_count = facilities.len();
    let completeness_ratio =
        if total_input_count > 0 { facility_results.len() as f64 / total_input_count as f64 } else { 0.0 };

    let summary = CreditPortfolioSummary {
        facility_count: facility_results.len(),
        incomplete_count: incomplete_facilities.len(),
        completeness_ratio,
        total_ead,
        total_ecl_12m,
        total_ecl_lifetime,
        total_ecl_stage_active,
        total_ul_standalone_undiversified: total_ul_standalone_undiv,
        total_ul_standalone_independent: total_ul_var_sum.sqrt(),
        total_ul_vasicek,
        total_credit_var,
        confidence: config.confidence,
        weighted_avg_pd_12m,
        weighted_avg_pd_lifetime,
        weighted_avg_lgd,
        expected_loss_rate: if total_ead > 0.0 { total_ecl_12m / total_ead } else { 0.0 },
    };

    let concentration = build_concentration(&facility_results, total_ead);
    let migration = build_migration_analysis(
        &facility_results,
        &projected_matrix,
        config.migration_horizon_years,
        matrix_source,
    );

    let scenarios = custom_scenarios.map(|s| s.to_vec()).unwrap_or_else(default_stress_scenarios);
    let stress_scenarios = scenarios
        .into_iter()
        .map(|sc| run_single_stress(&valid_inputs, &summary, sc, config.confidence))
        .collect::<Result<Vec<_>>>()?;

    Ok(CreditRiskAnalysis {
        summary,
        facilities: facility_results,
        incomplete_facilities,
        concentration,
        migration,
        stress_scenarios,
        warnings,
        model_assumptions: vec![
            "12-Month ECL = EAD × PD_12m × LGD (IFRS 9 Stage 1 horizon).".to_string(),
            "Lifetime ECL discounts marginal annual PD over remaining maturity using constant hazard rate PD_cum(t) = 1 - (1 - PD_12m)^t unless observed PD_lifetime is provided.".to_string(),
            "Unexpected Loss (Vasicek IRB) assumes a single systematic Gaussian factor with Basel corporate asset correlation R(PD) ∈ [0.12, 0.24] and portfolio additivity (asymptotic single risk factor / ASRF).".to_string(),
            "Transition matrix projection uses time-homogeneous discrete Markov exponentiation T^horizon.".to_string(),
        ],
    })
}

fn aggregate_buckets<'a, F>(
    results: &'a [FacilityCreditResult],
    total_ead: f64,
    key_fn: F,
) -> (Vec<ConcentrationBucket>, f64)
where
    F: Fn(&'a FacilityCreditResult) -> String,
{
    let mut map: BTreeMap<String, Vec<&FacilityCreditResult>> = BTreeMap::new();
    for r in results {
        map.entry(key_fn(r)).or_default().push(r);
    }
    let mut buckets = Vec::with_capacity(map.len());
    let mut hhi = 0.0;
    for (key, items) in map {
        let ead: f64 = items.iter().map(|i| i.ead).sum();
        let share = if total_ead > 0.0 { ead / total_ead } else { 0.0 };
        hhi += share * share;
        let ecl_12m: f64 = items.iter().map(|i| i.ecl_12m).sum();
        let ecl_lifetime: f64 = items.iter().map(|i| i.ecl_lifetime).sum();
        let ecl_stage_active: f64 = items.iter().map(|i| i.ecl_stage_active).sum();
        let ul_vasicek: f64 = items.iter().map(|i| i.ul_vasicek).sum();
        let weighted_pd_12m =
            if ead > 0.0 { items.iter().map(|i| i.ead * i.pd_12m).sum::<f64>() / ead } else { 0.0 };
        let weighted_lgd =
            if ead > 0.0 { items.iter().map(|i| i.ead * i.lgd).sum::<f64>() / ead } else { 0.0 };
        buckets.push(ConcentrationBucket {
            key,
            facility_count: items.len(),
            ead,
            ead_share: share,
            ecl_12m,
            ecl_lifetime,
            ecl_stage_active,
            ul_vasicek,
            weighted_pd_12m,
            weighted_lgd,
        });
    }
    buckets.sort_by(|a, b| b.ead.partial_cmp(&a.ead).unwrap_or(std::cmp::Ordering::Equal));
    (buckets, hhi)
}

fn build_concentration(results: &[FacilityCreditResult], total_ead: f64) -> ConcentrationSummary {
    let (by_borrower, borrower_hhi) =
        aggregate_buckets(results, total_ead, |r| format!("{} ({})", r.borrower_name, r.borrower_id));
    let (by_sector, sector_hhi) = aggregate_buckets(results, total_ead, |r| r.sector.clone());
    let (by_geography, geography_hhi) = aggregate_buckets(results, total_ead, |r| r.geography.clone());
    let (mut by_rating, _) = aggregate_buckets(results, total_ead, |r| r.rating.as_str().to_string());

    let rating_order = ["AAA", "AA", "A", "BBB", "BB", "B", "CCC/C", "D", "Unrated"];
    by_rating.sort_by_key(|b| rating_order.iter().position(|&x| x == b.key).unwrap_or(usize::MAX));

    let top_1_borrower_share = by_borrower.first().map(|b| b.ead_share).unwrap_or(0.0);
    let top_5_borrower_share = by_borrower.iter().take(5).map(|b| b.ead_share).sum();

    ConcentrationSummary {
        borrower_hhi,
        sector_hhi,
        geography_hhi,
        top_1_borrower_share,
        top_5_borrower_share,
        by_borrower,
        by_sector,
        by_geography,
        by_rating,
    }
}

fn build_migration_analysis(
    results: &[FacilityCreditResult],
    projected_matrix: &[Vec<f64>],
    horizon_years: u32,
    matrix_source: String,
) -> RatingMigrationAnalysis {
    let mut current = vec![0.0; 8];
    for r in results {
        if let Some(idx) = r.rating.transition_index() {
            current[idx] += r.ead;
        }
    }
    let mut projected = vec![0.0; 8];
    let mut upgrade = 0.0;
    let mut stable = 0.0;
    let mut downgrade_non_default = 0.0;
    let mut default_ead = 0.0;

    for i in 0..8 {
        let ead_i = current[i];
        if ead_i <= 0.0 {
            continue;
        }
        for j in 0..8 {
            let flow = ead_i * projected_matrix[i][j];
            projected[j] += flow;
            if j == 7 {
                default_ead += flow;
            } else if j < i {
                upgrade += flow;
            } else if j == i {
                stable += flow;
            } else {
                downgrade_non_default += flow;
            }
        }
    }

    let rated_total: f64 = current.iter().sum();
    let norm = |x: f64| if rated_total > 0.0 { x / rated_total } else { 0.0 };

    RatingMigrationAnalysis {
        horizon_years,
        ratings: CreditRating::TRANSITION_RATINGS.iter().map(|r| r.as_str().to_string()).collect(),
        transition_matrix: projected_matrix.to_vec(),
        matrix_source,
        current_rated_ead: current,
        projected_rated_ead: projected,
        expected_upgrade_share: norm(upgrade),
        expected_stable_share: norm(stable),
        expected_downgrade_share: norm(downgrade_non_default),
        expected_default_share: norm(default_ead),
    }
}

fn run_single_stress(
    valid_inputs: &[ValidatedFacility<'_>],
    baseline: &CreditPortfolioSummary,
    scenario: CreditStressScenario,
    confidence: f64,
) -> Result<CreditStressResult> {
    let mut stressed_ecl_12m = 0.0;
    let mut stressed_ecl_lifetime = 0.0;
    let mut stressed_ul_vasicek = 0.0;
    let mut stressed_credit_var = 0.0;
    let mut impacted = 0usize;

    for v in valid_inputs {
        let f = v.facility;
        let ead = v.ead;
        let pd_12m = v.pd_12m;
        let lgd = v.lgd;
        let maturity = v.maturity;
        let eir = v.eir;
        let applies =
            scenario.target_sector.as_ref().map(|s| f.sector.eq_ignore_ascii_case(s)).unwrap_or(true);
        let (s_pd, s_lgd) = if applies {
            impacted += 1;
            let pd = (pd_12m * scenario.pd_multiplier + scenario.pd_addon_bps / 10_000.0).clamp(0.0, 1.0);
            let lgd = (lgd + scenario.lgd_addon).clamp(0.0, 1.0);
            (pd, lgd)
        } else {
            (pd_12m, lgd)
        };

        let ecl_12m = ead * s_pd * s_lgd;
        let (_, ecl_life, _) = compute_lifetime_ecl(ead, s_pd, None, s_lgd, maturity, eir);
        let corr = f
            .asset_correlation
            .filter(|c| c.is_finite() && *c > 0.0 && *c < 1.0)
            .unwrap_or_else(|| basel_corporate_asset_correlation(s_pd));
        let cond_pd = vasicek_conditional_pd(s_pd, corr, confidence)?;
        let cvar = ead * s_lgd * cond_pd;
        let ul = (cvar - ecl_12m).max(0.0);

        stressed_ecl_12m += ecl_12m;
        stressed_ecl_lifetime += ecl_life;
        stressed_ul_vasicek += ul;
        stressed_credit_var += cvar;
    }

    let delta = stressed_ecl_12m - baseline.total_ecl_12m;
    let pct_change = if baseline.total_ecl_12m > 0.0 { delta / baseline.total_ecl_12m } else { 0.0 };

    Ok(CreditStressResult {
        scenario,
        baseline_ecl_12m: baseline.total_ecl_12m,
        stressed_ecl_12m,
        ecl_12m_delta: delta,
        ecl_12m_pct_change: pct_change,
        baseline_ecl_lifetime: baseline.total_ecl_lifetime,
        stressed_ecl_lifetime,
        baseline_ul_vasicek: baseline.total_ul_vasicek,
        stressed_ul_vasicek,
        stressed_credit_var,
        credit_var_delta: stressed_credit_var - baseline.total_credit_var,
        impacted_facilities: impacted,
    })
}

/// Explicitly labeled illustrative institutional corporate credit portfolio for exploration/testing.
pub fn illustrative_credit_portfolio() -> Vec<CreditFacility> {
    let origin = "illustrative_sample".to_string();
    vec![
        CreditFacility {
            facility_id: "CR-101".to_string(),
            borrower_id: "B-RELIANCE".to_string(),
            borrower_name: "Reliance Infra Holdings".to_string(),
            sector: "Energy & Utilities".to_string(),
            geography: "India".to_string(),
            rating: CreditRating::AA,
            stage: CreditStage::Stage1,
            ead: Some(25_000_000.0),
            drawn_amount: Some(20_000_000.0),
            undrawn_commitment: Some(10_000_000.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0018),
            pd_lifetime: None,
            lgd: Some(0.35),
            maturity_years: Some(5.0),
            effective_interest_rate: Some(0.072),
            asset_correlation: None,
            collateral_value: Some(18_500_000.0),
            data_origin: origin.clone(),
        },
        CreditFacility {
            facility_id: "CR-102".to_string(),
            borrower_id: "B-APEX-FIN".to_string(),
            borrower_name: "Apex Capital & Clearing".to_string(),
            sector: "Financials".to_string(),
            geography: "North America".to_string(),
            rating: CreditRating::A,
            stage: CreditStage::Stage1,
            ead: Some(18_500_000.0),
            drawn_amount: Some(18_500_000.0),
            undrawn_commitment: Some(0.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0035),
            pd_lifetime: None,
            lgd: Some(0.45),
            maturity_years: Some(3.0),
            effective_interest_rate: Some(0.058),
            asset_correlation: None,
            collateral_value: Some(11_000_000.0),
            data_origin: origin.clone(),
        },
        CreditFacility {
            facility_id: "CR-103".to_string(),
            borrower_id: "B-NORDIC-LOG".to_string(),
            borrower_name: "Nordic Maritime Logistics".to_string(),
            sector: "Industrials".to_string(),
            geography: "Europe".to_string(),
            rating: CreditRating::BBB,
            stage: CreditStage::Stage2,
            ead: None,
            drawn_amount: Some(10_000_000.0),
            undrawn_commitment: Some(8_000_000.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0125),
            pd_lifetime: Some(0.0680),
            lgd: Some(0.42),
            maturity_years: Some(6.0),
            effective_interest_rate: Some(0.065),
            asset_correlation: None,
            collateral_value: Some(9_200_000.0),
            data_origin: origin.clone(),
        },
        CreditFacility {
            facility_id: "CR-104".to_string(),
            borrower_id: "B-SOLARIS-TECH".to_string(),
            borrower_name: "Solaris Semiconductor Corp".to_string(),
            sector: "Technology".to_string(),
            geography: "North America".to_string(),
            rating: CreditRating::BB,
            stage: CreditStage::Stage1,
            ead: Some(12_000_000.0),
            drawn_amount: Some(12_000_000.0),
            undrawn_commitment: Some(0.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0240),
            pd_lifetime: None,
            lgd: Some(0.50),
            maturity_years: Some(4.0),
            effective_interest_rate: Some(0.082),
            asset_correlation: None,
            collateral_value: Some(5_000_000.0),
            data_origin: origin.clone(),
        },
        CreditFacility {
            facility_id: "CR-105".to_string(),
            borrower_id: "B-DECCAN-FIN".to_string(),
            borrower_name: "Deccan NBFC Credit Trust".to_string(),
            sector: "Financials".to_string(),
            geography: "India".to_string(),
            rating: CreditRating::BBB,
            stage: CreditStage::Stage1,
            ead: Some(16_000_000.0),
            drawn_amount: Some(16_000_000.0),
            undrawn_commitment: Some(0.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0095),
            pd_lifetime: None,
            lgd: Some(0.40),
            maturity_years: Some(3.5),
            effective_interest_rate: Some(0.089),
            asset_correlation: None,
            collateral_value: Some(10_500_000.0),
            data_origin: origin.clone(),
        },
        CreditFacility {
            facility_id: "CR-106".to_string(),
            borrower_id: "B-VANGUARD-RE".to_string(),
            borrower_name: "Vanguard Commercial REIT".to_string(),
            sector: "Real Estate".to_string(),
            geography: "Europe".to_string(),
            rating: CreditRating::B,
            stage: CreditStage::Stage2,
            ead: Some(9_500_000.0),
            drawn_amount: Some(9_500_000.0),
            undrawn_commitment: Some(0.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0580),
            pd_lifetime: Some(0.2450),
            lgd: Some(0.55),
            maturity_years: Some(5.0),
            effective_interest_rate: Some(0.095),
            asset_correlation: None,
            collateral_value: Some(4_800_000.0),
            data_origin: origin.clone(),
        },
        CreditFacility {
            facility_id: "CR-107".to_string(),
            borrower_id: "B-MERIDIAN-HC".to_string(),
            borrower_name: "Meridian BioPharma Group".to_string(),
            sector: "Healthcare".to_string(),
            geography: "APAC ex-India".to_string(),
            rating: CreditRating::AAA,
            stage: CreditStage::Stage1,
            ead: Some(15_000_000.0),
            drawn_amount: Some(15_000_000.0),
            undrawn_commitment: Some(0.0),
            ccf: Some(0.50),
            pd_12m: Some(0.0005),
            pd_lifetime: None,
            lgd: Some(0.30),
            maturity_years: Some(7.0),
            effective_interest_rate: Some(0.048),
            asset_correlation: None,
            collateral_value: Some(12_000_000.0),
            data_origin: origin,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ecl_12m_and_vasicek_ul_accuracy() {
        let portfolio = illustrative_credit_portfolio();
        let cfg = CreditRiskConfig::default();
        let res = analyze_credit_portfolio(&portfolio, &cfg, None).unwrap();

        assert_eq!(res.summary.facility_count, 7);
        assert_eq!(res.summary.incomplete_count, 0);
        assert!((res.summary.completeness_ratio - 1.0).abs() < 1e-12);

        // CR-101: EAD = 25M, PD = 0.0018, LGD = 0.35 -> 12M ECL = 15,750
        let cr101 = res.facilities.iter().find(|f| f.facility_id == "CR-101").unwrap();
        assert!((cr101.ecl_12m - 15_750.0).abs() < 1e-6);
        assert!(cr101.ecl_lifetime > cr101.ecl_12m);
        assert!(cr101.credit_var > cr101.ecl_12m);
        assert!((cr101.ul_vasicek - (cr101.credit_var - cr101.ecl_12m)).abs() < 1e-6);
    }

    #[test]
    fn ead_from_drawn_plus_ccf_undrawn() {
        let portfolio = illustrative_credit_portfolio();
        let res = analyze_credit_portfolio(&portfolio, &CreditRiskConfig::default(), None).unwrap();
        let cr103 = res.facilities.iter().find(|f| f.facility_id == "CR-103").unwrap();
        // 10M drawn + 0.5 * 8M undrawn = 14M
        assert!((cr103.ead - 14_000_000.0).abs() < 1e-6);
        assert_eq!(cr103.ead_source, "drawn_plus_ccf_undrawn");
        assert_eq!(cr103.pd_lifetime_source, "observed");
        // Stage 2 uses lifetime ECL
        assert!((cr103.ecl_stage_active - cr103.ecl_lifetime).abs() < 1e-6);
    }

    #[test]
    fn transition_matrix_exponentiation_is_row_stochastic_and_monotone_default() {
        let base = default_transition_matrix();
        let t1 = matrix_power(&base, 1).unwrap();
        let t5 = matrix_power(&base, 5).unwrap();
        validate_transition_matrix(&t1).unwrap();
        validate_transition_matrix(&t5).unwrap();

        // Cumulative 5-year default probability must exceed 1-year default probability for BBB (row 3)
        assert!(t5[3][7] > t1[3][7]);
        // Absorbing D state stays 1.0
        assert!((t5[7][7] - 1.0).abs() < 1e-12);
    }

    #[test]
    fn missing_inputs_are_never_fabricated() {
        let mut portfolio = illustrative_credit_portfolio();
        portfolio.push(CreditFacility {
            facility_id: "CR-MISSING".to_string(),
            borrower_id: "B-UNK".to_string(),
            borrower_name: "Missing Data Corp".to_string(),
            sector: "Technology".to_string(),
            geography: "India".to_string(),
            rating: CreditRating::Unrated,
            stage: CreditStage::Stage1,
            ead: None,
            drawn_amount: None,
            undrawn_commitment: None,
            ccf: None,
            pd_12m: None,
            pd_lifetime: None,
            lgd: None,
            maturity_years: None,
            effective_interest_rate: None,
            asset_correlation: None,
            collateral_value: None,
            data_origin: "user_input".to_string(),
        });
        let res = analyze_credit_portfolio(&portfolio, &CreditRiskConfig::default(), None).unwrap();
        assert_eq!(res.summary.facility_count, 7);
        assert_eq!(res.summary.incomplete_count, 1);
        assert_eq!(res.incomplete_facilities[0].facility_id, "CR-MISSING");
        assert_eq!(res.incomplete_facilities[0].missing_or_invalid_fields.len(), 3);
    }

    #[test]
    fn stress_scenarios_increase_ecl_and_credit_var() {
        let portfolio = illustrative_credit_portfolio();
        let res = analyze_credit_portfolio(&portfolio, &CreditRiskConfig::default(), None).unwrap();
        for sc in &res.stress_scenarios {
            assert!(sc.stressed_ecl_12m > sc.baseline_ecl_12m);
            assert!(sc.stressed_credit_var > res.summary.total_credit_var);
        }
    }
}
