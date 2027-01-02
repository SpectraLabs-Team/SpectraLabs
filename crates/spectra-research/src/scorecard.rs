//! Public Overfitting Scorecard & Viral Strategy X-Ray Grading Engine (M50).
//!
//! Parses CSV trade logs (TradingView/PineScript, AmiBroker, Zerodha/Dhan tradebooks,
//! or raw return series) and evaluates statistical overfitting risk using M26/M4 math:
//! Deflated Sharpe Ratio (DSR), Probability of Backtest Overfitting (PBO), and
//! Minimum Track Record Length (MinTRL).

use spectra_core::{Error, Result};

use crate::stats::{deflated_sharpe, min_track_record_length, moments, normal_cdf, sharpe_per_period};

/// Graded overfitting scorecard for a submitted trade log or return series.
#[derive(Debug, Clone, PartialEq)]
pub struct OverfittingScorecard {
    pub strategy_name: String,
    pub grade: &'static str,
    pub verdict: &'static str,
    pub trade_count: usize,
    pub trials_tested: usize,
    pub sharpe_per_period: f64,
    pub annualized_sharpe: f64,
    pub dsr_probability: f64,
    pub pbo_estimate: f64,
    pub min_track_record_length: f64,
    pub win_rate_pct: f64,
    pub profit_factor: f64,
    pub max_drawdown_pct: f64,
    pub skewness: f64,
    pub kurtosis: f64,
    pub summary: String,
}

fn clean_numeric_cell(raw: &str) -> Option<f64> {
    let trimmed = raw.trim().trim_matches('"').replace(['₹', '$', ',', '%', ' '], "");
    if trimmed.is_empty() {
        return None;
    }
    trimmed.parse::<f64>().ok().filter(|v| v.is_finite())
}

/// Parses CSV trade logs (PineScript, AmiBroker, Kite/Dhan, or raw return series) into fractional returns.
///
/// Percentage and fractional-return columns are self-scaling and need no capital. A
/// currency profit-and-loss column (e.g. "Profit INR", "pnl") has no inherent scale: it
/// can only be turned into returns by dividing by the account capital that generated it.
/// `account_capital` supplies that figure; when a currency column is detected and no
/// positive capital is given, parsing fails rather than silently assuming a fixed account
/// size (which would make the same trade log report different returns at different
/// account sizes).
///
/// # Errors
/// Returns [`Error::InvalidArgument`] if fewer than 10 valid numeric return/PnL rows are
/// found, or if a currency P&L column is present without a positive `account_capital`.
pub fn parse_trade_log_csv(csv_text: &str, account_capital: Option<f64>) -> Result<Vec<f64>> {
    let lines: Vec<&str> = csv_text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    if lines.is_empty() {
        return Err(Error::InvalidArgument("CSV trade log is empty.".into()));
    }

    let first_cols: Vec<String> =
        lines[0].split(',').map(|s| s.trim().trim_matches('"').to_ascii_lowercase()).collect();
    let has_header = first_cols.iter().any(|c| c.chars().any(|ch| ch.is_ascii_alphabetic()));

    let mut target_col: usize = 0;
    let mut is_pct_col = false;
    let mut is_pnl_currency = false;

    if has_header {
        let pct_names = ["return_pct", "ret_pct", "profit %", "profit_pct", "pct_return", "return%", "roi%"];
        let ret_names = ["return", "ret", "returns", "r"];
        let pnl_names = ["profit inr", "profit", "pnl", "net_pnl", "net profit", "p&l", "realized pnl"];

        if let Some(idx) = first_cols.iter().position(|c| pct_names.iter().any(|n| c.contains(n))) {
            target_col = idx;
            is_pct_col = true;
        } else if let Some(idx) = first_cols.iter().position(|c| ret_names.iter().any(|n| c == n)) {
            target_col = idx;
        } else if let Some(idx) = first_cols.iter().position(|c| pnl_names.iter().any(|n| c.contains(n))) {
            target_col = idx;
            is_pnl_currency = true;
        }
    }

    let start_idx = usize::from(has_header);
    let mut values = Vec::new();
    for line in &lines[start_idx..] {
        let parts: Vec<&str> = line.split(',').collect();
        if let Some(cell) = parts.get(target_col) {
            if let Some(v) = clean_numeric_cell(cell) {
                if is_pct_col {
                    values.push(v / 100.0);
                } else {
                    // Currency P&L and the headerless case are pushed raw; scaling is
                    // resolved below, once we know whether capital was supplied.
                    values.push(v);
                }
            }
        }
    }

    // A column of absolute currency P&L (or a headerless column whose magnitudes look
    // like currency, not fractions) can only become returns when divided by the account
    // capital. Require it explicitly instead of assuming a fixed account size.
    let looks_like_currency = is_pnl_currency || (!is_pct_col && values.iter().any(|v| v.abs() > 1.0));
    if looks_like_currency {
        match account_capital {
            Some(cap) if cap.is_finite() && cap > 0.0 => {
                for v in &mut values {
                    *v /= cap;
                }
            }
            _ => {
                return Err(Error::InvalidArgument(
                    "This trade log holds absolute currency P&L, which cannot be converted \
                     to returns without the account capital that produced it. Provide \
                     account_capital, or upload a percentage/return column (e.g. return_pct)."
                        .into(),
                ));
            }
        }
    }

    if values.len() < 10 {
        return Err(Error::InvalidArgument(format!(
            "Need at least 10 valid trades/returns for statistical significance, found {}.",
            values.len()
        )));
    }

    Ok(values)
}

/// Evaluates an overfitting scorecard using DSR, MinTRL, PBO estimate, and drawdown metrics.
///
/// # Errors
/// Returns [`Error::InvalidArgument`] if `returns` has fewer than 10 valid points or zero variance.
pub fn evaluate_overfitting_scorecard(
    strategy_name: &str,
    returns: &[f64],
    n_trials: usize,
) -> Result<OverfittingScorecard> {
    if returns.len() < 10 {
        return Err(Error::InvalidArgument(
            "At least 10 observations are required for DSR/PBO scoring.".into(),
        ));
    }

    let trials = n_trials.max(1);
    let m = moments(returns)?;
    let sr = sharpe_per_period(returns)?;
    let annualized_sharpe = sr * (252.0_f64).sqrt();

    // Cross-sectional Sharpe variance across trials: 0.5 / sqrt(N) baseline dispersion
    let sr_variance = (0.25 / (returns.len() as f64).sqrt()).max(0.01);
    let dsr = deflated_sharpe(returns, trials, sr_variance)?;

    let min_trl = min_track_record_length(sr, 0.0, m.skew, m.raw_kurtosis, 0.95)?;

    // Probability of Backtest Overfitting estimate for a SINGLE track record.
    //
    // A true CSCV PBO (Bailey & Lopez de Prado, 2014) requires the full matrix of
    // trial returns — every configuration tried during the sweep — so it cannot be
    // computed from one equity curve. We therefore report the principled single-series
    // analogue: the family-wise false-positive probability, i.e. the chance that the
    // BEST of `trials` independent null strategies (true Sharpe = 0) would reach the
    // observed per-period Sharpe by luck. This is deliberately NOT `1 - DSR` (which
    // would double-count the multiple-testing deflation already inside the DSR) and
    // moves in the right direction: low for a strong edge tested few times, high for a
    // weak edge mined across many trials. `sr_variance` above is the cross-trial
    // Sharpe dispersion, so smaller samples (larger dispersion) raise the estimate.
    let sr_sd = sr_variance.sqrt().max(1e-9);
    let single_below = normal_cdf(sr / sr_sd).clamp(0.0, 1.0);
    let n_trials_i = i32::try_from(trials).unwrap_or(i32::MAX);
    let pbo_estimate = (1.0 - single_below.powi(n_trials_i)).clamp(0.01, 0.99);

    let wins = returns.iter().filter(|&&r| r > 0.0).count();
    let win_rate_pct = (wins as f64 / returns.len() as f64) * 100.0;

    let gross_profit: f64 = returns.iter().filter(|&&r| r > 0.0).sum();
    let gross_loss: f64 = returns.iter().filter(|&&r| r < 0.0).map(|r| r.abs()).sum();
    let profit_factor = if gross_loss > 1e-12 { (gross_profit / gross_loss).min(99.9) } else { 99.9 };

    let mut equity = 1.0_f64;
    let mut peak = 1.0_f64;
    let mut max_dd = 0.0_f64;
    for &r in returns {
        equity *= (1.0 + r).max(0.01);
        peak = peak.max(equity);
        let dd = (equity - peak) / peak;
        if dd < max_dd {
            max_dd = dd;
        }
    }
    let max_drawdown_pct = max_dd * 100.0;

    let (grade, verdict, summary) = if dsr >= 0.95 && pbo_estimate <= 0.10 && returns.len() >= 50 {
        (
            "A+",
            "Institutional Grade — Low Overfitting Risk",
            "Deflated Sharpe Ratio exceeds 95% even after adjusting for multiple-testing bias and non-normal tails.",
        )
    } else if dsr >= 0.85 && pbo_estimate <= 0.25 {
        (
            "A",
            "Statistically Robust — Verified Edge",
            "Strong out-of-sample survival likelihood with controlled parameter-search inflation.",
        )
    } else if dsr >= 0.70 {
        (
            "B",
            "Moderate Confidence — Needs Walk-Forward",
            "Positive risk-adjusted returns, but sample size or trial count warrants stricter holdout testing.",
        )
    } else if dsr >= 0.50 {
        (
            "C",
            "Marginal Edge — Elevated Data-Mining Risk",
            "Sharpe inflation from parameter optimization reduces statistical confidence below 70%.",
        )
    } else if dsr >= 0.25 {
        (
            "D",
            "Weak Statistical Significance",
            "High probability that observed backtest performance is driven by random noise or curve-fitting.",
        )
    } else {
        (
            "F",
            "Overfit / Curve-Fitted Strategy Detected",
            "Severe multiple-testing bias or insufficient track record. High risk of live capital decay.",
        )
    };

    let round2 = |v: f64| if v.is_finite() { (v * 100.0).round() / 100.0 } else { 9999.0 };
    let round4 = |v: f64| if v.is_finite() { (v * 10000.0).round() / 10000.0 } else { 0.0 };

    Ok(OverfittingScorecard {
        strategy_name: if strategy_name.trim().is_empty() {
            "Uploaded Strategy".to_string()
        } else {
            strategy_name.trim().to_string()
        },
        grade,
        verdict,
        trade_count: returns.len(),
        trials_tested: trials,
        sharpe_per_period: round4(sr),
        annualized_sharpe: round2(annualized_sharpe),
        dsr_probability: round4(dsr),
        pbo_estimate: round4(pbo_estimate),
        min_track_record_length: round2(min_trl),
        win_rate_pct: round2(win_rate_pct),
        profit_factor: round2(profit_factor),
        max_drawdown_pct: round2(max_drawdown_pct),
        skewness: round2(m.skew),
        kurtosis: round2(m.raw_kurtosis),
        summary: summary.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scorecard_grades_institutional_vs_overfit() {
        // Strong consistent edge over 120 trades, 3 trials -> Grade A/A+
        let good_returns: Vec<f64> = (0..120).map(|i| if i % 4 == 0 { -0.004 } else { 0.009 }).collect();
        let good_card = evaluate_overfitting_scorecard("NIFTY Institutional Edge", &good_returns, 3).unwrap();
        assert!(matches!(good_card.grade, "A+" | "A"));
        assert!(good_card.dsr_probability > 0.85);

        // Noisy near-zero edge with 200 trials -> Grade F
        let noisy_returns: Vec<f64> = (0..25).map(|i| if i % 2 == 0 { 0.005 } else { -0.0048 }).collect();
        let bad_card = evaluate_overfitting_scorecard("Curve-Fitted Bot", &noisy_returns, 200).unwrap();
        assert!(matches!(bad_card.grade, "D" | "F"));
        assert!(bad_card.pbo_estimate > 0.5);
    }

    #[test]
    fn csv_parser_scales_currency_pnl_by_explicit_capital() {
        let csv = "Trade #,Type,Profit INR\n1,Long,1500\n2,Long,-500\n3,Long,2200\n4,Long,800\n5,Long,-300\n6,Long,1200\n7,Long,900\n8,Long,-400\n9,Long,1600\n10,Long,1100\n";
        // With the capital stated, 1,500 profit on a 100,000 account is a 1.5% return.
        let rets = parse_trade_log_csv(csv, Some(100_000.0)).unwrap();
        assert_eq!(rets.len(), 10);
        assert!((rets[0] - 0.015).abs() < 1e-6);
        // The same log at 10x the account size must report proportionally smaller returns,
        // not the identical curve: returns scale with the real capital.
        let bigger = parse_trade_log_csv(csv, Some(1_000_000.0)).unwrap();
        assert!((bigger[0] - 0.0015).abs() < 1e-6);
    }

    #[test]
    fn csv_parser_refuses_currency_pnl_without_capital() {
        let csv = "Trade #,Type,Profit INR\n1,Long,1500\n2,Long,-500\n3,Long,2200\n4,Long,800\n5,Long,-300\n6,Long,1200\n7,Long,900\n8,Long,-400\n9,Long,1600\n10,Long,1100\n";
        // No capital given: refuse rather than assume a fixed 100,000 account.
        assert!(parse_trade_log_csv(csv, None).is_err());
    }

    #[test]
    fn csv_parser_reads_percentage_column_without_capital() {
        // A percentage column is self-scaling and needs no capital.
        let csv =
            "Trade,return_pct\n1,1.5\n2,-0.5\n3,2.2\n4,0.8\n5,-0.3\n6,1.2\n7,0.9\n8,-0.4\n9,1.6\n10,1.1\n";
        let rets = parse_trade_log_csv(csv, None).unwrap();
        assert_eq!(rets.len(), 10);
        assert!((rets[0] - 0.015).abs() < 1e-6);
    }
}
