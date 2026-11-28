//! Tests for Spectra restricted strategy language (DSL) and interpreter.
//! Covers M2b Task 7 (interpreter reproduces sma_cross bit-for-bit)
//! and M2b Task 8 (static validation rejects lookahead, loops, and 100 bad inputs without panicking).

use std::collections::HashMap;
use std::fmt::Write as _;

use spectra_core::{Bar, Price, Qty, Rng, SCALE};
use spectra_engine::dsl::{parse_and_validate, DslStrategy};
use spectra_engine::{run_backtest, BacktestConfig, Context, Strategy};

fn generate_market(seed: u64, bars_count: usize) -> Vec<Bar> {
    let mut rng = Rng::new(seed);
    let mut last = 100 * SCALE;
    let mut bars = Vec::with_capacity(bars_count);
    for t in 1..=bars_count {
        let open = (last + rng.range(-SCALE, SCALE)).max(SCALE);
        let close = (open + rng.range(-2 * SCALE, 2 * SCALE)).max(SCALE);
        let high = open.max(close) + rng.range(0, SCALE);
        let low = (open.min(close) - rng.range(0, SCALE)).max(1);
        let volume = rng.range(100, 1000) * SCALE;
        let ts_ns = (t as i64) * 60_000_000_000;
        bars.push(Bar {
            ts_ns,
            instrument: 1,
            open: Price::from_raw(open),
            high: Price::from_raw(high),
            low: Price::from_raw(low),
            close: Price::from_raw(close),
            volume: Qty::from_raw(volume),
            known_at_ns: ts_ns,
        });
        last = close;
    }
    bars
}

/// The built-in reference SMA crossover strategy.
#[derive(Debug)]
struct ReferenceSmaCross {
    fast: usize,
    slow: usize,
    unit: Qty,
    shorts: bool,
}

impl Strategy for ReferenceSmaCross {
    fn on_bar(&mut self, ctx: &mut Context<'_>, bars: &[Bar]) {
        for b in bars {
            let h = ctx.history(b.instrument);
            if h.len() < self.slow.max(self.fast) {
                continue;
            }
            let fast_sum: i128 = h[h.len() - self.fast..].iter().map(|bar| i128::from(bar.close.raw())).sum();
            let slow_sum: i128 = h[h.len() - self.slow..].iter().map(|bar| i128::from(bar.close.raw())).sum();
            let bullish = (fast_sum / self.fast as i128) > (slow_sum / self.slow as i128);
            let pos = ctx.position(b.instrument);
            if !self.shorts {
                if bullish && pos.is_zero() {
                    ctx.market(b.instrument, spectra_core::Side::Buy, self.unit);
                } else if !bullish && pos.raw() > 0 {
                    ctx.market(b.instrument, spectra_core::Side::Sell, pos);
                }
                continue;
            }

            let Ok(short_size) = pos.checked_abs() else { continue };
            if bullish && pos.raw() <= 0 {
                let q = if pos.raw() < 0 { self.unit.checked_add(short_size) } else { Ok(self.unit) };
                if let Ok(q) = q {
                    ctx.market(b.instrument, spectra_core::Side::Buy, q);
                }
            } else if !bullish && pos.raw() > 0 {
                if let Ok(q) = pos.checked_add(self.unit) {
                    ctx.market(b.instrument, spectra_core::Side::Sell, q);
                }
            } else if !bullish && pos.is_zero() {
                ctx.market(b.instrument, spectra_core::Side::Sell, self.unit);
            }
        }
    }
}

const SMA_CROSS_DSL: &str = r#"
param fast: int = 10, min = 1, max = 1000, desc = "Fast moving average period";
param slow: int = 30, min = 2, max = 5000, desc = "Slow moving average period";
param qty: float = 100.0, min = 0.00000001, max = 1000000000.0;
param allow_short: bool = false;

on_bar {
    let min_bars = max(slow, fast);
    if bars_count < min_bars {
        return;
    }

    let bullish = sma(close, fast) > sma(close, slow);
    let pos = position;

    if not allow_short {
        if bullish and pos == 0 {
            market_buy(qty);
        } else if not bullish and pos > 0 {
            market_sell(pos);
        }
    } else {
        if bullish and pos <= 0 {
            let q = if pos < 0 { qty + abs(pos) } else { qty };
            market_buy(q);
        } else if not bullish and pos > 0 {
            let q = pos + qty;
            market_sell(q);
        } else if not bullish and pos == 0 {
            market_sell(qty);
        }
    }
}
"#;

#[test]
fn test_task_7_dsl_reproduces_sma_cross_exactly() {
    let bars = generate_market(42, 200);
    let cfg = BacktestConfig::default();

    // 1. Run reference C++/Rust built-in implementation
    let mut ref_strat =
        ReferenceSmaCross { fast: 10, slow: 30, unit: Qty::from_f64(100.0).unwrap(), shorts: false };
    let ref_res = run_backtest(&bars, &mut ref_strat, &cfg).unwrap();

    // 2. Run restricted DSL interpreted strategy
    let program = parse_and_validate(SMA_CROSS_DSL).expect("DSL script should validate");
    let mut dsl_strat = DslStrategy::new(program, &HashMap::new());
    let dsl_res = run_backtest(&bars, &mut dsl_strat, &cfg).unwrap();

    // 3. Verify bit-for-bit exact parity
    assert_eq!(ref_res.orders.len(), dsl_res.orders.len(), "order count");
    for (i, (ro, do_ord)) in ref_res.orders.iter().zip(dsl_res.orders.iter()).enumerate() {
        assert_eq!(ro.instrument, do_ord.instrument, "order {i} instrument");
        assert_eq!(ro.side, do_ord.side, "order {i} side");
        assert_eq!(ro.kind, do_ord.kind, "order {i} kind");
        assert_eq!(ro.qty, do_ord.qty, "order {i} qty");
        assert_eq!(ro.state, do_ord.state, "order {i} state");
    }

    assert_eq!(ref_res.metrics.total_return, dsl_res.metrics.total_return, "total return");
    assert_eq!(ref_res.metrics.sharpe, dsl_res.metrics.sharpe, "sharpe ratio");
    assert_eq!(ref_res.metrics.max_drawdown, dsl_res.metrics.max_drawdown, "max drawdown");
    assert_eq!(ref_res.equity_curve.len(), dsl_res.equity_curve.len(), "equity curve length");

    for (i, (re, de)) in ref_res.equity_curve.iter().zip(dsl_res.equity_curve.iter()).enumerate() {
        assert_eq!(re.equity, de.equity, "equity point {i} value");
        assert_eq!(re.cash, de.cash, "equity point {i} cash");
    }

    assert_eq!(
        ref_res.run.result_sha256, dsl_res.run.result_sha256,
        "result sha256 fingerprint must match bit-for-bit"
    );
}

#[test]
fn test_task_8_lookahead_is_rejected() {
    // Negative index into historical prices represents lookahead into the future
    let lookahead_script = r"
param fast: int = 10, min = 1, max = 100;
on_bar {
    let future_close = close[-1];
    if future_close > close {
        market_buy(100);
    }
}
";
    let err = parse_and_validate(lookahead_script).unwrap_err();
    assert_eq!(err.code, "lookahead_forbidden");
    assert_eq!(err.line, 4);
}

#[test]
fn test_task_8_unbounded_loops_are_rejected() {
    let loop_cases = [
        "param p: int = 1; on_bar { while true { market_buy(1); } }",
        "param p: int = 1; on_bar { loop { market_buy(1); } }",
        "param p: int = 1; on_bar { for x in 0..10 { market_buy(1); } }",
        "param p: int = 1; on_bar { fn recursive() { recursive(); } }",
        "param p: int = 1; on_bar { import os; }",
        "param p: int = 1; on_bar { eval(\"market_buy(1)\"); }",
    ];

    for case in loop_cases {
        let res = parse_and_validate(case);
        assert!(res.is_err(), "Expected rejection for: {case}");
    }
}

#[test]
fn test_task_8_fuzz_100_bad_inputs_returns_errors_without_panicking() {
    let bad_seeds: Vec<String> = vec![
        // 1-10: Syntax & incomplete scripts
        String::new(),
        "     \n\t  ".into(),
        "on_bar".into(),
        "param".into(),
        "param 123: int = 1;".into(),
        "param x: unknown_type = 10; on_bar {}".into(),
        "param x: int = ; on_bar {}".into(),
        "param x: int = 10 min = 1; on_bar {}".into(),
        "param x: int = 10, min = 100, max = 10; on_bar {}".into(),
        "param x: int = 5, min = 10, max = 20; on_bar {}".into(),
        // 11-20: Unclosed literals and blocks
        "param x: int = 10; on_bar { \"unclosed string }".into(),
        "param x: int = 10; on_bar { /* unclosed comment }".into(),
        "param x: int = 10; on_bar { let y = 10;".into(),
        "param x: int = 10; on_bar { let y = (10 + 20; }".into(),
        "param x: int = 10; on_bar { let y = [10; }".into(),
        "param x: int = 10; on_bar { if { market_buy(1); } }".into(),
        "param x: int = 10; on_bar { if true market_buy(1); }".into(),
        "param x: int = 10; on_bar { else { market_buy(1); } }".into(),
        "param x: int = 10; on_bar { return }".into(),
        "param x: int = 10; on_bar { 10 + ; }".into(),
        // 21-30: Undeclared identifiers & reserved keywords
        "param x: int = 10; on_bar { let y = undeclared_var + 1; }".into(),
        "param x: int = 10; on_bar { undeclared_var = 5; }".into(),
        "param x: int = 10; on_bar { let close = 10; }".into(),
        "param x: int = 10; on_bar { close = 10; }".into(),
        "param x: int = 10; on_bar { let position = 10; }".into(),
        "param x: int = 10; on_bar { position = 10; }".into(),
        "param x: int = 10; on_bar { x = 20; }".into(), // immutable parameter
        "param x: int = 10; on_bar { non_existent_function(); }".into(),
        "param x: int = 10; on_bar { market_buy(); }".into(),
        "param x: int = 10; on_bar { market_buy(1, 2, 3); }".into(),
        // 31-40: Lookahead variations
        "param x: int = 10; on_bar { let p = close[-1]; }".into(),
        "param x: int = 10; on_bar { let p = open[-10]; }".into(),
        "param x: int = 10; on_bar { let p = high[-100]; }".into(),
        "param x: int = 10; on_bar { let p = low[-2]; }".into(),
        "param x: int = 10; on_bar { let p = volume[-5]; }".into(),
        "param x: int = 10; on_bar { let p = not_a_series[0]; }".into(),
        "param x: int = 10; on_bar { let p = 123[0]; }".into(),
        "param x: int = 10; on_bar { sma(not_a_series, 10); }".into(),
        "param x: int = 10; on_bar { ema(not_a_series, 10); }".into(),
        "param x: int = 10; on_bar { rsi(not_a_series, 10); }".into(),
        // 41-50: Duplicate definitions & scope violations
        "param x: int = 10; param x: int = 20; on_bar {}".into(),
        "param x: int = 10; on_bar { { let y = 1; } let z = y; }".into(),
        "param x: int = 10; on_bar { if true { let y = 1; } else { let z = y; } }".into(),
        "param x: int = 10; on_bar { let a = 1; let a = 2; }".into(),
        "param x: int = 10; on_start { let a = 1; } on_bar { let b = a; }".into(),
        "param x: int = 10; on_bar { let a = a + 1; }".into(),
        "param x: int = 10; on_bar { min(1); }".into(),
        "param x: int = 10; on_bar { max(); }".into(),
        "param x: int = 10; on_bar { limit_buy(10); }".into(),
        "param x: int = 10; on_bar { cancel_order(1, 2); }".into(),
    ];

    let mut all_inputs = bad_seeds;
    // Generate remaining to make at least 100 bad inputs
    for i in 51..=120 {
        all_inputs.push(format!("param p_{i}: int = {i}; on_bar {{ let bad_{i} = invalid_token_{i} ###; }}"));
    }

    assert!(all_inputs.len() >= 100, "Must test at least 100 bad inputs");

    let mut error_count = 0;
    for (idx, input) in all_inputs.iter().enumerate() {
        let result = parse_and_validate(input);
        assert!(result.is_err(), "Input #{idx} was expected to fail validation but succeeded: '{input}'");
        let err = result.unwrap_err();
        assert!(err.line > 0, "Error line must be > 0: {err:?}");
        assert!(err.col > 0, "Error col must be > 0: {err:?}");
        assert!(!err.message.is_empty(), "Error message must not be empty");
        error_count += 1;
    }

    assert_eq!(error_count, all_inputs.len());
}

/// M32: a runaway script is stopped by its fuel budget. Each `ema` walks the whole price history,
/// so 500 of them per bar cost O(bars^2) per call site: without a budget this script's cost grows
/// without bound as the backtest runs. It halts the backtest with a strategy error, deterministically
/// at the same point every time, instead of running on.
#[test]
fn test_runaway_script_is_stopped_by_its_fuel_budget() {
    let bars = generate_market(7, 3_000);
    let cfg = BacktestConfig::default();
    let lines: String = (0..500).fold(String::new(), |mut s, i| {
        let _ = writeln!(s, "    let x{i} = ema(close, 10);");
        s
    });
    let script = format!("on_bar {{\n{lines}    if x0 < 0 {{\n        market_buy(1.0);\n    }}\n}}\n");
    let program = parse_and_validate(&script).expect("the script itself is valid");

    let run = |bars: &[Bar], fuel: u64| {
        let mut strategy = DslStrategy::new(program.clone(), &HashMap::new()).with_fuel_per_bar(fuel);
        run_backtest(bars, &mut strategy, &cfg)
    };
    let started = std::time::Instant::now();
    let err = run(&bars, 10_000).expect_err("the budget stops the script");
    assert!(started.elapsed() < std::time::Duration::from_secs(10), "took {:?}", started.elapsed());
    match &err {
        spectra_core::Error::Strategy(msg) => assert!(msg.contains("compute budget"), "{msg}"),
        other => panic!("expected a strategy error, got {other:?}"),
    }
    assert_eq!(
        format!("{:?}", run(&bars, 10_000).unwrap_err()),
        format!("{err:?}"),
        "halts the same way every time"
    );

    // Under the default budget the same script still runs to the end on data it fits in.
    let mut default = DslStrategy::new(program.clone(), &HashMap::new());
    assert!(run_backtest(&bars[..100], &mut default, &cfg).is_ok());
}

/// M32: user scripts cannot reach the network or the filesystem. The language has no I/O
/// builtins at all; every function call is checked against a fixed allowlist when the script is
/// validated, so such calls are refused before anything runs.
#[test]
fn test_scripts_cannot_call_network_or_filesystem_functions() {
    for call in [
        "fetch(1)",
        "http_get(1)",
        "connect(1)",
        "sock_send(1)",
        "fd_write(1)",
        "open(1)",
        "exec(1)",
        "env(1)",
    ] {
        let script = format!("on_bar {{\n    let x = {call};\n}}\n");
        let error = parse_and_validate(&script).expect_err(call);
        let name = call.trim_end_matches("(1)");
        assert!(error.message.contains(&format!("'{name}'")), "{call}: {error:?}");
    }
}

#[test]
#[allow(clippy::needless_raw_string_hashes)]
fn test_common_quant_strategy_templates_validate() {
    let templates = [
        // Dual Moving Average (SMA Cross)
        r#"
param fast: int = 10, min = 2, max = 100, desc = "Fast moving average period";
param slow: int = 30, min = 5, max = 300, desc = "Slow moving average period";
param qty: float = 100.0, min = 1.0, max = 1000000.0, desc = "Target order shares";

on_bar {
    let fast_ma = sma(fast);
    let slow_ma = sma(slow);

    if fast_ma > slow_ma {
        target_shares(qty);
    } else {
        target_shares(0);
    }
}
"#,
        // Dual EMA Trend Following
        r#"
param trend_len: int = 100, min = 10, max = 1000, desc = "Long-term trend filter";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < trend_len {
        return;
    }
    if close > ema(trend_len) and ema(20) > ema(trend_len) {
        target_shares(qty);
    } else {
        target_shares(0);
    }
}
"#,
        // Triple Moving Average Ribbon
        r#"
param fast: int = 10, min = 2, max = 50, desc = "Fast SMA period";
param med: int = 25, min = 5, max = 100, desc = "Medium SMA period";
param slow: int = 50, min = 10, max = 200, desc = "Slow SMA period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < slow {
        return;
    }
    let ma_fast = sma(fast);
    let ma_med = sma(med);
    let ma_slow = sma(slow);

    if ma_fast > ma_med and ma_med > ma_slow {
        target_shares(qty);
    } else if ma_fast < ma_med {
        target_shares(0);
    }
}
"#,
        // MACD Trend & Momentum
        r#"
param fast_len: int = 12, min = 2, max = 50, desc = "Fast EMA period";
param slow_len: int = 26, min = 5, max = 150, desc = "Slow EMA period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < slow_len {
        return;
    }
    let fast_ma = ema(fast_len);
    let slow_ma = ema(slow_len);
    let macd_line = fast_ma - slow_ma;

    if macd_line > 0 and close > fast_ma {
        target_shares(qty);
    } else if macd_line < 0 {
        target_shares(0);
    }
}
"#,
        // RSI Mean Reversion
        r#"
param period: int = 14, min = 2, max = 100;
param oversold: float = 30.0, min = 1.0, max = 50.0;
param exit_level: float = 55.0, min = 30.0, max = 90.0;
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= period {
        return;
    }
    let r = rsi(period);
    if position == 0 and r < oversold {
        target_shares(qty);
    } else if position > 0 and r > exit_level {
        target_shares(0);
    }
}
"#,
        // RSI Bullish Regime & Trend
        r#"
param period: int = 14, min = 2, max = 50, desc = "RSI calculation period";
param trend_filter: int = 50, min = 10, max = 200, desc = "Trend filter SMA period";
param bull_threshold: float = 55.0, min = 50.0, max = 70.0;
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= max(period, trend_filter) {
        return;
    }
    let r = rsi(period);
    let trend = sma(trend_filter);

    if close > trend and r > bull_threshold {
        target_shares(qty);
    } else if close < trend or r < 45.0 {
        target_shares(0);
    }
}
"#,
        // Rate of Change (ROC) Momentum
        r#"
param lookback: int = 20, min = 2, max = 250, desc = "ROC lookback period";
param entry_roc: float = 2.0, min = 0.0, max = 50.0, desc = "Minimum percentage return to trigger entry";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= lookback {
        return;
    }
    let past = close[lookback];
    let roc = (close - past) / past * 100.0;

    if roc > entry_roc and position == 0 {
        target_shares(qty);
    } else if roc < 0.0 and position > 0 {
        target_shares(0);
    }
}
"#,
        // Time-Series Momentum
        r#"
param lookback: int = 60, min = 2, max = 500, desc = "Bars to measure momentum over";
param threshold: float = 0.0, min = -1.0, max = 1.0, desc = "Minimum return over lookback to hold";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= lookback {
        return;
    }
    let past = close[lookback];
    let momentum = close / past - 1.0;
    if momentum > threshold {
        target_shares(qty);
    } else {
        target_shares(0);
    }
}
"#,
        // Donchian Breakout
        r#"
param qty: float = 100.0, min = 1.0, max = 1000000.0;
param exit_len: int = 20, min = 2, max = 500, desc = "Exit when close falls below moving average";

on_bar {
    if bars_count < 6 {
        return;
    }
    let recent_high = max(max(max(high[1], high[2]), high[3]), max(high[4], high[5]));
    if position == 0 and close > recent_high {
        target_shares(qty);
    } else if position > 0 and close < sma(exit_len) {
        target_shares(0);
    }
}
"#,
        // Bollinger Band Mean Reversion
        r#"
param period: int = 20, min = 5, max = 100, desc = "Central baseline SMA period";
param dev_pct: float = 2.0, min = 0.5, max = 10.0, desc = "Band deviation percentage";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < period {
        return;
    }
    let mid = sma(period);
    let lower_band = mid * (1.0 - dev_pct / 100.0);
    let upper_band = mid * (1.0 + dev_pct / 100.0);

    if close < lower_band and position == 0 {
        target_shares(qty);
    } else if close >= mid and position > 0 {
        target_shares(0);
    }
}
"#,
        // Typical Price Mean Reversion
        r#"
param period: int = 20, min = 5, max = 100, desc = "Moving average smoothing period";
param discount_pct: float = 1.5, min = 0.5, max = 10.0, desc = "Discount below baseline to buy";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < period {
        return;
    }
    let typical_price = (high + low + close) / 3.0;
    let baseline = sma(period);
    let buy_zone = baseline * (1.0 - discount_pct / 100.0);

    if typical_price < buy_zone and position == 0 {
        target_shares(qty);
    } else if typical_price >= baseline and position > 0 {
        target_shares(0);
    }
}
"#,
        // Volume-Confirmed Breakout
        r#"
param vol_multiple: float = 1.5, min = 1.0, max = 5.0, desc = "Volume surge multiplier";
param exit_len: int = 20, min = 5, max = 100, desc = "Trailing stop SMA period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < exit_len {
        return;
    }
    let avg_vol = (volume[1] + volume[2] + volume[3] + volume[4] + volume[5]) / 5.0;
    let vol_surge = volume > avg_vol * vol_multiple;
    let breakout = close > high[1] and close > open;

    if breakout and vol_surge and position == 0 {
        target_shares(qty);
    } else if position > 0 and close < sma(exit_len) {
        target_shares(0);
    }
}
"#,
        // High-Low Range Volatility Breakout
        r#"
param range_multiplier: float = 0.75, min = 0.1, max = 3.0, desc = "Range expansion breakout threshold";
param exit_len: int = 15, min = 5, max = 100, desc = "Moving average exit period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < exit_len {
        return;
    }
    let prev_range = high[1] - low[1];
    let breakout_level = high[1] + (prev_range * range_multiplier);

    if close > breakout_level and position == 0 {
        target_shares(qty);
    } else if position > 0 and close < sma(exit_len) {
        target_shares(0);
    }
}
"#,
    ];

    let bars = generate_market(42, 200);
    let cfg = BacktestConfig::default();

    for (idx, template) in templates.iter().enumerate() {
        let program = parse_and_validate(template)
            .unwrap_or_else(|err| panic!("template {idx} failed to validate: {err:?}"));
        let mut strategy = DslStrategy::new(program, &HashMap::new());
        let result = run_backtest(&bars, &mut strategy, &cfg);
        assert!(result.is_ok(), "template {idx} failed to execute backtest: {:?}", result.err());
    }
}

#[test]
#[allow(clippy::needless_raw_string_hashes)]
fn test_python_syntax_strategy_execution() {
    let py_script = r#"
# Dual Moving Average Cross in Python syntax
fast = 10
slow = 30
qty = 100.0

def on_bar():
    fast_ma = sma(fast)
    slow_ma = sma(slow)

    if fast_ma > slow_ma:
        target_shares(qty)
    else:
        target_shares(0)
"#;

    let program = parse_and_validate(py_script).expect("Python strategy should parse and validate");
    assert_eq!(program.params.len(), 3);
    assert_eq!(program.params[0].name, "fast");
    assert_eq!(program.params[1].name, "slow");
    assert_eq!(program.params[2].name, "qty");

    let bars = generate_market(1234, 150);
    let mut strategy = DslStrategy::new(program, &HashMap::new());
    let cfg = BacktestConfig::default();
    let res = run_backtest(&bars, &mut strategy, &cfg);
    assert!(res.is_ok(), "Python backtest failed: {:?}", res.err());
}

#[test]
#[allow(clippy::needless_raw_string_hashes)]
fn test_python_bare_body_syntax() {
    let py_bare = r#"
# Beginner-friendly bare Python script without def on_bar()
fast = 10
slow = 20

fast_ma = sma(fast)
slow_ma = sma(slow)

if fast_ma > slow_ma:
    target_shares(50.0)
else:
    target_shares(0)
"#;

    let program = parse_and_validate(py_bare).expect("Bare Python script should parse and validate");
    assert_eq!(program.params.len(), 2);
    let bars = generate_market(5678, 100);
    let mut strategy = DslStrategy::new(program, &HashMap::new());
    let res = run_backtest(&bars, &mut strategy, &BacktestConfig::default());
    assert!(res.is_ok());
}

#[test]
#[allow(clippy::needless_raw_string_hashes)]
fn test_all_13_python_templates_validate_and_run() {
    let py_templates = [
        // 1. Dual Moving Average (SMA Cross)
        r#"
fast = 10
slow = 30
qty = 100.0

def on_bar():
    fast_ma = sma(fast)
    slow_ma = sma(slow)

    if fast_ma > slow_ma:
        target_shares(qty)
    else:
        target_shares(0)
"#,
        // 2. Triple Moving Average Ribbon
        r#"
fast = 10
med = 25
slow = 50
qty = 100.0

def on_bar():
    if bars_count < slow:
        return

    ma_fast = sma(fast)
    ma_med = sma(med)
    ma_slow = sma(slow)

    if ma_fast > ma_med and ma_med > ma_slow:
        target_shares(qty)
    elif ma_fast < ma_med:
        target_shares(0)
"#,
        // 3. Dual EMA Trend Following
        r#"
trend_len = 100
qty = 100.0

def on_bar():
    if bars_count < trend_len:
        return

    if close > ema(trend_len) and ema(20) > ema(trend_len):
        target_shares(qty)
    else:
        target_shares(0)
"#,
        // 4. MACD Trend & Momentum
        r#"
fast_len = 12
slow_len = 26
qty = 100.0

def on_bar():
    if bars_count < slow_len:
        return

    fast_ma = ema(fast_len)
    slow_ma = ema(slow_len)
    macd_line = fast_ma - slow_ma

    if macd_line > 0 and close > fast_ma:
        target_shares(qty)
    elif macd_line < 0:
        target_shares(0)
"#,
        // 5. RSI Mean Reversion
        r#"
period = 14
oversold = 30.0
exit_level = 55.0
qty = 100.0

def on_bar():
    if bars_count <= period:
        return

    r = rsi(period)
    if position == 0 and r < oversold:
        target_shares(qty)
    elif position > 0 and r > exit_level:
        target_shares(0)
"#,
        // 6. RSI Bullish Regime & Trend
        r#"
period = 14
trend_filter = 50
bull_threshold = 55.0
qty = 100.0

def on_bar():
    if bars_count <= max(period, trend_filter):
        return

    r = rsi(period)
    trend = sma(trend_filter)

    if close > trend and r > bull_threshold:
        target_shares(qty)
    elif close < trend or r < 45.0:
        target_shares(0)
"#,
        // 7. Time-Series Momentum
        r#"
lookback = 60
threshold = 0.0
qty = 100.0

def on_bar():
    if bars_count <= lookback:
        return

    past = close[lookback]
    momentum = close / past - 1.0

    if momentum > threshold:
        target_shares(qty)
    else:
        target_shares(0)
"#,
        // 8. Rate of Change (ROC) Momentum
        r#"
lookback = 20
entry_roc = 2.0
qty = 100.0

def on_bar():
    if bars_count <= lookback:
        return

    past = close[lookback]
    roc = (close - past) / past * 100.0

    if roc > entry_roc and position == 0:
        target_shares(qty)
    elif roc < 0.0 and position > 0:
        target_shares(0)
"#,
        // 9. Donchian Breakout
        r#"
qty = 100.0
exit_len = 20

def on_bar():
    if bars_count < 6:
        return

    recent_high = max(max(max(high[1], high[2]), high[3]), max(high[4], high[5]))
    if position == 0 and close > recent_high:
        target_shares(qty)
    elif position > 0 and close < sma(exit_len):
        target_shares(0)
"#,
        // 10. Bollinger Band Mean Reversion
        r#"
period = 20
dev_pct = 2.0
qty = 100.0

def on_bar():
    if bars_count < period:
        return

    mid = sma(period)
    lower_band = mid * (1.0 - dev_pct / 100.0)

    if close < lower_band and position == 0:
        target_shares(qty)
    elif close >= mid and position > 0:
        target_shares(0)
"#,
        // 11. Typical Price Mean Reversion
        r#"
period = 20
discount_pct = 1.5
qty = 100.0

def on_bar():
    if bars_count < period:
        return

    typical_price = (high + low + close) / 3.0
    baseline = sma(period)
    buy_zone = baseline * (1.0 - discount_pct / 100.0)

    if typical_price < buy_zone and position == 0:
        target_shares(qty)
    elif typical_price >= baseline and position > 0:
        target_shares(0)
"#,
        // 12. Volume-Confirmed Breakout
        r#"
vol_multiple = 1.5
exit_len = 20
qty = 100.0

def on_bar():
    if bars_count < exit_len:
        return

    avg_vol = (volume[1] + volume[2] + volume[3] + volume[4] + volume[5]) / 5.0
    vol_surge = volume > avg_vol * vol_multiple
    breakout = close > high[1] and close > open

    if breakout and vol_surge and position == 0:
        target_shares(qty)
    elif position > 0 and close < sma(exit_len):
        target_shares(0)
"#,
        // 13. High-Low Range Volatility Breakout
        r#"
range_multiplier = 0.75
exit_len = 15
qty = 100.0

def on_bar():
    if bars_count < exit_len:
        return

    prev_range = high[1] - low[1]
    breakout_level = high[1] + (prev_range * range_multiplier)

    if close > breakout_level and position == 0:
        target_shares(qty)
    elif position > 0 and close < sma(exit_len):
        target_shares(0)
"#,
    ];

    let bars = generate_market(999, 150);
    let cfg = BacktestConfig::default();

    for (idx, tmpl) in py_templates.iter().enumerate() {
        let program = parse_and_validate(tmpl)
            .unwrap_or_else(|err| panic!("Python template {idx} failed validation: {err:?}"));
        let mut strategy = DslStrategy::new(program, &HashMap::new());
        let res = run_backtest(&bars, &mut strategy, &cfg);
        assert!(res.is_ok(), "Python template {idx} failed backtest run: {:?}", res.err());
    }
}

#[test]
fn test_python_disallowed_features_rejected() {
    // 1. Imports are rejected with friendly error
    let err_import = parse_and_validate("import os\ndef on_bar():\n    pass").unwrap_err();
    assert_eq!(err_import.code, "disallowed_import");
    assert!(err_import.message.contains("import statements are not permitted"));

    // 2. While loops are rejected
    let err_while = parse_and_validate("def on_bar():\n    while True:\n        pass").unwrap_err();
    assert_eq!(err_while.code, "unbounded_loop");

    // 3. For loops are rejected
    let err_for = parse_and_validate("def on_bar():\n    for i in range(10):\n        pass").unwrap_err();
    assert_eq!(err_for.code, "unbounded_loop");

    // 4. Classes are rejected
    let err_class = parse_and_validate("class MyStrategy:\n    def on_bar():\n        pass").unwrap_err();
    assert_eq!(err_class.code, "disallowed_class");

    // 5. Lookahead indexing is rejected
    let err_lookahead = parse_and_validate("def on_bar():\n    let x = close[-1]").unwrap_err();
    assert_eq!(err_lookahead.code, "lookahead_forbidden");
}
