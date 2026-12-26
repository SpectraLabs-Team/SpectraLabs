//! Property checks and silent-default characterisation for copula models in `spectra-risk`.
//!
//! Covers:
//! - Gaussian copula: standard normal margins after log-return transform, and sample correlation
//!   matching the input target within tolerance over a large N paths.
//! - Student-t copula: heavy-tailed margins generated via sqrt(nu / chi2) scaling; amplified
//!   extreme tail events and higher CVaR relative to Gaussian copula.
//! - Clayton copula: downside CVaR amplification under the current non-standard construction.
//! - Silent defaults / unvalidated fallback behaviour (documented findings for Task 7/8).

use std::collections::HashMap;

use spectra_core::Error;
use spectra_risk::copula::{simulate_correlated, DependenceModel};
use spectra_risk::enforcement::{PortfolioSnapshot, PositionSnapshot};
use spectra_risk::portfolio::Portfolio;
use spectra_risk::returns::{correlation, mean, variance};
use spectra_risk::DEFAULT_VOLATILITY;

/// Reconstruct correlated standard normal variate x from asset loss:
///   terminal = initial * exp(drift_term + diffusion * x)
///   loss = initial - terminal => terminal / initial = 1 - loss / initial
///   x = (ln(1 - loss / initial) - drift_term) / diffusion
fn reconstruct_standard_variate(loss: f64, initial_value: f64, vol: f64, horizon_years: f64) -> f64 {
    let drift_term = -0.5 * vol * vol * horizon_years;
    let diffusion = vol * horizon_years.sqrt();
    let ret = (1.0 - loss / initial_value).ln();
    (ret - drift_term) / diffusion
}

#[test]
fn test_gaussian_copula_margins_and_target_correlation() {
    // Property check: Gaussian copula margins and correlation.
    // Over N = 50_000 paths:
    // - Reconstructed standard normal draws x_i have sample mean within [-0.025, 0.025]
    //   and sample variance within [0.96, 1.04] (standard error on mean ~ 1/sqrt(N) = 0.0045,
    //   standard error on variance ~ sqrt(2/N) = 0.0063; tolerance 0.04 is > 6 sigma).
    // - Sample correlation between x_0 and x_1 is within tolerance 0.020 of target rho = 0.60
    //   (standard error on correlation is (1 - rho^2)/sqrt(N) = 0.00286; tolerance is ~ 7 sigma).
    // - Margin distributions: empirical normal fractions match standard normal theory:
    //     P(x < 0) in [0.485, 0.515] (theory 0.500)
    //     P(|x| <= 1.0) in [0.665, 0.700] (theory 0.6827)
    //     P(|x| <= 2.0) in [0.940, 0.970] (theory 0.9545)
    //     P(|x| <= 3.0) in [0.990, 1.000] (theory 0.9973)
    let n_sims = 50_000;
    let seed = 42;
    let horizon = 1.0 / 252.0;
    let target_rho = 0.60;

    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.30);

    let corr_matrix = vec![vec![1.0, target_rho], vec![target_rho, 1.0]];

    let res = simulate_correlated(
        &p,
        Some(&corr_matrix),
        DependenceModel::GaussianCopula,
        n_sims,
        seed,
        horizon,
        0.99,
    )
    .expect("Gaussian copula simulation should succeed");

    let initial_a = 1_000.0;
    let initial_b = 1_000.0;
    let vol_a = 0.20;
    let vol_b = 0.30;

    let x_a: Vec<f64> = res.asset_losses[0]
        .iter()
        .map(|&loss| reconstruct_standard_variate(loss, initial_a, vol_a, horizon))
        .collect();
    let x_b: Vec<f64> = res.asset_losses[1]
        .iter()
        .map(|&loss| reconstruct_standard_variate(loss, initial_b, vol_b, horizon))
        .collect();

    // Check normal margins for Asset A
    let mean_a = mean(&x_a);
    let var_a = variance(&x_a);
    assert!(
        (-0.025..=0.025).contains(&mean_a),
        "Asset A sample mean {mean_a} should be near 0.0 within tolerance 0.025"
    );
    assert!(
        (0.96..=1.04).contains(&var_a),
        "Asset A sample variance {var_a} should be near 1.0 within tolerance 0.04"
    );

    // Check normal margins for Asset B
    let mean_b = mean(&x_b);
    let var_b = variance(&x_b);
    assert!(
        (-0.025..=0.025).contains(&mean_b),
        "Asset B sample mean {mean_b} should be near 0.0 within tolerance 0.025"
    );
    assert!(
        (0.96..=1.04).contains(&var_b),
        "Asset B sample variance {var_b} should be near 1.0 within tolerance 0.04"
    );

    // Empirical quantile / tail fractions for Asset A
    let n = x_a.len() as f64;
    let frac_neg = x_a.iter().filter(|&&v| v < 0.0).count() as f64 / n;
    let frac_1sigma = x_a.iter().filter(|&&v| v.abs() <= 1.0).count() as f64 / n;
    let frac_2sigma = x_a.iter().filter(|&&v| v.abs() <= 2.0).count() as f64 / n;
    let frac_3sigma = x_a.iter().filter(|&&v| v.abs() <= 3.0).count() as f64 / n;

    assert!((0.485..=0.515).contains(&frac_neg), "P(x < 0) was {frac_neg}, expected in [0.485, 0.515]");
    assert!(
        (0.665..=0.700).contains(&frac_1sigma),
        "P(|x| <= 1.0) was {frac_1sigma}, expected in [0.665, 0.700]"
    );
    assert!(
        (0.940..=0.970).contains(&frac_2sigma),
        "P(|x| <= 2.0) was {frac_2sigma}, expected in [0.940, 0.970]"
    );
    assert!(
        (0.990..=1.000).contains(&frac_3sigma),
        "P(|x| <= 3.0) was {frac_3sigma}, expected in [0.990, 1.000]"
    );

    // Sample correlation between reconstructed normal variates
    let sample_rho = correlation(&x_a, &x_b).expect("Correlation calculation should succeed");
    assert!(
        (sample_rho - target_rho).abs() < 0.020,
        "Sample correlation {sample_rho} should match target {target_rho} within tolerance 0.020"
    );
}

#[test]
fn test_student_t_copula_heavier_tails_than_gaussian() {
    // Property check: Student-t copula produces heavier tails than Gaussian copula
    // with the implemented scale = sqrt(nu / sum_sq) construction.
    // For nu = 4:
    // - Theoretical variance of t(4) is nu / (nu - 2) = 2.0 (vs 1.0 for Gaussian).
    // - Extreme tail count (|x| > 3.0) is markedly higher (> 5x Gaussian).
    // - Portfolio 99% CVaR under Student-t is strictly greater than under Gaussian copula.
    let n_sims = 50_000;
    let seed = 42;
    let horizon = 1.0 / 252.0;
    let target_rho = 0.50;

    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.20);

    let corr_matrix = vec![vec![1.0, target_rho], vec![target_rho, 1.0]];

    let res_gauss = simulate_correlated(
        &p,
        Some(&corr_matrix),
        DependenceModel::GaussianCopula,
        n_sims,
        seed,
        horizon,
        0.99,
    )
    .expect("Gaussian simulation failed");

    let res_t = simulate_correlated(
        &p,
        Some(&corr_matrix),
        DependenceModel::TCopula { degrees_of_freedom: 4 },
        n_sims,
        seed,
        horizon,
        0.99,
    )
    .expect("Student-t simulation failed");

    let initial_val = 1_000.0;
    let vol = 0.20;

    let x_gauss: Vec<f64> = res_gauss.asset_losses[0]
        .iter()
        .map(|&l| reconstruct_standard_variate(l, initial_val, vol, horizon))
        .collect();
    let x_t: Vec<f64> = res_t.asset_losses[0]
        .iter()
        .map(|&l| reconstruct_standard_variate(l, initial_val, vol, horizon))
        .collect();

    let var_gauss = variance(&x_gauss);
    let var_t = variance(&x_t);
    // Student-t(4) is normalized by sqrt((nu - 2) / nu) so marginal variance matches ~1.0
    assert!(
        var_t > 0.85 && var_t < 1.25 && var_gauss < 1.1,
        "Normalized Student-t variance ({var_t}) and Gaussian variance ({var_gauss}) must stay near 1.0"
    );

    // Extreme observations (|x| > 3.0): variance-normalized t(4) still has ~1.34% tail vs normal's 0.27% (~5x)
    let extreme_gauss = x_gauss.iter().filter(|&&v| v.abs() > 3.0).count();
    let extreme_t = x_t.iter().filter(|&&v| v.abs() > 3.0).count();
    assert!(
        extreme_t > 3 * extreme_gauss,
        "Student-t extreme tail count ({extreme_t}) must be > 3x Gaussian ({extreme_gauss})"
    );

    // CVaR under Student-t must exceed Gaussian CVaR at the same correlation
    let cvar_gauss: f64 = res_gauss.contributions.iter().map(|c| c.component_cvar).sum();
    let cvar_t: f64 = res_t.contributions.iter().map(|c| c.component_cvar).sum();
    assert!(
        cvar_t > cvar_gauss,
        "Student-t portfolio CVaR ({cvar_t}) must exceed Gaussian CVaR ({cvar_gauss})"
    );
}

#[test]
fn test_clayton_copula_amplifies_downside_cvar() {
    // finding for Task 7/8: Clayton construction is not a standard Clayton sampler; not verified against theory.
    // The implementation draws u_common = (|N| + 0.1).ln().abs() and scales only negative z.
    // Assert the current behaviour: CVaR under Clayton >= Gaussian at the same inputs.
    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.20);

    let corr_matrix = vec![vec![1.0, 0.40], vec![0.40, 1.0]];

    let res_gauss = simulate_correlated(
        &p,
        Some(&corr_matrix),
        DependenceModel::GaussianCopula,
        10_000,
        42,
        1.0 / 252.0,
        0.99,
    )
    .expect("Gaussian simulation failed");

    let res_clayton = simulate_correlated(
        &p,
        Some(&corr_matrix),
        DependenceModel::ClaytonCopula { theta: 2.0 },
        10_000,
        42,
        1.0 / 252.0,
        0.99,
    )
    .expect("Clayton simulation failed");

    let cvar_gauss: f64 = res_gauss.contributions.iter().map(|c| c.component_cvar).sum();
    let cvar_clayton: f64 = res_clayton.contributions.iter().map(|c| c.component_cvar).sum();

    assert!(
        cvar_clayton >= cvar_gauss,
        "Clayton downside CVaR ({cvar_clayton}) must be >= Gaussian CVaR ({cvar_gauss})"
    );
}

#[test]
fn test_dof_zero_is_rejected() {
    // Task 1 (M7): the max(1) clamp on degrees_of_freedom is gone. dof 0 is refused with
    // Error::InvalidArgument naming the parameter and value; dof 1 is the smallest accepted.
    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.20);
    let identity = vec![vec![1.0, 0.0], vec![0.0, 1.0]];
    let run = |dof: u32| {
        simulate_correlated(
            &p,
            Some(&identity),
            DependenceModel::TCopula { degrees_of_freedom: dof },
            1_000,
            42,
            1.0 / 252.0,
            0.99,
        )
    };

    match run(0) {
        Err(Error::InvalidArgument(msg)) => {
            assert!(msg.contains("degrees_of_freedom") && msg.contains("got 0"), "{msg}");
        }
        other => panic!("expected Error::InvalidArgument on dof 0, got {other:?}"),
    }
    let dof1 = run(1).expect("TCopula dof 1 failed");
    let dof2 = run(2).expect("TCopula dof 2 failed");
    assert_ne!(dof1.portfolio_losses, dof2.portfolio_losses, "dof 1 and dof 2 are distinct models");
}

#[test]
fn test_theta_not_positive_is_rejected() {
    // Task 1 (M7): the max(0.1) clamp on theta is gone. theta <= 0 is refused with
    // Error::InvalidArgument naming the parameter and value; theta 0.1 still runs.
    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.20);
    let identity = vec![vec![1.0, 0.0], vec![0.0, 1.0]];
    let run = |theta: f64| {
        simulate_correlated(
            &p,
            Some(&identity),
            DependenceModel::ClaytonCopula { theta },
            1_000,
            42,
            1.0 / 252.0,
            0.99,
        )
    };

    for theta in [0.0, -1.0] {
        match run(theta) {
            Err(Error::InvalidArgument(msg)) => {
                assert!(msg.contains("theta") && msg.contains(&format!("got {theta}")), "{msg}");
            }
            other => panic!("expected Error::InvalidArgument on theta {theta}, got {other:?}"),
        }
    }
    let th0_1 = run(0.1).expect("Clayton theta 0.1 failed");
    let th0_5 = run(0.5).expect("Clayton theta 0.5 failed");
    assert_ne!(th0_1.portfolio_losses, th0_5.portfolio_losses, "theta 0.1 and 0.5 are distinct models");
}

#[test]
fn test_identity_correlation_fallback_when_none() {
    // Task 7: Missing correlation matrix for multi-asset must return Error::Data,
    // not silently fall back to identity matrix.
    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.30);

    let err_multi =
        simulate_correlated(&p, None, DependenceModel::GaussianCopula, 1_000, 42, 1.0 / 252.0, 0.99)
            .unwrap_err();
    match err_multi {
        spectra_core::Error::Data(msg) => {
            assert!(
                msg.contains("missing correlation matrix for multi-asset copula simulation"),
                "unexpected error message: {msg}"
            );
        }
        other => panic!("expected Error::Data, got {other:?}"),
    }

    // Single-asset with no correlation is valid (dimension 1).
    let mut p_single = Portfolio::new();
    p_single.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20);
    assert!(
        simulate_correlated(&p_single, None, DependenceModel::GaussianCopula, 1_000, 42, 1.0 / 252.0, 0.99)
            .is_ok(),
        "Single asset simulation with None correlation should succeed"
    );

    // Multi-asset with explicit identity correlation matrix succeeds.
    let identity = vec![vec![1.0, 0.0], vec![0.0, 1.0]];
    let res_id = simulate_correlated(
        &p,
        Some(&identity),
        DependenceModel::GaussianCopula,
        1_000,
        42,
        1.0 / 252.0,
        0.99,
    )
    .expect("Simulation with explicit identity correlation failed");
    assert!(!res_id.portfolio_losses.is_empty());
}

#[test]
fn test_default_volatility_fallback_when_nonpositive() {
    // Task 7: Non-positive or non-finite asset volatility must return Error::Data,
    // not silently fall back to DEFAULT_VOLATILITY (0.20).
    let mut p_zero = Portfolio::new();
    p_zero
        .add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.0);

    let identity = vec![vec![1.0, 0.0], vec![0.0, 1.0]];
    let err_zero = simulate_correlated(
        &p_zero,
        Some(&identity),
        DependenceModel::GaussianCopula,
        1_000,
        42,
        1.0 / 252.0,
        0.99,
    )
    .unwrap_err();

    match err_zero {
        spectra_core::Error::Data(msg) => {
            assert!(
                msg.contains("has non-positive or non-finite volatility"),
                "unexpected error message: {msg}"
            );
        }
        other => panic!("expected Error::Data, got {other:?}"),
    }

    // Explicit valid volatility succeeds.
    let mut p_explicit = Portfolio::new();
    p_explicit
        .add_asset_with_volatility("ASSET_A", 10.0, 100.0, DEFAULT_VOLATILITY)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, DEFAULT_VOLATILITY);

    let res_explicit = simulate_correlated(
        &p_explicit,
        Some(&identity),
        DependenceModel::GaussianCopula,
        1_000,
        42,
        1.0 / 252.0,
        0.99,
    )
    .expect("Simulation with explicit DEFAULT_VOLATILITY failed");
    assert!(!res_explicit.portfolio_losses.is_empty());
}

#[test]
fn test_parser_defaults_in_dependence_model_parse() {
    // Task 7: DependenceModel::parse() requires explicit parameters instead of hardcoded silent defaults:
    // "t_copula" without parameter returns Error::InvalidArgument, "t_copula:4" returns dof 4.
    // "clayton" without parameter returns Error::InvalidArgument, "clayton:2.0" returns theta 2.0.
    match DependenceModel::parse("t_copula") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(
                msg.contains("degrees_of_freedom") || msg.contains("dof"),
                "error message must name degrees_of_freedom/dof: {msg}"
            );
        }
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }
    match DependenceModel::parse("student_t") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(
                msg.contains("degrees_of_freedom") || msg.contains("dof"),
                "error message must name degrees_of_freedom/dof: {msg}"
            );
        }
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }
    match DependenceModel::parse("t") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(
                msg.contains("degrees_of_freedom") || msg.contains("dof"),
                "error message must name degrees_of_freedom/dof: {msg}"
            );
        }
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }

    match DependenceModel::parse("clayton") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(msg.contains("theta"), "error message must name theta: {msg}");
        }
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }
    match DependenceModel::parse("clayton_copula") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(msg.contains("theta"), "error message must name theta: {msg}");
        }
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }

    // dof < 1 (including dof 0 and dof 0.5) returns Error::InvalidArgument
    match DependenceModel::parse("t_copula:0") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(msg.contains("at least 1"), "expected error on dof 0: {msg}");
        }
        other => panic!("expected Error::InvalidArgument on dof 0, got {other:?}"),
    }
    match DependenceModel::parse("t_copula:0.5") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(
                msg.contains("at least 1") || msg.contains("invalid degrees_of_freedom"),
                "expected error on dof 0.5: {msg}"
            );
        }
        other => panic!("expected Error::InvalidArgument on dof 0.5, got {other:?}"),
    }

    // theta < 0.1 (including theta 0.0 and theta 0.05) returns Error::InvalidArgument
    match DependenceModel::parse("clayton:0.0") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(msg.contains("at least 0.1"), "expected error on theta 0.0: {msg}");
        }
        other => panic!("expected Error::InvalidArgument on theta 0.0, got {other:?}"),
    }
    match DependenceModel::parse("clayton:0.05") {
        Err(Error::InvalidArgument(msg)) => {
            assert!(msg.contains("at least 0.1"), "expected error on theta 0.05: {msg}");
        }
        other => panic!("expected Error::InvalidArgument on theta 0.05, got {other:?}"),
    }

    // Explicit valid parameters parse correctly
    assert_eq!(
        DependenceModel::parse("t_copula:4").expect("parse t_copula:4"),
        DependenceModel::TCopula { degrees_of_freedom: 4 }
    );
    assert_eq!(
        DependenceModel::parse("student_t:8").expect("parse student_t:8"),
        DependenceModel::TCopula { degrees_of_freedom: 8 }
    );

    assert!(DependenceModel::parse("clayton").is_err());
    assert!(DependenceModel::parse("clayton_copula").is_err());
    assert!(DependenceModel::parse("clayton:0.0").is_err());

    assert_eq!(
        DependenceModel::parse("t:3").expect("parse t:3"),
        DependenceModel::TCopula { degrees_of_freedom: 3 }
    );

    assert_eq!(
        DependenceModel::parse("clayton:2.0").expect("parse clayton:2.0"),
        DependenceModel::ClaytonCopula { theta: 2.0 }
    );
    assert_eq!(
        DependenceModel::parse("clayton_copula:1.5").expect("parse clayton_copula:1.5"),
        DependenceModel::ClaytonCopula { theta: 1.5 }
    );

    assert_eq!(DependenceModel::parse("gaussian").expect("parse gaussian"), DependenceModel::GaussianCopula);
    assert_eq!(DependenceModel::parse("aggregate").expect("parse aggregate"), DependenceModel::Aggregate);
}

#[test]
fn test_enforcement_var_pct_rejects_zero_dof() {
    let mut positions = HashMap::new();
    positions
        .insert("AAPL".to_string(), PositionSnapshot { qty: 100.0, price: 150.0, volatility: Some(0.20) });

    let snap = PortfolioSnapshot {
        cash: 50_000.0,
        equity: 100_000.0,
        peak_equity: 100_000.0,
        daily_start_equity: 100_000.0,
        positions,
    };

    let var_default = snap.var_pct().unwrap();
    let var_t4 = snap.var_pct_with_model(DependenceModel::TCopula { degrees_of_freedom: 4 }).unwrap();

    assert!(
        (var_default - var_t4).abs() < 1e-12,
        "var_pct ({var_default}) must match var_pct_with_model with TCopula {{ degrees_of_freedom: 4 }} ({var_t4})"
    );

    // TCopula with degrees_of_freedom == 0 returns Error::InvalidArgument
    let err = snap.var_pct_with_model(DependenceModel::TCopula { degrees_of_freedom: 0 }).unwrap_err();
    assert!(
        matches!(err, Error::InvalidArgument(_)),
        "TCopula with dof 0 must return Error::InvalidArgument, got {err:?}"
    );
}

#[test]
fn test_enforcement_var_pct_simulation_failure_returns_error_data() {
    let mut positions = HashMap::new();
    // Input: position with infinite quantity makes portfolio validation inside simulate_correlated fail
    positions.insert(
        "AAPL".to_string(),
        PositionSnapshot { qty: f64::INFINITY, price: 150.0, volatility: Some(0.20) },
    );

    let snap = PortfolioSnapshot {
        cash: 50_000.0,
        equity: 100_000.0,
        peak_equity: 100_000.0,
        daily_start_equity: 100_000.0,
        positions,
    };

    let err = snap.var_pct().unwrap_err();
    match err {
        Error::Data(msg) => {
            assert!(
                msg.contains("var_pct simulation failed"),
                "expected 'var_pct simulation failed' in error message, got: {msg}"
            );
        }
        other => panic!("expected Error::Data, got {other:?}"),
    }
}

#[test]
fn test_enforcement_var_pct_missing_volatility_returns_error_data() {
    let mut positions = HashMap::new();
    positions.insert("AAPL".to_string(), PositionSnapshot { qty: 100.0, price: 150.0, volatility: None });

    let snap = PortfolioSnapshot {
        cash: 50_000.0,
        equity: 100_000.0,
        peak_equity: 100_000.0,
        daily_start_equity: 100_000.0,
        positions,
    };

    let err = snap.var_pct().unwrap_err();
    match err {
        Error::Data(msg) => {
            assert!(
                msg.contains("position for AAPL has no volatility"),
                "expected 'position for AAPL has no volatility' in error message, got: {msg}"
            );
        }
        other => panic!("expected Error::Data, got {other:?}"),
    }
}

#[test]
fn test_enforcement_var_pct_with_invalid_model_returns_error_not_zero() {
    let mut positions = HashMap::new();
    positions
        .insert("AAPL".to_string(), PositionSnapshot { qty: 100.0, price: 150.0, volatility: Some(0.20) });

    let snap = PortfolioSnapshot {
        cash: 50_000.0,
        equity: 100_000.0,
        peak_equity: 100_000.0,
        daily_start_equity: 100_000.0,
        positions,
    };

    // An invalid model returns Err(Error::InvalidArgument) and does NOT silently default to 0.0
    let res = snap.var_pct_with_model(DependenceModel::TCopula { degrees_of_freedom: 0 });
    assert!(res.is_err(), "must return an error");
    let err = res.unwrap_err();
    assert!(
        matches!(err, Error::InvalidArgument(_)),
        "invalid model must return Error::InvalidArgument, got: {err:?}"
    );
}

#[test]
fn test_enforcement_multi_asset_var_pct_requires_correlation_matrix() {
    let mut positions = HashMap::new();
    positions
        .insert("AAPL".to_string(), PositionSnapshot { qty: 100.0, price: 150.0, volatility: Some(0.20) });
    positions
        .insert("MSFT".to_string(), PositionSnapshot { qty: 50.0, price: 300.0, volatility: Some(0.25) });

    let snap = PortfolioSnapshot {
        cash: 50_000.0,
        equity: 100_000.0,
        peak_equity: 100_000.0,
        daily_start_equity: 100_000.0,
        positions,
    };

    let err = snap.var_pct().unwrap_err();
    match err {
        Error::InvalidArgument(msg) => {
            assert_eq!(msg, "multi-asset VaR requires a correlation matrix; none available for 2 assets");
        }
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }
}
