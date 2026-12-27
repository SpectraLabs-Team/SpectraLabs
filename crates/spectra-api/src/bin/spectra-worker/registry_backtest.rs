//! Registry backtest helpers extracted from `spectra-worker.rs`.

use spectra_api::engine;
use spectra_core::json::Json;
use spectra_engine::Strategy;
use spectra_research::ParamSet;

#[derive(Debug)]
struct SmaCross(usize, usize);

impl Strategy for SmaCross {
    fn on_bar(&mut self, ctx: &mut spectra_engine::Context<'_>, bars: &[spectra_core::Bar]) {
        for bar in bars {
            let id = bar.instrument;
            let history = ctx.history(id);
            if history.len() < self.1 {
                continue;
            }
            let sma = |period: usize| -> i128 {
                history[history.len() - period..]
                    .iter()
                    .map(|item| i128::from(item.close.raw()))
                    .sum::<i128>()
                    / i128::try_from(period).unwrap_or(1)
            };
            let position = ctx.position(id);
            if sma(self.0) > sma(self.1) && position.is_zero() {
                if let Ok(quantity) = spectra_core::Qty::from_f64(1.0) {
                    ctx.market(id, spectra_core::Side::Buy, quantity);
                }
            } else if sma(self.0) <= sma(self.1) && position.raw() > 0 {
                ctx.market(id, spectra_core::Side::Sell, position);
            }
        }
    }
}

/// The run's series as CSV files: `equity_curve`, `trades` and `returns`.
fn backtest_artifacts(result: &spectra_engine::BacktestResult, returns: &[f64]) -> Json {
    use std::fmt::Write as _;
    let mut equity = String::from("ts_ns,equity,cash\n");
    for point in &result.equity_curve {
        let _ = writeln!(equity, "{},{},{}", point.ts_ns, point.equity, point.cash);
    }
    let mut trades = String::from("seq,ts_ns,instrument,side,qty,price,fee,realized,cash_after\n");
    for entry in result.ledger.journal().iter().filter(|e| e.kind == spectra_core::EntryType::Fill) {
        let fill = &entry.fill;
        let side = match fill.side {
            spectra_core::Side::Buy => "buy",
            spectra_core::Side::Sell => "sell",
        };
        let _ = writeln!(
            trades,
            "{},{},{},{side},{},{},{},{},{}",
            entry.seq,
            fill.ts_ns,
            fill.instrument,
            fill.qty,
            fill.price,
            fill.fee,
            entry.realized,
            entry.cash_after
        );
    }
    // Returns start at the second equity point (one per period).
    let mut series = String::from("ts_ns,return\n");
    for (point, value) in result.equity_curve.iter().skip(1).zip(returns) {
        let _ = writeln!(series, "{},{value:?}", point.ts_ns);
    }
    Json::object()
        .with("equity_curve", Json::string(equity))
        .with("trades", Json::string(trades))
        .with("returns", Json::string(series))
}

fn registry_str_field(j: &Json, key: &str, default: &str) -> Result<String, (u16, String)> {
    match j.find(key) {
        None | Some(Json::Null) => Ok(default.to_string()),
        Some(Json::String(s)) => Ok(s.clone()),
        _ => Err((422, format!("{key} must be a string."))),
    }
}

fn registry_int_field(j: &Json, key: &str, default: i64, msg: &str) -> Result<i64, (u16, String)> {
    match j.find(key) {
        None | Some(Json::Null) => Ok(default),
        Some(Json::Int(v)) => Ok(*v),
        Some(Json::Double(d)) if d.fract() == 0.0 && d.abs() < 9e15 => Ok(*d as i64),
        Some(Json::String(s)) => s.trim().parse().map_err(|_| (422, msg.to_string())),
        _ => Err((422, msg.to_string())),
    }
}

/// Executes an SMA cross backtest from an Experiment Registry payload with CSV data.
pub(crate) fn execute_registry_backtest(payload: &Json) -> Result<Json, (u16, String)> {
    let csv = registry_str_field(payload, "csv", "")?;
    if csv.trim().is_empty() {
        return Err((422, "csv must not be empty.".into()));
    }
    if csv.len() > 10_000_000 {
        return Err((413, "Dataset CSV exceeds the 10 MB limit.".into()));
    }
    let fast = registry_int_field(payload, "fast", 5, "fast must be a positive integer.")?;
    let slow = registry_int_field(payload, "slow", 20, "slow must be a positive integer.")?;
    if !(1..1000).contains(&fast) || !(2..=1000).contains(&slow) || fast >= slow {
        return Err((422, "SMA periods must satisfy 1 <= fast < slow <= 1000.".into()));
    }
    let experiment_id = registry_str_field(payload, "experiment_id", "")?;
    if experiment_id.trim().is_empty() || experiment_id.len() > 128 {
        return Err((422, "experiment_id is required and must be at most 128 characters.".into()));
    }
    let note = registry_str_field(payload, "note", "")?;
    if note.len() > 2_000 {
        return Err((422, "note must be at most 2,000 characters.".into()));
    }
    let dataset = spectra_data::load_csv(csv.as_bytes(), &spectra_data::CsvOptions::default())
        .map_err(|error| (422, format!("Dataset CSV is invalid: {error}")))?;
    let config = spectra_engine::BacktestConfig::default();
    let mut strategy = SmaCross(usize::try_from(fast).unwrap_or(5), usize::try_from(slow).unwrap_or(20));
    let result = spectra_engine::run_backtest(&dataset.bars, &mut strategy, &config)
        .map_err(|error| (422, error.to_string()))?;
    let returns = spectra_engine::returns_from_curve(&result.equity_curve);
    let artifacts = backtest_artifacts(&result, &returns);
    let params = ParamSet::from_pairs([("fast", fast as f64), ("slow", slow as f64)]);
    let metrics = spectra_registry::registry::metrics_to_json(&result.metrics)
        .map_err(|error| (422, error.to_string()))?;
    let config_json =
        spectra_registry::registry::config_to_json(&config).map_err(|error| (422, error.to_string()))?;
    let params_json =
        spectra_registry::registry::params_to_json(&params).map_err(|error| (422, error.to_string()))?;
    let returns_json = returns
        .into_iter()
        .map(|value| Json::number(value).map_err(|error| (422, error.to_string())))
        .collect::<Result<Vec<_>, _>>()?;
    let strategy_sha256 = spectra_core::sha256_hex(b"spectra:builtin:sma-cross:v1");
    Ok(Json::object()
        .with("experiment_id", Json::string(experiment_id))
        .with("dataset_id", Json::string(dataset.info.id))
        .with("strategy", Json::string("sma_cross"))
        .with("strategy_sha256", Json::string(strategy_sha256))
        .with("params", params_json)
        .with("config", config_json)
        .with("metrics", metrics)
        .with("returns", Json::Array(returns_json))
        .with("note", Json::string(note))
        .with(engine::BACKTEST_ARTIFACTS_KEY, artifacts)
        .with(
            "run",
            Json::object()
                .with("engine_version", Json::string(result.run.engine_version))
                .with("dataset_sha256", Json::string(result.run.dataset_sha256))
                .with("config_sha256", Json::string(result.run.config_sha256))
                .with("result_sha256", Json::string(result.run.result_sha256))
                .with("seed", Json::string(result.run.seed.to_string()))
                .with("bar_count", Json::integer(i64::try_from(result.run.bar_count).unwrap_or(i64::MAX))),
        ))
}
