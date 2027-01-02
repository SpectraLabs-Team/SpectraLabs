//! Correlated Monte Carlo simulation via Gaussian and Student-t copulas.
//!
//! Standard-library only: zero external dependencies.

use spectra_core::{Error, Result};

use crate::portfolio::{Asset, Portfolio};
use crate::returns::cholesky;
use crate::rng::{Mt19937_64, PolarNormal};

/// Copula dependence model across assets.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub enum DependenceModel {
    /// 1-factor aggregate position (legacy baseline for golden parity).
    #[default]
    Aggregate,
    /// Gaussian copula on per-asset paths using Cholesky factor.
    GaussianCopula,
    /// Student-t copula to capture joint tail dependence.
    TCopula {
        /// Degrees of freedom parameter (typically 3 to 10).
        degrees_of_freedom: u32,
    },
    /// Clayton Archimedean copula modeling asymmetric lower tail crash dependence.
    ClaytonCopula {
        /// Dependence parameter $\theta > 0$.
        theta: f64,
    },
}

impl DependenceModel {
    /// Checks the model's parameters: Student-t needs `degrees_of_freedom >= 1`, Clayton needs a
    /// finite `theta > 0`. Out-of-range values are refused, never adjusted.
    ///
    /// # Errors
    /// [`Error::InvalidArgument`] naming the parameter and the bad value.
    pub fn validate(&self) -> Result<()> {
        match *self {
            Self::TCopula { degrees_of_freedom } if degrees_of_freedom < 1 => Err(Error::InvalidArgument(
                format!("t_copula degrees_of_freedom must be at least 1, got {degrees_of_freedom}"),
            )),
            Self::ClaytonCopula { theta } if !(theta > 0.0 && theta.is_finite()) => {
                Err(Error::InvalidArgument(format!("clayton theta must be finite and > 0, got {theta}")))
            }
            _ => Ok(()),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Aggregate => "aggregate",
            Self::GaussianCopula => "gaussian_copula",
            Self::TCopula { .. } => "t_copula",
            Self::ClaytonCopula { .. } => "clayton_copula",
        }
    }

    pub fn parse(s: &str) -> Result<Self> {
        let (name, param) = match s.split_once(':') {
            Some((m, p)) => (m.trim(), Some(p.trim())),
            None => (s.trim(), None),
        };
        match name.to_ascii_lowercase().as_str() {
            "aggregate" | "single_factor" => Ok(Self::Aggregate),
            "gaussian" | "gaussian_copula" | "copula" => Ok(Self::GaussianCopula),
            "t_copula" | "student_t" | "t" => {
                let Some(p) = param else {
                    return Err(Error::InvalidArgument(
                        "t_copula requires degrees_of_freedom (dof) parameter (e.g. t_copula:4)".into(),
                    ));
                };
                let dof_f: f64 = p.parse().map_err(|_| {
                    Error::InvalidArgument(format!("invalid degrees_of_freedom for t_copula: {p}"))
                })?;
                if dof_f < 1.0 {
                    return Err(Error::InvalidArgument(
                        "degrees_of_freedom must be at least 1".into(),
                    ));
                }
                if dof_f.fract() != 0.0 || dof_f > u32::MAX as f64 {
                    return Err(Error::InvalidArgument(format!(
                        "invalid degrees_of_freedom for t_copula: {p}"
                    )));
                }
                let dof = dof_f as u32;
                Ok(Self::TCopula {
                    degrees_of_freedom: dof,
                })
            }
            "clayton" | "clayton_copula" => {
                let Some(p) = param else {
                    return Err(Error::InvalidArgument(
                        "clayton requires theta parameter (e.g. clayton:2.0)".into(),
                    ));
                };
                let theta: f64 = p.parse().map_err(|_| {
                    Error::InvalidArgument(format!("invalid theta for clayton: {p}"))
                })?;
                if !(theta >= 0.1 && theta.is_finite()) {
                    return Err(Error::InvalidArgument(
                        "theta must be at least 0.1".into(),
                    ));
                }
                Ok(Self::ClaytonCopula { theta })
            }
            _ => Err(Error::InvalidArgument(format!(
                "Unknown dependence model: {s} (use aggregate, gaussian_copula, t_copula:<dof>, or clayton_copula:<theta>)"
            ))),
        }
    }
}

/// Risk contribution breakdown for a single position.
#[derive(Debug, Clone, PartialEq)]
pub struct PositionRiskContribution {
    /// Asset symbol.
    pub symbol: String,
    /// Position value.
    pub position_value: f64,
    /// Gross exposure weight.
    pub weight: f64,
    /// Component VaR in currency units.
    pub component_var: f64,
    /// Component CVaR (Euler allocation) in currency units.
    pub component_cvar: f64,
    /// Percentage share of portfolio CVaR [0.0, 1.0].
    pub cvar_contribution_pct: f64,
}

/// Result of correlated simulation across assets.
#[derive(Debug, Clone, PartialEq)]
pub struct CorrelatedSimulationResult {
    /// One portfolio loss per path (positive = loss).
    pub portfolio_losses: Vec<f64>,
    /// Per-asset losses: asset_losses[asset_index][path_index].
    pub asset_losses: Vec<Vec<f64>>,
    /// Position-level risk attribution.
    pub contributions: Vec<PositionRiskContribution>,
    /// Dependence model used.
    pub model: DependenceModel,
    /// Paths simulated.
    pub simulations_run: u64,
    /// Paths dropped due to NaN.
    pub dropped_nan_paths: u64,
    /// Execution wall time in milliseconds.
    pub elapsed_ms: f64,
}

/// Run correlated Monte Carlo simulation for a portfolio.
pub fn simulate_correlated(
    portfolio: &Portfolio,
    correlation: Option<&[Vec<f64>]>,
    model: DependenceModel,
    simulations: u64,
    seed: u64,
    horizon_years: f64,
    confidence: f64,
) -> Result<CorrelatedSimulationResult> {
    let start = std::time::Instant::now();
    portfolio.validate()?;
    model.validate()?;
    if simulations == 0 {
        return Err(Error::InvalidArgument("simulations must be > 0".into()));
    }
    if !(confidence > 0.0 && confidence < 1.0) {
        return Err(Error::InvalidArgument("confidence must be in (0, 1)".into()));
    }
    if !(horizon_years > 0.0 && horizon_years.is_finite()) {
        return Err(Error::InvalidArgument("horizon_years must be > 0".into()));
    }

    let assets = portfolio.assets();
    let n_assets = assets.len();
    if n_assets == 0 {
        return Err(Error::InvalidArgument("portfolio is empty".into()));
    }

    let chol = if let Some(corr) = correlation {
        if corr.len() != n_assets {
            return Err(Error::InvalidArgument(format!(
                "Correlation matrix dimension {} does not match asset count {n_assets}",
                corr.len()
            )));
        }
        for (row_idx, row) in corr.iter().enumerate() {
            if row.len() != n_assets {
                return Err(Error::InvalidArgument(format!(
                    "Correlation row {row_idx} length {} does not match asset count {n_assets}",
                    row.len()
                )));
            }
            if row.iter().any(|v| v.is_nan()) {
                return Err(Error::InvalidArgument(format!("Correlation row {row_idx} contains NaN")));
            }
        }
        cholesky(corr)?
    } else if n_assets > 1 {
        return Err(Error::Data("missing correlation matrix for multi-asset copula simulation".into()));
    } else {
        vec![vec![1.0]]
    };

    let mut rng = Mt19937_64::new(seed);
    let mut normal = PolarNormal::new();

    let n_paths = usize::try_from(simulations).map_err(|_| Error::Overflow)?;
    let mut portfolio_losses = Vec::with_capacity(n_paths);
    let mut asset_losses = vec![Vec::with_capacity(n_paths); n_assets];
    let mut dropped_nan_paths = 0u64;

    let mut drift_terms = Vec::with_capacity(n_assets);
    let mut diffusions = Vec::with_capacity(n_assets);
    let mut initial_values = Vec::with_capacity(n_assets);

    for asset in assets {
        if asset.volatility <= 0.0 || !asset.volatility.is_finite() {
            return Err(Error::Data(format!(
                "asset {} has non-positive or non-finite volatility ({})",
                asset.symbol, asset.volatility
            )));
        }
        let vol = asset.volatility;
        let drift = 0.0;
        let drift_term = (drift - 0.5 * vol * vol) * horizon_years;
        let diffusion = vol * horizon_years.sqrt();
        drift_terms.push(drift_term);
        diffusions.push(diffusion);
        initial_values.push(asset.value());
    }

    let mut z_vec = vec![0.0; n_assets];
    let mut x_vec = vec![0.0; n_assets];

    for _path_idx in 0..n_paths {
        if n_assets == 1 {
            let mut z = normal.sample(&mut rng);
            // The Student-t model must fatten the tails of a single-asset book too, not
            // silently collapse to the normal answer (D-026). Scale the normal draw by an
            // independent chi-squared(nu) factor to get a unit-variance t_nu marginal, the
            // same transform the multi-asset t-copula applies to each component.
            if let DependenceModel::TCopula { degrees_of_freedom } = model {
                let nu = degrees_of_freedom;
                let mut sum_sq = 0.0;
                for _ in 0..nu {
                    let u = normal.sample(&mut rng);
                    sum_sq += u * u;
                }
                let norm = if nu > 2 { ((nu - 2) as f64 / nu as f64).sqrt() } else { 1.0 };
                z *= norm * (nu as f64 / sum_sq.max(1e-12)).sqrt();
            }
            let terminal = initial_values[0] * (drift_terms[0] + diffusions[0] * z).exp();
            let loss = initial_values[0] - terminal;
            if loss.is_nan() {
                dropped_nan_paths += 1;
            } else {
                portfolio_losses.push(loss);
                asset_losses[0].push(loss);
            }
            continue;
        }

        for z in &mut z_vec {
            *z = normal.sample(&mut rng);
        }

        match model {
            DependenceModel::TCopula { degrees_of_freedom } => {
                let nu = degrees_of_freedom;
                let mut sum_sq = 0.0;
                for _ in 0..nu {
                    let u = normal.sample(&mut rng);
                    sum_sq += u * u;
                }
                let norm = if nu > 2 { ((nu - 2) as f64 / nu as f64).sqrt() } else { 1.0 };
                let scale = norm * (nu as f64 / sum_sq.max(1e-12)).sqrt();
                for z in &mut z_vec {
                    *z *= scale;
                }
            }
            DependenceModel::ClaytonCopula { theta } => {
                // Marshall-Olkin Gamma-frailty algorithm for Clayton copula with exact N(0,1) marginals.
                let inv_th = 1.0 / theta;
                let frailty = sample_gamma(inv_th, &mut rng, &mut normal).max(1e-12);
                for x in &mut x_vec {
                    let u_exp: f64 = rng.canonical().clamp(1e-15, 1.0 - 1e-15);
                    let e_i = -u_exp.ln();
                    let u_i: f64 = (1.0_f64 + e_i / frailty).powf(-inv_th).clamp(1e-12, 1.0 - 1e-12);
                    *x = crate::credit::inv_norm_cdf(u_i)?;
                }
                // Marginals are already coupled via the Clayton frailty; skip Gaussian Cholesky.
                let mut port_loss = 0.0;
                let mut path_has_nan = false;
                let mut path_asset_losses = Vec::with_capacity(n_assets);
                for i in 0..n_assets {
                    let terminal = initial_values[i] * (drift_terms[i] + diffusions[i] * x_vec[i]).exp();
                    let loss = initial_values[i] - terminal;
                    if loss.is_nan() {
                        path_has_nan = true;
                        break;
                    }
                    port_loss += loss;
                    path_asset_losses.push(loss);
                }
                if path_has_nan {
                    dropped_nan_paths += 1;
                } else {
                    portfolio_losses.push(port_loss);
                    for (i, loss) in path_asset_losses.into_iter().enumerate() {
                        asset_losses[i].push(loss);
                    }
                }
                continue;
            }
            DependenceModel::Aggregate | DependenceModel::GaussianCopula => {}
        }

        for i in 0..n_assets {
            let mut sum = 0.0;
            for j in 0..=i {
                sum += chol[i][j] * z_vec[j];
            }
            x_vec[i] = sum;
        }

        let mut port_loss = 0.0;
        let mut path_has_nan = false;
        let mut path_asset_losses = Vec::with_capacity(n_assets);
        for i in 0..n_assets {
            let terminal = initial_values[i] * (drift_terms[i] + diffusions[i] * x_vec[i]).exp();
            let loss = initial_values[i] - terminal;
            if loss.is_nan() {
                path_has_nan = true;
                break;
            }
            path_asset_losses.push(loss);
            port_loss += loss;
        }

        if path_has_nan || port_loss.is_nan() {
            dropped_nan_paths += 1;
        } else {
            portfolio_losses.push(port_loss);
            for i in 0..n_assets {
                asset_losses[i].push(path_asset_losses[i]);
            }
        }
    }

    if portfolio_losses.is_empty() {
        return Err(Error::NumericalValidation("All Monte Carlo paths produced NaN".into()));
    }

    let contributions = compute_risk_contributions(assets, &portfolio_losses, &asset_losses, confidence);

    Ok(CorrelatedSimulationResult {
        portfolio_losses,
        asset_losses,
        contributions,
        model,
        simulations_run: simulations,
        dropped_nan_paths,
        elapsed_ms: start.elapsed().as_secs_f64() * 1e3,
    })
}

/// Compute Component VaR and Component CVaR (Euler allocation) for each asset.
pub fn compute_risk_contributions(
    assets: &[Asset],
    portfolio_losses: &[f64],
    asset_losses: &[Vec<f64>],
    confidence: f64,
) -> Vec<PositionRiskContribution> {
    let n = portfolio_losses.len();
    if n == 0 || assets.is_empty() {
        return Vec::new();
    }

    let mut indexed: Vec<(usize, f64)> = portfolio_losses.iter().copied().enumerate().collect();
    indexed.sort_by(|a, b| a.1.total_cmp(&b.1));

    let var_idx = ((confidence * (n - 1) as f64).floor() as usize).min(n - 1);
    let port_var = indexed[var_idx].1;

    let tail_indices: Vec<usize> =
        indexed.iter().filter(|(_, loss)| *loss >= port_var).map(|(i, _)| *i).collect();
    let tail_len = tail_indices.len().max(1);

    let half_band = (n / 100).clamp(1, 50);
    let band_start = var_idx.saturating_sub(half_band);
    let band_end = (var_idx + half_band).min(n - 1);
    let band_indices: Vec<usize> = indexed[band_start..=band_end].iter().map(|(i, _)| *i).collect();
    let band_len = band_indices.len().max(1);

    let gross_total: f64 = assets.iter().map(|a| a.value().abs()).sum();
    let port_cvar = tail_indices.iter().map(|&idx| portfolio_losses[idx]).sum::<f64>() / tail_len as f64;

    let mut contributions = Vec::with_capacity(assets.len());

    for (i, asset) in assets.iter().enumerate() {
        let weight = if gross_total > 0.0 { asset.value().abs() / gross_total } else { 0.0 };
        let comp_cvar: f64 =
            tail_indices.iter().map(|&idx| asset_losses[i][idx]).sum::<f64>() / tail_len as f64;
        let comp_var: f64 =
            band_indices.iter().map(|&idx| asset_losses[i][idx]).sum::<f64>() / band_len as f64;
        let pct = if port_cvar.abs() > 1e-9 { comp_cvar / port_cvar } else { 0.0 };

        contributions.push(PositionRiskContribution {
            symbol: asset.symbol.clone(),
            position_value: asset.value(),
            weight,
            component_var: comp_var,
            component_cvar: comp_cvar,
            cvar_contribution_pct: pct,
        });
    }

    contributions
}

/// Marsaglia-Tsang sampler for Gamma(shape, 1) with Ahrens-Dieter boost for shape < 1.
fn sample_gamma(shape: f64, rng: &mut Mt19937_64, normal: &mut PolarNormal) -> f64 {
    if shape < 1.0 {
        let g = sample_gamma(shape + 1.0, rng, normal);
        let u: f64 = rng.canonical().clamp(1e-15, 1.0);
        return g * u.powf(1.0 / shape);
    }
    let d = shape - 1.0 / 3.0;
    let c = 1.0 / (9.0 * d).sqrt();
    loop {
        let x = normal.sample(rng);
        let v = (1.0 + c * x).powi(3);
        if v <= 0.0 {
            continue;
        }
        let u: f64 = rng.canonical().clamp(1e-15, 1.0);
        let x2 = x * x;
        if u < 1.0 - 0.0331 * x2 * x2 {
            return d * v;
        }
        if u.ln() < 0.5 * x2 + d * (1.0 - v + v.ln()) {
            return d * v;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::returns::correlation;
    use crate::simulation::{run_reference, SimulationTask};

    #[test]
    fn test_single_asset_matches_reference_kernel() {
        let mut p = Portfolio::new();
        p.add_asset_with_volatility("AAPL", 1000.0, 190.0, 0.25);

        let n_sims = 10_000;
        let seed = 42;
        let horizon = 1.0 / 252.0;

        let res = simulate_correlated(&p, None, DependenceModel::GaussianCopula, n_sims, seed, horizon, 0.99)
            .unwrap();

        let ref_task = SimulationTask {
            num_paths: n_sims,
            seed,
            drift: 0.0,
            volatility: 0.25,
            initial_value: 190_000.0,
            horizon_years: horizon,
        };
        let ref_res = run_reference(&ref_task).unwrap();

        assert_eq!(res.portfolio_losses.len(), ref_res.terminal_losses.len());
        for (a, b) in res.portfolio_losses.iter().zip(&ref_res.terminal_losses) {
            assert!((a - b).abs() < 1e-10, "single asset loss must match reference: {a} vs {b}");
        }
    }

    #[test]
    fn test_simulated_correlations_match_input_within_tolerance() {
        let mut p = Portfolio::new();
        p.add_asset_with_volatility("A", 10.0, 100.0, 0.20).add_asset_with_volatility("B", 10.0, 100.0, 0.30);

        let target_rho = 0.70;
        let corr_matrix = vec![vec![1.0, target_rho], vec![target_rho, 1.0]];

        let n_sims = 50_000;
        let seed = 12345;
        let res = simulate_correlated(
            &p,
            Some(&corr_matrix),
            DependenceModel::GaussianCopula,
            n_sims,
            seed,
            1.0 / 252.0,
            0.99,
        )
        .unwrap();

        let sim_rho = correlation(&res.asset_losses[0], &res.asset_losses[1]).unwrap();
        assert!(
            (sim_rho - target_rho).abs() < 0.02,
            "Simulated correlation {sim_rho} should match target {target_rho} within 0.02"
        );
    }

    #[test]
    fn test_component_cvar_sums_to_portfolio_cvar() {
        let mut p = Portfolio::new();
        p.add_asset_with_volatility("A", 10.0, 100.0, 0.20)
            .add_asset_with_volatility("B", 20.0, 50.0, 0.30)
            .add_asset_with_volatility("C", 15.0, 80.0, 0.25);

        let corr_matrix = vec![vec![1.0, 0.5, 0.2], vec![0.5, 1.0, 0.3], vec![0.2, 0.3, 1.0]];

        let res = simulate_correlated(
            &p,
            Some(&corr_matrix),
            DependenceModel::GaussianCopula,
            20_000,
            999,
            1.0 / 252.0,
            0.99,
        )
        .unwrap();

        let mut sorted = res.portfolio_losses.clone();
        sorted.sort_by(f64::total_cmp);
        let var_idx = (0.99 * (sorted.len() - 1) as f64).floor() as usize;
        let var = sorted[var_idx];
        let tail: Vec<f64> = sorted.iter().copied().filter(|&l| l >= var).collect();
        let port_cvar = tail.iter().sum::<f64>() / tail.len() as f64;

        let sum_comp_cvar: f64 = res.contributions.iter().map(|c| c.component_cvar).sum();
        assert!(
            (sum_comp_cvar - port_cvar).abs() < 1e-6,
            "Sum of Euler component CVaRs ({sum_comp_cvar}) must equal portfolio CVaR ({port_cvar})"
        );

        let sum_pct: f64 = res.contributions.iter().map(|c| c.cvar_contribution_pct).sum();
        assert!((sum_pct - 1.0).abs() < 1e-6);
    }

    #[test]
    fn test_clayton_copula_amplifies_downside_cvar() {
        let mut p = Portfolio::new();
        p.add_asset_with_volatility("A", 10.0, 100.0, 0.20).add_asset_with_volatility("B", 10.0, 100.0, 0.20);

        let corr_matrix = vec![vec![1.0, 0.4], vec![0.4, 1.0]];

        let res_gauss = simulate_correlated(
            &p,
            Some(&corr_matrix),
            DependenceModel::GaussianCopula,
            10_000,
            42,
            1.0 / 252.0,
            0.99,
        )
        .unwrap();

        let res_clayton = simulate_correlated(
            &p,
            Some(&corr_matrix),
            DependenceModel::ClaytonCopula { theta: 2.0 },
            10_000,
            42,
            1.0 / 252.0,
            0.99,
        )
        .unwrap();

        let cvar_gauss: f64 = res_gauss.contributions.iter().map(|c| c.component_cvar).sum();
        let cvar_clayton: f64 = res_clayton.contributions.iter().map(|c| c.component_cvar).sum();

        assert!(
            cvar_clayton > cvar_gauss,
            "Clayton lower tail crash dependence must produce higher CVaR ({cvar_clayton}) than Gaussian ({cvar_gauss})"
        );
    }

    #[test]
    fn test_copula_parse_requires_parameters() {
        // Missing parameter errors
        match DependenceModel::parse("t_copula") {
            Err(Error::InvalidArgument(msg)) => {
                assert!(msg.contains("degrees_of_freedom") || msg.contains("dof"));
            }
            other => panic!("expected Error::InvalidArgument naming dof, got {other:?}"),
        }
        match DependenceModel::parse("clayton") {
            Err(Error::InvalidArgument(msg)) => {
                assert!(msg.contains("theta"));
            }
            other => panic!("expected Error::InvalidArgument naming theta, got {other:?}"),
        }

        // dof 0.5 and theta 0.05 return error
        assert!(matches!(DependenceModel::parse("t_copula:0.5"), Err(Error::InvalidArgument(_))));
        assert!(matches!(DependenceModel::parse("clayton:0.05"), Err(Error::InvalidArgument(_))));

        // Valid parses
        assert_eq!(
            DependenceModel::parse("t_copula:4").unwrap(),
            DependenceModel::TCopula { degrees_of_freedom: 4 }
        );
        assert_eq!(
            DependenceModel::parse("clayton:2.0").unwrap(),
            DependenceModel::ClaytonCopula { theta: 2.0 }
        );
    }
}
