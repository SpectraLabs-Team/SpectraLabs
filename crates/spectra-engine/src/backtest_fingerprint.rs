//! Canonical text serialization and SHA-256 fingerprinting for backtest configurations.

use spectra_core::cfmt::fmt_g17;
use spectra_core::Ratio;

use crate::backtest::BacktestConfig;

/// The canonical text form of a configuration. Without a leverage limit it
/// is byte-identical to the C++ engine's.
pub fn canonical_config(c: &BacktestConfig) -> String {
    let mut s = String::from("quantforge-config-v1;");
    let mut add = |key: &str, v: i128| {
        s.push_str(&format!("{key}={v};"));
    };
    add("initial_cash", i128::from(c.initial_cash.raw()));
    add("allow_short", i128::from(c.ledger.allow_short));
    add("allow_negative_cash", i128::from(c.ledger.allow_negative_cash));
    if let Some(l) = c.ledger.max_gross_leverage {
        add("max_gross_leverage", i128::from(l.raw()));
    }
    add("commission_per_unit", i128::from(c.costs.commission.per_unit.raw()));
    add("commission_bps", i128::from(c.costs.commission.bps_of_notional.raw()));
    add("commission_min", i128::from(c.costs.commission.min_fee.raw()));
    add("slippage_bps", i128::from(c.costs.slippage.raw()));
    if c.costs.spread.raw() > 0 {
        add("spread_bps", i128::from(c.costs.spread.raw()));
    }
    if c.costs.volume_slippage.raw() > 0 {
        add("volume_slippage_bps", i128::from(c.costs.volume_slippage.raw()));
    }
    add("max_participation", i128::from(c.exec.max_participation.raw()));
    add("delay_bars", c.exec.delay_bars as i128);
    add("seed", i128::from(c.seed as i64)); // the C++ engine printed the seed as a signed long long
    s.push_str(&format!("periods_per_year={};", fmt_g17(c.periods_per_year)));
    s.push_str(&format!("risk_free_rate={};", fmt_g17(c.risk_free_rate)));
    // Written only when set, so configurations without financing keep their fingerprints.
    let f = &c.financing;
    for (key, v) in
        [("borrow_rate", f.borrow_rate), ("cash_rate", f.cash_rate), ("margin_rate", f.margin_rate)]
    {
        if v != 0.0 {
            s.push_str(&format!("{key}={};", fmt_g17(v)));
        }
    }
    if c.impact.coefficient != 0.0 {
        s.push_str(&format!("impact_coefficient={};", fmt_g17(c.impact.coefficient)));
        s.push_str(&format!("impact_window={};", c.impact.window));
    }
    if let Some(ex) = c.exchange {
        s.push_str(&format!("exchange={};", ex.code()));
    }
    if let Some(ref r) = c.risk_limits {
        s.push_str(&format!(
            "risk_limits={:.2},{:.2},{:.2},{:.4},{:.2},{:.4},{:.2},{:.4},{};",
            r.max_gross_exposure,
            r.max_net_exposure,
            r.max_position_size,
            r.max_concentration_pct,
            r.max_leverage,
            r.max_drawdown_pct,
            r.max_daily_loss,
            r.max_var_pct,
            r.size_reduction_enabled
        ));
    }
    if c.kill_switch {
        s.push_str("kill_switch=true;");
    }
    s
}

/// SHA-256 of the canonical configuration (recorded as `config_sha256`).
pub fn config_fingerprint(config: &BacktestConfig) -> String {
    spectra_core::sha256_hex(canonical_config(config).as_bytes())
}

/// The canonical text form of a multi-strategy run's configuration: the
/// single-run form followed by the number of strategies and their weights.
pub fn canonical_multi_config(c: &BacktestConfig, weights: &[Ratio]) -> String {
    let mut s = canonical_config(c);
    s.push_str(&format!("strategies={};", weights.len()));
    for (i, w) in weights.iter().enumerate() {
        s.push_str(&format!("weight_{i}={};", w.raw()));
    }
    s
}
