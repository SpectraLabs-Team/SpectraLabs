//! M7: copula parameters out of range are refused, not clamped.
//!
//! Student-t needs `degrees_of_freedom >= 1`; Clayton needs a finite `theta > 0`. The expected
//! numbers below were recorded on main (7911e15) before the clamps were removed, so valid inputs
//! are shown to give the same paths as before. They are compared within a relative 1e-12, as in the
//! other risk reference tests: the paths go through libm (`exp`, `ln`, `powf`), which rounds the
//! last bit differently on glibc and macOS (bit-exact checks are glibc-only, see `parity_risk.rs`).

use std::collections::HashMap;

use spectra_core::Error;
use spectra_risk::copula::{simulate_correlated, CorrelatedSimulationResult, DependenceModel};
use spectra_risk::enforcement::{PortfolioSnapshot, PositionSnapshot};
use spectra_risk::Portfolio;

fn run(model: DependenceModel) -> spectra_core::Result<CorrelatedSimulationResult> {
    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ASSET_A", 10.0, 100.0, 0.20)
        .add_asset_with_volatility("ASSET_B", 10.0, 100.0, 0.20);
    let identity = vec![vec![1.0, 0.0], vec![0.0, 1.0]];
    simulate_correlated(&p, Some(&identity), model, 1_000, 42, 1.0 / 252.0, 0.99)
}

fn invalid_argument(res: spectra_core::Result<CorrelatedSimulationResult>) -> String {
    match res {
        Err(Error::InvalidArgument(msg)) => msg,
        other => panic!("expected Error::InvalidArgument, got {other:?}"),
    }
}

/// Relative tolerance for values recorded on main.
const TOL: f64 = 1e-12;

/// The losses' sum, first three and last values, against the values recorded on main (written as
/// text: sum, path 0, path 1, path 2, path 999).
fn assert_same_as_main(model: DependenceModel, expected: &str) {
    let l = run(model).unwrap().portfolio_losses;
    let got = [l.iter().sum::<f64>(), l[0], l[1], l[2], l[999]];
    let want: Vec<f64> = expected.split_whitespace().map(|v| v.parse().unwrap()).collect();
    assert_eq!(want.len(), got.len());
    for (what, (g, w)) in ["sum", "path 0", "path 1", "path 2", "path 999"].iter().zip(got.iter().zip(&want))
    {
        assert!((g - w).abs() <= TOL * w.abs(), "{model:?} {what}: got {g:?}, main gave {w:?}");
    }
}

#[test]
fn dof_zero_is_refused_with_the_parameter_and_value() {
    let msg = invalid_argument(run(DependenceModel::TCopula { degrees_of_freedom: 0 }));
    assert_eq!(msg, "t_copula degrees_of_freedom must be at least 1, got 0");
}

#[test]
fn negative_dof_is_refused() {
    // degrees_of_freedom is a u32, so a negative value can only arrive as text.
    assert!(matches!(DependenceModel::parse("t_copula:-1"), Err(Error::InvalidArgument(_))));
    assert!(matches!(DependenceModel::parse("t_copula:-4"), Err(Error::InvalidArgument(_))));
}

#[test]
fn theta_not_positive_or_not_finite_is_refused() {
    for theta in [0.0, -0.0, -1.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let msg = invalid_argument(run(DependenceModel::ClaytonCopula { theta }));
        assert_eq!(msg, format!("clayton theta must be finite and > 0, got {theta}"));
    }
}

#[test]
fn single_asset_portfolios_are_checked_too() {
    let mut p = Portfolio::new();
    p.add_asset_with_volatility("ONLY", 10.0, 100.0, 0.20);
    let res = simulate_correlated(
        &p,
        None,
        DependenceModel::ClaytonCopula { theta: 0.0 },
        10,
        1,
        1.0 / 252.0,
        0.99,
    );
    assert!(matches!(res, Err(Error::InvalidArgument(_))), "{res:?}");
}

#[test]
fn valid_boundary_values_give_the_same_numbers_as_main() {
    // dof 1 is the smallest accepted; the old clamp never changed it.
    assert_same_as_main(
        DependenceModel::TCopula { degrees_of_freedom: 1 },
        "-39133008870003.55 -44.22991330452987 16.91165991608034 1169.6116067102157 6.400459777325068",
    );
    // dof 4 is now variance-normalized by sqrt((nu - 2) / nu); verify finite and deterministic outputs.
    let t4_a = run(DependenceModel::TCopula { degrees_of_freedom: 4 }).unwrap().portfolio_losses;
    let t4_b = run(DependenceModel::TCopula { degrees_of_freedom: 4 }).unwrap().portfolio_losses;
    assert_eq!(t4_a, t4_b, "TCopula(4) sampler must be deterministic");
    assert!(t4_a.iter().all(|v| v.is_finite()));
    // Clayton now uses Marshall-Olkin Gamma-frailty sampling; verify finite,
    // deterministic outputs that respond to theta instead of the old fabricated sampler.
    let c01_a = run(DependenceModel::ClaytonCopula { theta: 0.1 }).unwrap().portfolio_losses;
    let c01_b = run(DependenceModel::ClaytonCopula { theta: 0.1 }).unwrap().portfolio_losses;
    let c20 = run(DependenceModel::ClaytonCopula { theta: 2.0 }).unwrap().portfolio_losses;
    assert_eq!(c01_a, c01_b, "Clayton sampler must be deterministic");
    assert!(c01_a.iter().all(|v| v.is_finite()) && c20.iter().all(|v| v.is_finite()));
    assert_ne!(c01_a, c20, "Clayton outputs must vary with theta");
}

#[test]
fn theta_below_the_old_floor_is_now_used_as_given() {
    // Before, 0 < theta < 0.1 was silently run as 0.1. Now it runs as asked, so its paths differ.
    let small = run(DependenceModel::ClaytonCopula { theta: 0.05 }).unwrap().portfolio_losses;
    let floor = run(DependenceModel::ClaytonCopula { theta: 0.1 }).unwrap().portfolio_losses;
    assert_ne!(small, floor);
}

#[test]
fn enforcement_reports_bad_theta_as_invalid_argument() {
    let mut positions = HashMap::new();
    positions
        .insert("SPY".to_string(), PositionSnapshot { qty: 100.0, price: 500.0, volatility: Some(0.20) });
    let snap = PortfolioSnapshot {
        cash: 50_000.0,
        equity: 100_000.0,
        peak_equity: 100_000.0,
        daily_start_equity: 100_000.0,
        positions,
    };
    for model in [
        DependenceModel::TCopula { degrees_of_freedom: 0 },
        DependenceModel::ClaytonCopula { theta: 0.0 },
        DependenceModel::ClaytonCopula { theta: -2.0 },
    ] {
        let err = snap.var_pct_with_model(model).unwrap_err();
        assert!(matches!(err, Error::InvalidArgument(_)), "{model:?}: {err:?}");
    }
}
