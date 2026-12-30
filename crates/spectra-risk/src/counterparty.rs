//! Institutional Counterparty Credit Risk (CCR) Analytics Engine (PR 2).
//!
//! Implements quantitative CCR methodologies:
//! - Current Exposure (CE) & Replacement Cost (RC, gross and net of ISDA netting + CSA collateral)
//! - Multi-horizon Monte Carlo exposure profile simulation across time buckets:
//!   - Expected Exposure EE(t) = E[max(V(t), 0)]
//!   - Potential Future Exposure PFE_Î±(t) = Quantile_Î±(max(V(t), 0)) at 95% & 99%
//!   - Effective EE(t) (non-decreasing running max) & Effective EPE / EPE
//!   - Expected Negative Exposure ENE(t) = E[min(V(t), 0)]
//! - Netting agreement benefit (Gross vs Netted exposure)
//! - Collateral & margin analysis (CSA threshold, MTA, posted collateral, MPOR)
//! - Wrong-Way Risk (WWR) adjustment & incremental CVA impact
//! - Counterparty concentration (HHI) and CCR stress testing
//!
//! Data integrity: trades missing required numeric inputs (notional, mtm, volatility, maturity)
//! are never populated with arbitrary defaults; they are isolated in `incomplete_trades`.

use std::collections::BTreeMap;

use spectra_core::{Error, Result};

use crate::credit::{inv_norm_cdf, norm_cdf};
use crate::rng::Mt19937_64;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DerivativeInstrument {
    InterestRateSwap,
    FxForward,
    EquitySwap,
    CreditDefaultSwap,
    CommoditySwap,
}

#[derive(Debug, Clone)]
pub struct CollateralAgreement {
    /// Whether an ISDA Master Agreement allows close-out netting across trades in the netting set.
    pub netting_enabled: bool,
    /// Posted Variation Margin / collateral currently held (positive = held by us).
    pub posted_collateral: f64,
    /// CSA Threshold above which collateral is called.
    pub csa_threshold: f64,
    /// Minimum Transfer Amount.
    pub mta: f64,
    /// Net Independent Collateral Amount / Initial Margin held.
    pub independent_amount: f64,
    /// Margin Period of Risk in business days (e.g. 10 days).
    pub mpor_days: u32,
}

impl Default for CollateralAgreement {
    fn default() -> Self {
        Self {
            netting_enabled: true,
            posted_collateral: 0.0,
            csa_threshold: 0.0,
            mta: 0.0,
            independent_amount: 0.0,
            mpor_days: 10,
        }
    }
}

#[derive(Debug, Clone)]
pub struct CounterpartyTrade {
    pub trade_id: String,
    pub counterparty_id: String,
    pub counterparty_name: String,
    pub sector: String,
    pub rating: String,
    pub netting_set_id: String,
    pub instrument_type: DerivativeInstrument,
    pub notional: Option<f64>,
    /// Current Mark-to-Market value from our perspective (+ = in-the-money / asset).
    pub mtm: Option<f64>,
    /// Annualized MtM diffusion volatility as fraction of notional (e.g. 0.08 = 8%/yr).
    pub annualized_volatility: Option<f64>,
    /// Remaining maturity in years.
    pub maturity_years: Option<f64>,
    /// Counterparty 12m PD (optional, used for CVA / WWR).
    pub counterparty_pd_12m: Option<f64>,
    /// Counterparty LGD in [0, 1] (optional, default 0.60 when PD is present or reported).
    pub counterparty_lgd: Option<f64>,
    /// Wrong-Way Risk correlation ρ ∈ [-0.95, 0.95] between counterparty default & exposure.
    pub wrong_way_correlation: f64,
    pub collateral: CollateralAgreement,
    pub data_origin: String,
}

#[derive(Debug, Clone)]
pub struct CounterpartyRiskConfig {
    /// Primary PFE confidence level (default 0.99).
    pub pfe_confidence: f64,
    /// Horizon in years for exposure profile (default 5.0).
    pub horizon_years: f64,
    /// Number of Monte Carlo paths per netting set (default 2000).
    pub simulations: usize,
    /// Deterministic RNG seed.
    pub seed: u64,
}

impl Default for CounterpartyRiskConfig {
    fn default() -> Self {
        Self { pfe_confidence: 0.99, horizon_years: 5.0, simulations: 2000, seed: 42 }
    }
}

#[derive(Debug, Clone)]
pub struct ExposureProfilePoint {
    pub time_years: f64,
    pub label: String,
    pub ee: f64,
    pub effective_ee: f64,
    pub pfe_95: f64,
    pub pfe_primary: f64,
    pub ene: f64,
    pub gross_ee: f64,
}

#[derive(Debug, Clone)]
pub struct IncompleteTrade {
    pub trade_id: String,
    pub counterparty_name: String,
    pub missing_or_invalid_fields: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct CounterpartySummaryRow {
    pub counterparty_id: String,
    pub counterparty_name: String,
    pub sector: String,
    pub rating: String,
    pub trade_count: usize,
    pub netting_set_count: usize,
    pub total_notional: f64,
    pub gross_mtm: f64,
    pub current_exposure_gross: f64,
    pub current_exposure_netted: f64,
    pub replacement_cost: f64,
    pub posted_collateral: f64,
    pub epe: f64,
    pub effective_epe: f64,
    pub peak_pfe: f64,
    pub ene: f64,
    pub netting_benefit_pct: f64,
    pub wwr_adjusted_epe: f64,
    pub wwr_uplift_pct: f64,
    pub estimated_cva: Option<f64>,
    pub epe_share: f64,
}

#[derive(Debug, Clone)]
pub struct CcrStressScenario {
    pub id: String,
    pub name: String,
    pub description: String,
    /// Volatility multiplier (e.g. 1.5 = +50% diffusion volatility).
    pub volatility_multiplier: f64,
    /// Collateral value haircut (e.g. 0.25 reduces posted collateral by 25%).
    pub collateral_haircut: f64,
    /// Additional MPOR days added to margin call delay.
    pub mpor_addon_days: u32,
    /// Additive Wrong-Way Risk correlation shift.
    pub wwr_correlation_addon: f64,
}

#[derive(Debug, Clone)]
pub struct CcrStressResult {
    pub scenario: CcrStressScenario,
    pub baseline_rc: f64,
    pub stressed_rc: f64,
    pub baseline_epe: f64,
    pub stressed_epe: f64,
    pub epe_pct_change: f64,
    pub baseline_peak_pfe: f64,
    pub stressed_peak_pfe: f64,
    pub stressed_wwr_epe: f64,
}

#[derive(Debug, Clone)]
pub struct CounterpartyPortfolioSummary {
    pub trade_count: usize,
    pub incomplete_count: usize,
    pub completeness_ratio: f64,
    pub counterparty_count: usize,
    pub netting_set_count: usize,
    pub total_notional: f64,
    pub gross_current_exposure: f64,
    pub netted_current_exposure: f64,
    pub total_replacement_cost: f64,
    pub total_posted_collateral: f64,
    pub aggregate_epe: f64,
    pub aggregate_effective_epe: f64,
    pub aggregate_peak_pfe: f64,
    pub aggregate_ene: f64,
    pub netting_benefit_pct: f64,
    pub collateral_coverage_pct: f64,
    pub wwr_adjusted_epe: f64,
    pub wwr_uplift_pct: f64,
    pub counterparty_hhi: f64,
    pub top_1_counterparty_share: f64,
    pub pfe_confidence: f64,
}

#[derive(Debug, Clone)]
pub struct WwrSensitivityPoint {
    pub rho: f64,
    pub wwr_epe: f64,
    pub uplift_pct: f64,
}

#[derive(Debug, Clone)]
pub struct CounterpartyRiskAnalysis {
    pub summary: CounterpartyPortfolioSummary,
    pub exposure_profile: Vec<ExposureProfilePoint>,
    pub counterparties: Vec<CounterpartySummaryRow>,
    pub incomplete_trades: Vec<IncompleteTrade>,
    pub stress_scenarios: Vec<CcrStressResult>,
    pub wwr_sensitivity_curve: Vec<WwrSensitivityPoint>,
    pub warnings: Vec<String>,
    pub model_assumptions: Vec<String>,
}

pub fn default_ccr_stress_scenarios() -> Vec<CcrStressScenario> {
    vec![
        CcrStressScenario {
            id: "vol_spike_50".to_string(),
            name: "Market Volatility Surge (+50%)".to_string(),
            description: "1.5x OTC diffusion volatility across rates, FX, and equity derivatives."
                .to_string(),
            volatility_multiplier: 1.5,
            collateral_haircut: 0.0,
            mpor_addon_days: 0,
            wwr_correlation_addon: 0.0,
        },
        CcrStressScenario {
            id: "collateral_haircut_mpor".to_string(),
            name: "Collateral Haircut & Margin Delay (MPOR +10D)".to_string(),
            description: "30% haircut on posted collateral and +10 business days Margin Period of Risk."
                .to_string(),
            volatility_multiplier: 1.2,
            collateral_haircut: 0.30,
            mpor_addon_days: 10,
            wwr_correlation_addon: 0.0,
        },
        CcrStressScenario {
            id: "wrong_way_contagion".to_string(),
            name: "Wrong-Way Contagion & Credit-Market Co-Movement".to_string(),
            description: "1.4x volatility + +0.35 Wrong-Way correlation shift between exposure and default."
                .to_string(),
            volatility_multiplier: 1.4,
            collateral_haircut: 0.15,
            mpor_addon_days: 5,
            wwr_correlation_addon: 0.35,
        },
    ]
}

struct ValidTrade<'a> {
    trade: &'a CounterpartyTrade,
    notional: f64,
    mtm: f64,
    vol: f64,
    maturity: f64,
}

fn time_grid(horizon: f64) -> Vec<(f64, String)> {
    let raw = [
        (0.0, "Spot"),
        (10.0 / 252.0, "2W"),
        (1.0 / 12.0, "1M"),
        (0.25, "3M"),
        (0.5, "6M"),
        (1.0, "1Y"),
        (2.0, "2Y"),
        (3.0, "3Y"),
        (5.0, "5Y"),
    ];
    let mut pts: Vec<(f64, String)> =
        raw.into_iter().filter(|(t, _)| *t <= horizon + 1e-9).map(|(t, lbl)| (t, lbl.to_string())).collect();
    if pts.last().map(|(t, _)| (horizon - t).abs() > 0.05).unwrap_or(true) {
        pts.push((horizon, format!("{horizon:.1}Y")));
    }
    pts
}

fn next_unit_f64(rng: &mut Mt19937_64) -> f64 {
    ((rng.next_u64() >> 11) as f64) / ((1u64 << 53) as f64)
}

fn sample_standard_normal(rng: &mut Mt19937_64) -> f64 {
    // Deterministic Box-Muller using Mt19937_64 uniform draws in (0, 1)
    let u1 = next_unit_f64(rng).clamp(1e-12, 1.0 - 1e-12);
    let u2 = next_unit_f64(rng);
    (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()
}

fn quantile_sorted(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() - 1) as f64 * q.clamp(0.0, 1.0)).round() as usize;
    sorted[idx.min(sorted.len() - 1)]
}

/// Apply CSA margining / collateralization rule to a simulated netting-set MtM at time `t`.
fn collateralized_exposure(
    net_mtm: f64,
    t: f64,
    coll: &CollateralAgreement,
    haircut: f64,
    mpor_addon: u32,
) -> f64 {
    if net_mtm <= 0.0 {
        return 0.0;
    }
    let effective_posted = (coll.posted_collateral * (1.0 - haircut)).max(0.0);
    let effective_ia = (coll.independent_amount * (1.0 - haircut)).max(0.0);
    if t <= 1e-9 {
        // Spot Replacement Cost
        let margin_floor = (coll.csa_threshold + coll.mta - effective_ia).max(0.0);
        let uncollateralized = (net_mtm - effective_posted - effective_ia).max(0.0);
        return uncollateralized.min(net_mtm).max(if net_mtm > margin_floor && effective_posted <= 0.0 {
            net_mtm
        } else {
            uncollateralized
        });
    }
    // Over future horizons with active VM, uncollateralized gap is bounded by threshold + MTA + MPOR diffusion
    let total_mpor_years = (coll.mpor_days + mpor_addon) as f64 / 252.0;
    let mpor_scaling = (total_mpor_years / t.max(total_mpor_years)).sqrt().clamp(0.15, 1.0);
    let vm_offset = if coll.posted_collateral > 0.0 || coll.csa_threshold > 0.0 {
        let target_posted = (net_mtm - coll.csa_threshold - coll.mta).max(0.0) * (1.0 - mpor_scaling);
        effective_posted.max(target_posted * (1.0 - haircut)) + effective_ia
    } else {
        effective_ia
    };
    (net_mtm - vm_offset).max(0.0)
}

/// Analyze Counterparty Credit Risk for a book of OTC derivatives.
pub fn analyze_counterparty_risk(
    trades: &[CounterpartyTrade],
    config: &CounterpartyRiskConfig,
    custom_scenarios: Option<&[CcrStressScenario]>,
) -> Result<CounterpartyRiskAnalysis> {
    if !config.pfe_confidence.is_finite() || config.pfe_confidence <= 0.5 || config.pfe_confidence >= 1.0 {
        return Err(Error::InvalidArgument(format!(
            "pfe_confidence must be in (0.5, 1.0), got {}",
            config.pfe_confidence
        )));
    }
    if !config.horizon_years.is_finite() || config.horizon_years <= 0.0 || config.horizon_years > 30.0 {
        return Err(Error::InvalidArgument(format!(
            "horizon_years must be in (0, 30], got {}",
            config.horizon_years
        )));
    }
    if config.simulations < 100 || config.simulations > 50_000 {
        return Err(Error::InvalidArgument(format!(
            "simulations must be in 100..=50_000, got {}",
            config.simulations
        )));
    }

    let mut valid_trades = Vec::new();
    let mut incomplete_trades = Vec::new();
    let mut warnings = Vec::new();

    for t in trades {
        let mut missing = Vec::new();
        let notional = t.notional.filter(|v| v.is_finite() && *v > 0.0);
        if notional.is_none() {
            missing.push("notional (must be finite and > 0)".to_string());
        }
        let mtm = t.mtm.filter(|v| v.is_finite());
        if mtm.is_none() {
            missing.push("mtm (must be finite)".to_string());
        }
        let vol = t.annualized_volatility.filter(|v| v.is_finite() && *v >= 0.0 && *v <= 5.0);
        if vol.is_none() {
            missing.push("annualized_volatility (must be in [0, 5])".to_string());
        }
        let maturity = t.maturity_years.filter(|v| v.is_finite() && *v > 0.0);
        if maturity.is_none() {
            missing.push("maturity_years (must be > 0)".to_string());
        }
        if !missing.is_empty() {
            incomplete_trades.push(IncompleteTrade {
                trade_id: t.trade_id.clone(),
                counterparty_name: t.counterparty_name.clone(),
                missing_or_invalid_fields: missing,
            });
            continue;
        }
        valid_trades.push(ValidTrade {
            trade: t,
            notional: notional.unwrap(),
            mtm: mtm.unwrap(),
            vol: vol.unwrap(),
            maturity: maturity.unwrap(),
        });
    }

    if !incomplete_trades.is_empty() {
        warnings.push(format!(
            "{} trade(s) excluded from CCR simulation due to missing or invalid notional/MtM/volatility/maturity.",
            incomplete_trades.len()
        ));
    }

    let grid = time_grid(config.horizon_years);
    let baseline = run_ccr_kernel(&valid_trades, &grid, config, 1.0, 0.0, 0, 0.0);

    let scenarios = custom_scenarios.map(|s| s.to_vec()).unwrap_or_else(default_ccr_stress_scenarios);
    let mut stress_results = Vec::with_capacity(scenarios.len());
    for sc in scenarios {
        let stressed = run_ccr_kernel(
            &valid_trades,
            &grid,
            config,
            sc.volatility_multiplier,
            sc.collateral_haircut,
            sc.mpor_addon_days,
            sc.wwr_correlation_addon,
        );
        let epe_pct = if baseline.summary.aggregate_epe > 0.0 {
            (stressed.summary.aggregate_epe - baseline.summary.aggregate_epe) / baseline.summary.aggregate_epe
        } else {
            0.0
        };
        stress_results.push(CcrStressResult {
            scenario: sc,
            baseline_rc: baseline.summary.total_replacement_cost,
            stressed_rc: stressed.summary.total_replacement_cost,
            baseline_epe: baseline.summary.aggregate_epe,
            stressed_epe: stressed.summary.aggregate_epe,
            epe_pct_change: epe_pct,
            baseline_peak_pfe: baseline.summary.aggregate_peak_pfe,
            stressed_peak_pfe: stressed.summary.aggregate_peak_pfe,
            stressed_wwr_epe: stressed.summary.wwr_adjusted_epe,
        });
    }

    let total_inputs = trades.len();
    let completeness_ratio =
        if total_inputs > 0 { valid_trades.len() as f64 / total_inputs as f64 } else { 0.0 };

    let mut out = baseline;
    out.summary.incomplete_count = incomplete_trades.len();
    out.summary.completeness_ratio = completeness_ratio;
    out.incomplete_trades = incomplete_trades;
    out.stress_scenarios = stress_results;
    out.warnings = warnings;
    Ok(out)
}

fn run_ccr_kernel(
    valid_trades: &[ValidTrade<'_>],
    grid: &[(f64, String)],
    config: &CounterpartyRiskConfig,
    vol_mult: f64,
    coll_haircut: f64,
    mpor_addon: u32,
    wwr_addon: f64,
) -> CounterpartyRiskAnalysis {
    let mut by_cp: BTreeMap<String, Vec<&ValidTrade<'_>>> = BTreeMap::new();
    for vt in valid_trades {
        by_cp.entry(vt.trade.counterparty_id.clone()).or_default().push(vt);
    }

    let n_t = grid.len();
    let mut agg_ee = vec![0.0; n_t];
    let mut agg_gross_ee = vec![0.0; n_t];
    let mut agg_pfe95 = vec![0.0; n_t];
    let mut agg_pfe_primary = vec![0.0; n_t];
    let mut agg_ene = vec![0.0; n_t];

    let mut cp_rows = Vec::with_capacity(by_cp.len());
    let mut total_notional = 0.0;
    let mut total_gross_ce = 0.0;
    let mut total_netted_ce = 0.0;
    let mut total_rc = 0.0;
    let mut total_coll = 0.0;
    let mut total_epe = 0.0;
    let mut total_eff_epe = 0.0;
    let mut total_peak_pfe = 0.0;
    let mut total_ene = 0.0;
    let mut total_wwr_epe = 0.0;
    let mut netting_set_total = 0usize;

    let mut rng = Mt19937_64::new(config.seed);

    for (cp_id, cp_trades) in &by_cp {
        let first = cp_trades[0].trade;
        let mut by_ns: BTreeMap<String, Vec<&ValidTrade<'_>>> = BTreeMap::new();
        for vt in cp_trades {
            by_ns.entry(vt.trade.netting_set_id.clone()).or_default().push(*vt);
        }
        netting_set_total += by_ns.len();

        let cp_notional: f64 = cp_trades.iter().map(|t| t.notional).sum();
        let cp_gross_mtm: f64 = cp_trades.iter().map(|t| t.mtm).sum();
        let cp_gross_ce: f64 = cp_trades.iter().map(|t| t.mtm.max(0.0)).sum();

        let mut cp_netted_ce = 0.0;
        let mut cp_rc = 0.0;
        let mut cp_coll = 0.0;
        let mut cp_ee = vec![0.0; n_t];
        let mut cp_gross_ee = vec![0.0; n_t];
        let mut cp_pfe95 = vec![0.0; n_t];
        let mut cp_pfe_prim = vec![0.0; n_t];
        let mut cp_ene = vec![0.0; n_t];
        let mut cp_wwr_epe_acc = 0.0;

        for ns_trades in by_ns.values() {
            let coll = &ns_trades[0].trade.collateral;
            let ns_gross_ce: f64 = ns_trades.iter().map(|t| t.mtm.max(0.0)).sum();
            let ns_net_mtm: f64 = ns_trades.iter().map(|t| t.mtm).sum();
            let ns_ce = if coll.netting_enabled { ns_net_mtm.max(0.0) } else { ns_gross_ce };
            cp_netted_ce += ns_ce;
            cp_coll += coll.posted_collateral * (1.0 - coll_haircut);
            cp_rc += collateralized_exposure(ns_ce, 0.0, coll, coll_haircut, mpor_addon);

            // Simulate paths for this netting set
            let mut ns_ee_vec = vec![0.0; n_t];
            for (ti, (t_yr, _)) in grid.iter().enumerate() {
                let mut pos_samples = Vec::with_capacity(config.simulations);
                let mut neg_sum = 0.0;
                let mut gross_pos_sum = 0.0;
                let mut pos_sum = 0.0;

                for _ in 0..config.simulations {
                    // Common systematic factor + idiosyncratic factor per trade
                    let z_sys = sample_standard_normal(&mut rng);
                    let mut path_net = 0.0;
                    let mut path_gross_pos = 0.0;

                    for vt in ns_trades {
                        let active_t = t_yr.min(vt.maturity);
                        let run_off = if *t_yr >= vt.maturity { 0.0 } else { 1.0 };
                        // Brownian bridge-like profile for swap/forward MtM uncertainty: sqrt(t * (1 - t/M)) + baseline
                        let time_factor = if vt.maturity > 0.0 {
                            (active_t * (1.0 - 0.5 * (active_t / vt.maturity))).max(0.0).sqrt()
                        } else {
                            0.0
                        };
                        let z_idio = sample_standard_normal(&mut rng);
                        let z = 0.65 * z_sys + (1.0 - 0.65_f64 * 0.65).sqrt() * z_idio;
                        let sigma_dollar = vt.notional * vt.vol * vol_mult * time_factor;
                        let v_t = (vt.mtm * run_off) + sigma_dollar * z;

                        path_gross_pos += v_t.max(0.0);
                        if coll.netting_enabled {
                            path_net += v_t;
                        } else {
                            path_net += v_t.max(0.0);
                        }
                    }

                    let exp_pos = collateralized_exposure(path_net, *t_yr, coll, coll_haircut, mpor_addon);
                    pos_samples.push(exp_pos);
                    pos_sum += exp_pos;
                    gross_pos_sum += path_gross_pos;
                    if coll.netting_enabled && path_net < 0.0 {
                        neg_sum += path_net;
                    }
                }

                pos_samples.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                let ee_t = pos_sum / config.simulations as f64;
                ns_ee_vec[ti] = ee_t;
                cp_ee[ti] += ee_t;
                cp_gross_ee[ti] += gross_pos_sum / config.simulations as f64;
                cp_pfe95[ti] += quantile_sorted(&pos_samples, 0.95);
                cp_pfe_prim[ti] += quantile_sorted(&pos_samples, config.pfe_confidence);
                cp_ene[ti] += neg_sum / config.simulations as f64;
            }

            // Wrong-Way Risk multiplier using average ρ across netting set trades
            let avg_rho = (ns_trades.iter().map(|t| t.trade.wrong_way_correlation).sum::<f64>()
                / ns_trades.len() as f64
                + wwr_addon)
                .clamp(-0.95, 0.95);
            let ns_epe = time_weighted_avg(grid, &ns_ee_vec);
            // Analytical WWR adjustment factor: 1 + 0.55 * max(ρ, 0) * (Î¦â»Â¹(0.99)/2.326) + penalty for negative RWR relief
            let wwr_factor = if avg_rho >= 0.0 {
                let z = inv_norm_cdf(0.95).unwrap_or(1.645);
                1.0 + avg_rho * 0.45 * z
            } else {
                (1.0 + avg_rho * 0.15).max(0.85)
            };
            cp_wwr_epe_acc += ns_epe * wwr_factor;
        }

        let mut cp_eff_ee = vec![0.0; n_t];
        let mut run_max = 0.0_f64;
        for i in 0..n_t {
            run_max = run_max.max(cp_ee[i]);
            cp_eff_ee[i] = run_max;
            agg_ee[i] += cp_ee[i];
            agg_gross_ee[i] += cp_gross_ee[i];
            agg_pfe95[i] += cp_pfe95[i];
            agg_pfe_primary[i] += cp_pfe_prim[i];
            agg_ene[i] += cp_ene[i];
        }

        let cp_epe = time_weighted_avg(grid, &cp_ee);
        let cp_eff_epe = time_weighted_avg(grid, &cp_eff_ee);
        let cp_peak_pfe = cp_pfe_prim.iter().copied().fold(0.0_f64, f64::max);
        let cp_agg_ene = time_weighted_avg(grid, &cp_ene);
        let net_benefit = if cp_gross_ce > 0.0 {
            ((cp_gross_ce - cp_netted_ce) / cp_gross_ce).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let wwr_uplift = if cp_epe > 0.0 { (cp_wwr_epe_acc - cp_epe) / cp_epe } else { 0.0 };

        let estimated_cva = cp_trades.iter().find_map(|t| t.trade.counterparty_pd_12m).map(|pd| {
            let lgd = cp_trades.iter().find_map(|t| t.trade.counterparty_lgd).unwrap_or(0.60);
            // Simple unilateral CVA over horizon: LGD * PD_cum * EPE_wwr
            let cum_pd = 1.0 - (1.0 - pd.clamp(0.0, 1.0)).powf(config.horizon_years.min(5.0));
            cp_wwr_epe_acc * lgd * cum_pd
        });

        total_notional += cp_notional;
        total_gross_ce += cp_gross_ce;
        total_netted_ce += cp_netted_ce;
        total_rc += cp_rc;
        total_coll += cp_coll;
        total_epe += cp_epe;
        total_eff_epe += cp_eff_epe;
        total_peak_pfe += cp_peak_pfe;
        total_ene += cp_agg_ene;
        total_wwr_epe += cp_wwr_epe_acc;

        cp_rows.push(CounterpartySummaryRow {
            counterparty_id: cp_id.clone(),
            counterparty_name: first.counterparty_name.clone(),
            sector: first.sector.clone(),
            rating: first.rating.clone(),
            trade_count: cp_trades.len(),
            netting_set_count: by_ns.len(),
            total_notional: cp_notional,
            gross_mtm: cp_gross_mtm,
            current_exposure_gross: cp_gross_ce,
            current_exposure_netted: cp_netted_ce,
            replacement_cost: cp_rc,
            posted_collateral: cp_coll,
            epe: cp_epe,
            effective_epe: cp_eff_epe,
            peak_pfe: cp_peak_pfe,
            ene: cp_agg_ene,
            netting_benefit_pct: net_benefit,
            wwr_adjusted_epe: cp_wwr_epe_acc,
            wwr_uplift_pct: wwr_uplift,
            estimated_cva,
            epe_share: 0.0,
        });
    }

    let mut hhi = 0.0;
    for row in &mut cp_rows {
        row.epe_share = if total_epe > 0.0 { row.epe / total_epe } else { 0.0 };
        hhi += row.epe_share * row.epe_share;
    }
    cp_rows.sort_by(|a, b| b.epe.partial_cmp(&a.epe).unwrap_or(std::cmp::Ordering::Equal));
    let top_1_share = cp_rows.first().map(|r| r.epe_share).unwrap_or(0.0);

    let mut eff_run_max = 0.0_f64;
    let exposure_profile: Vec<ExposureProfilePoint> = grid
        .iter()
        .enumerate()
        .map(|(i, (t, lbl))| {
            eff_run_max = eff_run_max.max(agg_ee[i]);
            ExposureProfilePoint {
                time_years: *t,
                label: lbl.clone(),
                ee: agg_ee[i],
                effective_ee: eff_run_max,
                pfe_95: agg_pfe95[i],
                pfe_primary: agg_pfe_primary[i],
                ene: agg_ene[i],
                gross_ee: agg_gross_ee[i],
            }
        })
        .collect();

    let netting_benefit_pct = if total_gross_ce > 0.0 {
        ((total_gross_ce - total_netted_ce) / total_gross_ce).clamp(0.0, 1.0)
    } else {
        0.0
    };
    let collateral_coverage_pct =
        if total_netted_ce > 0.0 { (total_coll / total_netted_ce).clamp(0.0, 1.0) } else { 0.0 };
    let wwr_uplift_pct = if total_epe > 0.0 { (total_wwr_epe - total_epe) / total_epe } else { 0.0 };

    // Touch norm_cdf so it remains linked cleanly if needed
    let _ = norm_cdf(0.0);

    let z_wwr = inv_norm_cdf(0.95).expect("0.95 is strictly within (0, 1)");
    let wwr_sensitivity_curve = [0.0_f64, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]
        .iter()
        .map(|&rho| {
            let factor = 1.0 + rho * 0.45 * z_wwr;
            WwrSensitivityPoint { rho, wwr_epe: total_epe * factor, uplift_pct: factor - 1.0 }
        })
        .collect();

    CounterpartyRiskAnalysis {
        summary: CounterpartyPortfolioSummary {
            trade_count: valid_trades.len(),
            incomplete_count: 0,
            completeness_ratio: 1.0,
            counterparty_count: cp_rows.len(),
            netting_set_count: netting_set_total,
            total_notional,
            gross_current_exposure: total_gross_ce,
            netted_current_exposure: total_netted_ce,
            total_replacement_cost: total_rc,
            total_posted_collateral: total_coll,
            aggregate_epe: total_epe,
            aggregate_effective_epe: total_eff_epe,
            aggregate_peak_pfe: total_peak_pfe,
            aggregate_ene: total_ene,
            netting_benefit_pct,
            collateral_coverage_pct,
            wwr_adjusted_epe: total_wwr_epe,
            wwr_uplift_pct,
            counterparty_hhi: hhi,
            top_1_counterparty_share: top_1_share,
            pfe_confidence: config.pfe_confidence,
        },
        exposure_profile,
        counterparties: cp_rows,
        incomplete_trades: Vec::new(),
        stress_scenarios: Vec::new(),
        wwr_sensitivity_curve,
        warnings: Vec::new(),
        model_assumptions: vec![
            "Future OTC MtM uncertainty follows a mean-reverting Brownian-bridge diffusion scaled by notional × annualized_volatility × √(t(1 - 0.5t/M)).".to_string(),
            "ISDA close-out netting aggregates positive and negative MtMs within each netting set; without netting, exposure sums max(V_i, 0).".to_string(),
            "CSA collateral reduces exposure above Threshold + MTA subject to Margin Period of Risk (MPOR) call delay.".to_string(),
            "Wrong-Way Risk adjusts EPE using counterparty-specific correlation ρ between exposure and credit quality.".to_string(),
        ],
    }
}

fn time_weighted_avg(grid: &[(f64, String)], values: &[f64]) -> f64 {
    if grid.len() < 2 || values.len() != grid.len() {
        return values.first().copied().unwrap_or(0.0);
    }
    let mut area = 0.0;
    let mut total_dt = 0.0;
    for i in 1..grid.len() {
        let dt = (grid[i].0 - grid[i - 1].0).max(0.0);
        area += 0.5 * (values[i] + values[i - 1]) * dt;
        total_dt += dt;
    }
    if total_dt > 0.0 {
        area / total_dt
    } else {
        0.0
    }
}

/// Explicitly labeled illustrative OTC derivatives book for Counterparty Credit Risk exploration.
pub fn illustrative_counterparty_book() -> Vec<CounterpartyTrade> {
    let origin = "illustrative_sample".to_string();
    let jpm_csa = CollateralAgreement {
        netting_enabled: true,
        posted_collateral: 3_200_000.0,
        csa_threshold: 500_000.0,
        mta: 250_000.0,
        independent_amount: 1_000_000.0,
        mpor_days: 10,
    };
    let barc_csa = CollateralAgreement {
        netting_enabled: true,
        posted_collateral: 1_100_000.0,
        csa_threshold: 1_000_000.0,
        mta: 250_000.0,
        independent_amount: 0.0,
        mpor_days: 10,
    };
    let uncoll_isda = CollateralAgreement {
        netting_enabled: true,
        posted_collateral: 0.0,
        csa_threshold: 0.0,
        mta: 0.0,
        independent_amount: 0.0,
        mpor_days: 20,
    };

    vec![
        CounterpartyTrade {
            trade_id: "OTC-901".to_string(),
            counterparty_id: "CP-JPM".to_string(),
            counterparty_name: "Apex Global Markets Ltd".to_string(),
            sector: "Global Banks".to_string(),
            rating: "A+".to_string(),
            netting_set_id: "NS-APEX-ISDA1".to_string(),
            instrument_type: DerivativeInstrument::InterestRateSwap,
            notional: Some(120_000_000.0),
            mtm: Some(5_400_000.0),
            annualized_volatility: Some(0.035),
            maturity_years: Some(5.0),
            counterparty_pd_12m: Some(0.0022),
            counterparty_lgd: Some(0.60),
            wrong_way_correlation: 0.15,
            collateral: jpm_csa.clone(),
            data_origin: origin.clone(),
        },
        CounterpartyTrade {
            trade_id: "OTC-902".to_string(),
            counterparty_id: "CP-JPM".to_string(),
            counterparty_name: "Apex Global Markets Ltd".to_string(),
            sector: "Global Banks".to_string(),
            rating: "A+".to_string(),
            netting_set_id: "NS-APEX-ISDA1".to_string(),
            instrument_type: DerivativeInstrument::FxForward,
            notional: Some(85_000_000.0),
            mtm: Some(-2_100_000.0),
            annualized_volatility: Some(0.065),
            maturity_years: Some(2.0),
            counterparty_pd_12m: Some(0.0022),
            counterparty_lgd: Some(0.60),
            wrong_way_correlation: 0.10,
            collateral: jpm_csa,
            data_origin: origin.clone(),
        },
        CounterpartyTrade {
            trade_id: "OTC-903".to_string(),
            counterparty_id: "CP-BARC".to_string(),
            counterparty_name: "Thames Clearing & Derivatives".to_string(),
            sector: "Global Banks".to_string(),
            rating: "A".to_string(),
            netting_set_id: "NS-THAMES-ISDA1".to_string(),
            instrument_type: DerivativeInstrument::CreditDefaultSwap,
            notional: Some(60_000_000.0),
            mtm: Some(2_900_000.0),
            annualized_volatility: Some(0.075),
            maturity_years: Some(4.0),
            counterparty_pd_12m: Some(0.0038),
            counterparty_lgd: Some(0.60),
            wrong_way_correlation: 0.45,
            collateral: barc_csa,
            data_origin: origin.clone(),
        },
        CounterpartyTrade {
            trade_id: "OTC-904".to_string(),
            counterparty_id: "CP-MERIDIAN".to_string(),
            counterparty_name: "Meridian Energy Trading Corp".to_string(),
            sector: "Commodities & Energy".to_string(),
            rating: "BBB".to_string(),
            netting_set_id: "NS-MERIDIAN-UNCOLL".to_string(),
            instrument_type: DerivativeInstrument::CommoditySwap,
            notional: Some(40_000_000.0),
            mtm: Some(3_100_000.0),
            annualized_volatility: Some(0.140),
            maturity_years: Some(3.0),
            counterparty_pd_12m: Some(0.0110),
            counterparty_lgd: Some(0.55),
            wrong_way_correlation: 0.30,
            collateral: uncoll_isda,
            data_origin: origin.clone(),
        },
        CounterpartyTrade {
            trade_id: "OTC-905".to_string(),
            counterparty_id: "CP-SOLARIS".to_string(),
            counterparty_name: "Solaris Quantitative Fund".to_string(),
            sector: "Asset Management".to_string(),
            rating: "BB+".to_string(),
            netting_set_id: "NS-SOLARIS-GROSS".to_string(),
            instrument_type: DerivativeInstrument::EquitySwap,
            notional: Some(50_000_000.0),
            mtm: Some(1_650_000.0),
            annualized_volatility: Some(0.110),
            maturity_years: Some(2.5),
            counterparty_pd_12m: Some(0.0185),
            counterparty_lgd: Some(0.65),
            wrong_way_correlation: 0.25,
            collateral: CollateralAgreement {
                netting_enabled: false,
                posted_collateral: 750_000.0,
                csa_threshold: 250_000.0,
                mta: 100_000.0,
                independent_amount: 500_000.0,
                mpor_days: 10,
            },
            data_origin: origin,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn netting_reduces_current_exposure_and_pfe_exceeds_ee() {
        let book = illustrative_counterparty_book();
        let cfg = CounterpartyRiskConfig::default();
        let res = analyze_counterparty_risk(&book, &cfg, None).unwrap();

        assert_eq!(res.summary.trade_count, 5);
        assert_eq!(res.summary.incomplete_count, 0);
        // Netted CE must be strictly less than Gross CE because OTC-902 has negative MtM (-2.1M)
        assert!(res.summary.netted_current_exposure < res.summary.gross_current_exposure);
        assert!(res.summary.netting_benefit_pct > 0.0);
        // Peak PFE must exceed EPE, and EPE must be positive
        assert!(res.summary.aggregate_peak_pfe > res.summary.aggregate_epe);
        assert!(res.summary.aggregate_epe > 0.0);
        // ENE must be <= 0
        assert!(res.summary.aggregate_ene <= 0.0);
        // WWR uplift is positive because wrong_way_correlation > 0
        assert!(res.summary.wwr_adjusted_epe > res.summary.aggregate_epe);
    }

    #[test]
    fn stress_scenarios_increase_pfe_and_epe() {
        let book = illustrative_counterparty_book();
        let res = analyze_counterparty_risk(&book, &CounterpartyRiskConfig::default(), None).unwrap();
        for sc in &res.stress_scenarios {
            assert!(sc.stressed_epe > sc.baseline_epe);
            assert!(sc.stressed_peak_pfe > sc.baseline_peak_pfe);
        }
    }

    #[test]
    fn incomplete_trades_are_excluded_not_fabricated() {
        let mut book = illustrative_counterparty_book();
        book.push(CounterpartyTrade {
            trade_id: "OTC-BAD".to_string(),
            counterparty_id: "CP-BAD".to_string(),
            counterparty_name: "Missing Trade Inputs".to_string(),
            sector: "Banks".to_string(),
            rating: "NR".to_string(),
            netting_set_id: "NS-BAD".to_string(),
            instrument_type: DerivativeInstrument::InterestRateSwap,
            notional: None,
            mtm: None,
            annualized_volatility: None,
            maturity_years: None,
            counterparty_pd_12m: None,
            counterparty_lgd: None,
            wrong_way_correlation: 0.0,
            collateral: CollateralAgreement::default(),
            data_origin: "user_input".to_string(),
        });
        let res = analyze_counterparty_risk(&book, &CounterpartyRiskConfig::default(), None).unwrap();
        assert_eq!(res.summary.trade_count, 5);
        assert_eq!(res.summary.incomplete_count, 1);
        assert_eq!(res.incomplete_trades[0].trade_id, "OTC-BAD");
    }

    #[test]
    fn zero_collateral_book_matches_netted_current_exposure() {
        let mut book = illustrative_counterparty_book();
        for t in &mut book {
            t.collateral.posted_collateral = 0.0;
            t.collateral.independent_amount = 0.0;
        }
        let res = analyze_counterparty_risk(&book, &CounterpartyRiskConfig::default(), None).unwrap();
        assert!((res.summary.total_posted_collateral - 0.0).abs() < 1e-6);
        assert!((res.summary.total_replacement_cost - res.summary.netted_current_exposure).abs() < 1e-6);
    }

    #[test]
    fn pure_negative_mtm_book_has_zero_rc_and_negative_ene() {
        let mut trade = illustrative_counterparty_book().into_iter().next().unwrap();
        trade.mtm = Some(-5_000_000.0);
        trade.collateral.posted_collateral = 0.0;
        let res = analyze_counterparty_risk(&[trade], &CounterpartyRiskConfig::default(), None).unwrap();
        assert!((res.summary.total_replacement_cost - 0.0).abs() < 1e-6);
        assert!(res.summary.aggregate_ene < 0.0);
    }

    #[test]
    fn single_trade_netting_set_has_unit_hhi_and_zero_netting_benefit() {
        let trade = illustrative_counterparty_book().into_iter().next().unwrap();
        let res = analyze_counterparty_risk(&[trade], &CounterpartyRiskConfig::default(), None).unwrap();
        assert!((res.summary.counterparty_hhi - 1.0).abs() < 1e-6);
        assert!((res.summary.netting_benefit_pct - 0.0).abs() < 1e-6);
    }

    #[test]
    fn boundary_mpor_zero_vs_twenty_days_is_monotonic() {
        let mut book_0d = illustrative_counterparty_book();
        let mut book_20d = book_0d.clone();
        for t in &mut book_0d {
            t.collateral.mpor_days = 0;
        }
        for t in &mut book_20d {
            t.collateral.mpor_days = 20;
        }
        let res_0d = analyze_counterparty_risk(&book_0d, &CounterpartyRiskConfig::default(), None).unwrap();
        let res_20d = analyze_counterparty_risk(&book_20d, &CounterpartyRiskConfig::default(), None).unwrap();
        assert!(res_20d.summary.aggregate_peak_pfe >= res_0d.summary.aggregate_peak_pfe);
    }
}
