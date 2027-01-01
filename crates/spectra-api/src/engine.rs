//! Engine routes: request validation and the calls into the risk engine.
//! Everything here is synchronous; the HTTP layer runs it on the blocking pool.

use spectra_core::{Error, Json};
use spectra_risk::{
    benchmark, stress_test, Backend, DependenceModel, Metric, Portfolio, RiskConfig, RiskEngine, SCENARIOS,
};

/// Total simulated paths one benchmark request may cost (as in the Python backend).
pub const BENCHMARK_PATH_BUDGET: u64 = 10_000_000;

/// A route's result: JSON, or an HTTP status and a message.
pub type Reply = Result<Json, (u16, String)>;

/// JSON text for the browser: like [`Json::dump`], but doubles use the
/// shortest representation that round-trips (`0.99`, not
/// `0.98999999999999999`). Same values, friendlier display.
pub fn to_text(j: &Json) -> String {
    let mut out = String::new();
    write_text(j, &mut out);
    out
}

fn write_text(j: &Json, out: &mut String) {
    match j {
        Json::Double(d) if d.is_finite() => {
            let s = format!("{d}");
            out.push_str(&s);
        }
        Json::Array(items) => {
            out.push('[');
            for (i, v) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_text(v, out);
            }
            out.push(']');
        }
        Json::Object(members) => {
            out.push('{');
            for (i, (k, v)) in members.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&Json::string(k.clone()).dump());
                out.push(':');
                write_text(v, out);
            }
            out.push('}');
        }
        other => out.push_str(&other.dump()),
    }
}

pub(crate) fn unprocessable(msg: impl Into<String>) -> (u16, String) {
    (422, msg.into())
}

fn engine_error(e: &Error) -> (u16, String) {
    match e {
        Error::Cancelled => (409, e.to_string()),
        Error::InvalidArgument(_) | Error::Data(_) | Error::Unsupported(_) => (422, e.to_string()),
        _ => (500, e.to_string()),
    }
}

/// An integer field: a JSON integer, an integral number, or a numeric string.
fn int_field(j: &Json, key: &str, default: i64, msg: &str) -> Result<i64, (u16, String)> {
    match j.find(key) {
        None | Some(Json::Null) => Ok(default),
        Some(Json::Int(v)) => Ok(*v),
        Some(Json::Double(d)) if d.fract() == 0.0 && d.abs() < 9e15 => Ok(*d as i64),
        Some(Json::String(s)) => s.trim().parse().map_err(|_| unprocessable(msg)),
        _ => Err(unprocessable(msg)),
    }
}

fn float_field(j: &Json, key: &str, default: f64, msg: &str) -> Result<f64, (u16, String)> {
    match j.find(key) {
        None | Some(Json::Null) => Ok(default),
        Some(Json::Int(v)) => Ok(*v as f64),
        Some(Json::Double(d)) => Ok(*d),
        Some(Json::String(s)) => {
            s.trim().parse::<f64>().ok().filter(|v| v.is_finite()).ok_or_else(|| unprocessable(msg))
        }
        _ => Err(unprocessable(msg)),
    }
}

fn str_field(j: &Json, key: &str, default: &str) -> Result<String, (u16, String)> {
    match j.find(key) {
        None | Some(Json::Null) => Ok(default.to_string()),
        Some(Json::String(s)) => Ok(s.clone()),
        _ => Err(unprocessable(format!("{key} must be a string."))),
    }
}

fn simulations(j: &Json, default: i64) -> Result<u64, (u16, String)> {
    let n = int_field(j, "simulations", default, "Simulation count must be an integer.")?;
    // Cap per-request paths to bound memory: the simulation retains ~8 bytes
    // per path, so 100M paths held ~835MB and, under the 32-way compute
    // semaphore, could reach ~26GB across concurrent requests. 10M (~80MB) is
    // the same ceiling the benchmark path already enforces.
    if !(1_000..=10_000_000).contains(&n) {
        return Err(unprocessable("Simulations must be between 1,000 and 10,000,000."));
    }
    Ok(n as u64)
}

fn portfolio(j: &Json) -> Result<Portfolio, (u16, String)> {
    let csv = match j.find("portfolio_csv") {
        Some(Json::String(s)) if !s.trim().is_empty() => s,
        _ => return Err(unprocessable("Portfolio CSV is required.")),
    };
    if csv.len() > 10_000_000 {
        return Err((413, "Portfolio CSV exceeds the 10 MB limit.".into()));
    }
    Portfolio::from_csv_str(csv).map_err(|e| engine_error(&e))
}

fn float_array(j: &Json, key: &str) -> Result<Vec<f64>, (u16, String)> {
    let Some(Json::Array(arr)) = j.find(key) else {
        return Err(unprocessable(format!("{key} must be an array of numbers.")));
    };
    if arr.is_empty() {
        return Err(unprocessable(format!("{key} cannot be empty.")));
    }
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        match item {
            Json::Int(v) => out.push(*v as f64),
            Json::Double(d) if d.is_finite() => out.push(*d),
            _ => return Err(unprocessable(format!("Elements of {key} must be finite numbers."))),
        }
    }
    Ok(out)
}

fn run_options(j: &Json, base: RiskConfig) -> Result<RiskConfig, (u16, String)> {
    let mut cfg = base;
    let seed = int_field(j, "seed", cfg.seed as i64, "Seed must be a non-negative integer.")?;
    cfg.seed = u64::try_from(seed).map_err(|_| unprocessable("Seed must be a non-negative integer."))?;
    cfg.backend = Backend::parse(&str_field(j, "backend", "auto")?).map_err(|e| engine_error(&e))?;
    let days = float_field(j, "horizon_days", cfg.horizon_years * 252.0, "horizon_days must be numeric.")?;
    if !(days > 0.0 && days <= 252.0 * 30.0) {
        return Err(unprocessable("horizon_days must be between 0 and 7560 (30 years)."));
    }
    cfg.horizon_years = days / 252.0;

    let dep_str = j.find("dependence").or_else(|| j.find("copula")).and_then(|v| match v {
        Json::String(s) => Some(s.as_str()),
        _ => None,
    });
    if let Some(dep) = dep_str {
        cfg.dependence = match dep {
            "aggregate" => DependenceModel::Aggregate,
            "gaussian_copula" | "gaussian" => DependenceModel::GaussianCopula,
            "t_copula" | "t" | "student_t" => {
                let df = int_field(j, "degrees_of_freedom", 4, "degrees_of_freedom must be an integer.")?;
                if !(3..=100).contains(&df) {
                    return Err(unprocessable("degrees_of_freedom must be between 3 and 100."));
                }
                DependenceModel::TCopula { degrees_of_freedom: df as u32 }
            }
            "clayton" | "clayton_copula" => {
                let theta = float_field(j, "theta", 2.0, "theta must be numeric.")?;
                if theta <= 0.0 {
                    return Err(unprocessable("Clayton copula parameter theta must be positive."));
                }
                DependenceModel::ClaytonCopula { theta }
            }
            _ => return Err(unprocessable(format!("Unknown dependence model: {dep}"))),
        };
    }
    Ok(cfg)
}

/// The validated arguments of a risk request: metric name, portfolio, settings.
fn risk_args(j: &Json) -> Result<(String, Portfolio, RiskConfig), (u16, String)> {
    let metric = str_field(j, "metric", "var")?.trim().to_ascii_lowercase();
    if metric.is_empty() || !metric.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err(unprocessable("Metric name is invalid."));
    }
    let confidence = float_field(j, "confidence", 0.99, "Confidence must be numeric.")?;
    let sims = simulations(j, 1_000_000)?;
    if !(confidence > 0.5 && confidence < 1.0) {
        return Err(unprocessable("Confidence must be between 0.5 and 1.0."));
    }
    let p = portfolio(j)?;
    let cfg = run_options(j, RiskConfig { confidence, simulations: sims, ..RiskConfig::default() })?;
    Ok((metric, p, cfg))
}

/// Calculate the requested portfolio risk metric from a JSON request.
///
/// # Errors
///
/// Returns an HTTP-style error when request fields are invalid, the portfolio
/// cannot be parsed, or the risk engine cannot calculate the requested metric.
pub fn risk(j: &Json) -> Reply {
    // A misspelt field (e.g. "confidnce") must not be dropped silently and run
    // at its default: reject any key the risk request does not understand.
    const KNOWN: &[&str] = &[
        "portfolio_csv",
        "csv",
        "metric",
        "confidence",
        "simulations",
        "seed",
        "backend",
        "horizon_days",
        "dependence",
        "copula",
        "degrees_of_freedom",
        "theta",
    ];
    if let Ok(entries) = j.entries() {
        for (key, _) in entries {
            if !KNOWN.contains(&key.as_str()) {
                return Err(unprocessable(format!("Unknown field: {key}")));
            }
        }
    }
    let (metric, p, cfg) = risk_args(j)?;
    let report = RiskEngine::new().calculate_named(&metric, &p, &cfg).map_err(|e| engine_error(&e))?;
    Ok(report.to_json_value())
}

/// Detect market regime from returns using 2-state Gaussian HMM.
///
/// # Errors
///
/// Returns an HTTP error if the returns series is invalid or too short.
pub fn regimes(j: &Json) -> Reply {
    let returns = float_array(j, "returns")?;
    let portfolio_val = float_field(j, "portfolio_value", 100_000.0, "portfolio_value must be numeric.")?;
    let confidence = float_field(j, "confidence", 0.99, "confidence must be numeric.")?;
    let horizon_days = float_field(j, "horizon_days", 1.0, "horizon_days must be numeric.")?;
    let horizon_years = horizon_days / 252.0;
    let model_type = str_field(j, "model", "hmm2")?.to_ascii_lowercase();

    if model_type == "hmm3" {
        let model = spectra_risk::Regime3State::fit(&returns).unwrap_or_else(|_| {
            let states = spectra_risk::Regime3State::initialize_from_data(&returns).unwrap_or([
                spectra_risk::RegimeState {
                    mu_daily: 0.0005,
                    sigma_daily: 0.007,
                    volatility_annualized: 0.11,
                },
                spectra_risk::RegimeState { mu_daily: 0.0, sigma_daily: 0.012, volatility_annualized: 0.19 },
                spectra_risk::RegimeState {
                    mu_daily: -0.001,
                    sigma_daily: 0.025,
                    volatility_annualized: 0.40,
                },
            ]);
            spectra_risk::Regime3State {
                state_0: states[0],
                state_1: states[1],
                state_2: states[2],
                transitions: [[0.85, 0.12, 0.03], [0.10, 0.80, 0.10], [0.05, 0.15, 0.80]],
                initial_probs: [0.6, 0.3, 0.1],
                filtered_probs: [0.6, 0.3, 0.1],
                current_regime: 0,
            }
        });
        let (v_bull, v_neut, v_cris, cur_v) =
            model.regime_conditional_var(portfolio_val, horizon_years, confidence);

        let state_json = |s: &spectra_risk::RegimeState| {
            Json::object()
                .with("mu_daily", Json::number(s.mu_daily).unwrap_or(Json::Null))
                .with("sigma_daily", Json::number(s.sigma_daily).unwrap_or(Json::Null))
                .with("volatility_annualized", Json::number(s.volatility_annualized).unwrap_or(Json::Null))
        };

        let decoded = model.decode_viterbi(&returns);
        let decoded_strs: Vec<Json> = decoded
            .iter()
            .map(|&r| match r {
                0 => Json::string("bull"),
                1 => Json::string("neutral"),
                _ => Json::string("crisis"),
            })
            .collect();

        let cur_str = match model.current_regime {
            0 => "bull",
            1 => "neutral",
            _ => "crisis",
        };

        return Ok(Json::object()
            .with("model", Json::string("hmm3"))
            .with("current_regime", Json::string(cur_str))
            .with("regime_bull_var", Json::number(v_bull).unwrap_or(Json::Null))
            .with("regime_neutral_var", Json::number(v_neut).unwrap_or(Json::Null))
            .with("regime_crisis_var", Json::number(v_cris).unwrap_or(Json::Null))
            .with("current_regime_var", Json::number(cur_v).unwrap_or(Json::Null))
            .with("state_bull", state_json(&model.state_0))
            .with("state_neutral", state_json(&model.state_1))
            .with("state_crisis", state_json(&model.state_2))
            .with("viterbi_path", Json::Array(decoded_strs)));
    }

    if model_type == "jump" || model_type == "jump_model" {
        let lambda = float_field(j, "jump_penalty", 0.05, "jump_penalty must be numeric.")?;
        let model =
            spectra_risk::StatisticalJumpModel::fit(&returns, lambda).map_err(|e| engine_error(&e))?;

        let decoded_strs: Vec<Json> = model
            .states
            .iter()
            .map(|&s| if s == 0 { Json::string("calm") } else { Json::string("crisis") })
            .collect();

        let cur_str = if model.current_state == 0 { "calm" } else { "crisis" };

        let state_json = |s: &spectra_risk::RegimeState| {
            Json::object()
                .with("mu_daily", Json::number(s.mu_daily).unwrap_or(Json::Null))
                .with("sigma_daily", Json::number(s.sigma_daily).unwrap_or(Json::Null))
                .with("volatility_annualized", Json::number(s.volatility_annualized).unwrap_or(Json::Null))
        };

        return Ok(Json::object()
            .with("model", Json::string("jump_model"))
            .with("jump_penalty", Json::number(model.jump_penalty).unwrap_or(Json::Null))
            .with("jump_count", Json::integer(model.jump_count as i64))
            .with("persistence_ratio", Json::number(model.persistence_ratio).unwrap_or(Json::Null))
            .with("current_regime", Json::string(cur_str))
            .with("current_state", Json::integer(model.current_state as i64))
            .with("state_0", state_json(&model.state_0))
            .with("state_1", state_json(&model.state_1))
            .with("viterbi_path", Json::Array(decoded_strs)));
    }

    let model = spectra_risk::RegimeModel::fit(&returns).unwrap_or_else(|_| {
        let total_mean = spectra_risk::returns::mean(&returns);
        let total_std = spectra_risk::returns::variance(&returns).sqrt().max(1e-6);
        let s0 = spectra_risk::RegimeState {
            mu_daily: total_mean + 0.0003,
            sigma_daily: (total_std * 0.7).max(1e-6),
            volatility_annualized: (total_std * 0.7 * spectra_risk::returns::TRADING_DAYS_PER_YEAR.sqrt())
                .max(1e-6),
        };
        let s1 = spectra_risk::RegimeState {
            mu_daily: total_mean - 0.0005,
            sigma_daily: (total_std * 1.6).max(1e-6),
            volatility_annualized: (total_std * 1.6 * spectra_risk::returns::TRADING_DAYS_PER_YEAR.sqrt())
                .max(1e-6),
        };
        spectra_risk::RegimeModel {
            state_0: s0,
            state_1: s1,
            transitions: [[0.95, 0.05], [0.10, 0.90]],
            initial_probs: [0.7, 0.3],
            current_high_vol_prob: 0.3,
            current_regime: spectra_risk::MarketRegime::LowVolatility,
        }
    });
    let (v0, v1, cur_v) = model.regime_conditional_var(portfolio_val, horizon_years, confidence);

    let state_json = |s: &spectra_risk::RegimeState| {
        Json::object()
            .with("mu_daily", Json::number(s.mu_daily).unwrap_or(Json::Null))
            .with("sigma_daily", Json::number(s.sigma_daily).unwrap_or(Json::Null))
            .with("volatility_annualized", Json::number(s.volatility_annualized).unwrap_or(Json::Null))
    };

    let trans_json = Json::Array(vec![
        Json::Array(vec![
            Json::number(model.transitions[0][0]).unwrap_or(Json::Null),
            Json::number(model.transitions[0][1]).unwrap_or(Json::Null),
        ]),
        Json::Array(vec![
            Json::number(model.transitions[1][0]).unwrap_or(Json::Null),
            Json::number(model.transitions[1][1]).unwrap_or(Json::Null),
        ]),
    ]);

    let decoded = model.decode_viterbi(&returns);
    let decoded_strs: Vec<Json> = decoded.iter().map(|r| Json::string(r.as_str())).collect();

    Ok(Json::object()
        .with("model", Json::string("hmm2"))
        .with("current_regime", Json::string(model.current_regime.as_str()))
        .with("current_high_vol_prob", Json::number(model.current_high_vol_prob).unwrap_or(Json::Null))
        .with("regime_0_var", Json::number(v0).unwrap_or(Json::Null))
        .with("regime_1_var", Json::number(v1).unwrap_or(Json::Null))
        .with("current_regime_var", Json::number(cur_v).unwrap_or(Json::Null))
        .with("state_0", state_json(&model.state_0))
        .with("state_1", state_json(&model.state_1))
        .with("transitions", trans_json)
        .with("viterbi_path", Json::Array(decoded_strs)))
}

/// Fit GARCH(1,1), GJR-GARCH(1,1), or EGARCH(1,1) volatility model and forecast next-step volatility.
///
/// # Errors
///
/// Returns an HTTP error if the returns series is invalid or has negligible variance.
pub fn garch(j: &Json) -> Reply {
    let returns = float_array(j, "returns")?;
    let model_type = str_field(j, "model", "garch11")?.to_ascii_lowercase();

    if model_type == "gjr_garch" || model_type == "gjr" {
        let model = spectra_risk::GjrGarch11::fit(&returns).map_err(|e| engine_error(&e))?;
        let last_r = *returns.last().unwrap_or(&0.0);
        let forecast_1d_var = model.forecast_variance(last_r, None, 1).map_err(|e| engine_error(&e))?;
        let forecast_1d_vol_ann = (forecast_1d_var.max(0.0) * 252.0).sqrt();

        return Ok(Json::object()
            .with("model", Json::string("gjr_garch"))
            .with("omega", Json::number(model.omega).unwrap_or(Json::Null))
            .with("alpha", Json::number(model.alpha).unwrap_or(Json::Null))
            .with("gamma", Json::number(model.gamma).unwrap_or(Json::Null))
            .with("beta", Json::number(model.beta).unwrap_or(Json::Null))
            .with("persistence", Json::number(model.persistence).unwrap_or(Json::Null))
            .with("unconditional_variance", Json::number(model.unconditional_variance).unwrap_or(Json::Null))
            .with("log_likelihood", Json::number(model.log_likelihood).unwrap_or(Json::Null))
            .with("forecast_1d_variance", Json::number(forecast_1d_var).unwrap_or(Json::Null))
            .with(
                "forecast_1d_volatility_annualized",
                Json::number(forecast_1d_vol_ann).unwrap_or(Json::Null),
            ));
    }

    if model_type == "egarch" {
        let model = spectra_risk::Egarch11::fit(&returns).map_err(|e| engine_error(&e))?;
        let last_r = *returns.last().unwrap_or(&0.0);
        let forecast_1d_var = model.forecast_variance(last_r, None, 1).map_err(|e| engine_error(&e))?;
        let forecast_1d_vol_ann = (forecast_1d_var.max(0.0) * 252.0).sqrt();

        return Ok(Json::object()
            .with("model", Json::string("egarch"))
            .with("omega", Json::number(model.omega).unwrap_or(Json::Null))
            .with("alpha", Json::number(model.alpha).unwrap_or(Json::Null))
            .with("gamma", Json::number(model.gamma).unwrap_or(Json::Null))
            .with("beta", Json::number(model.beta).unwrap_or(Json::Null))
            .with("persistence", Json::number(model.persistence).unwrap_or(Json::Null))
            .with("unconditional_variance", Json::number(model.unconditional_variance).unwrap_or(Json::Null))
            .with("log_likelihood", Json::number(model.log_likelihood).unwrap_or(Json::Null))
            .with("forecast_1d_variance", Json::number(forecast_1d_var).unwrap_or(Json::Null))
            .with(
                "forecast_1d_volatility_annualized",
                Json::number(forecast_1d_vol_ann).unwrap_or(Json::Null),
            ));
    }

    let model = spectra_risk::Garch11::fit(&returns).map_err(|e| engine_error(&e))?;
    let last_r = *returns.last().unwrap_or(&0.0);
    let forecast_1d_var = model.forecast_variance(last_r, None, 1).map_err(|e| engine_error(&e))?;
    let forecast_1d_vol_ann = (forecast_1d_var.max(0.0) * 252.0).sqrt();

    Ok(Json::object()
        .with("model", Json::string("garch11"))
        .with("omega", Json::number(model.omega).unwrap_or(Json::Null))
        .with("alpha", Json::number(model.alpha).unwrap_or(Json::Null))
        .with("beta", Json::number(model.beta).unwrap_or(Json::Null))
        .with("persistence", Json::number(model.persistence).unwrap_or(Json::Null))
        .with("unconditional_variance", Json::number(model.unconditional_variance).unwrap_or(Json::Null))
        .with("log_likelihood", Json::number(model.log_likelihood).unwrap_or(Json::Null))
        .with("forecast_1d_variance", Json::number(forecast_1d_var).unwrap_or(Json::Null))
        .with("forecast_1d_volatility_annualized", Json::number(forecast_1d_vol_ann).unwrap_or(Json::Null)))
}

/// Fit EVT Peaks-Over-Threshold model to loss tail and compute EVT VaR / CVaR.
///
/// # Errors
///
/// Returns an HTTP error if the loss series is invalid or has too few observations.
#[allow(clippy::similar_names)]
pub fn evt(j: &Json) -> Reply {
    let losses = float_array(j, "losses")?;
    let confidence = float_field(j, "confidence", 0.99, "confidence must be numeric.")?;
    let threshold_quantile =
        float_field(j, "threshold_quantile", 0.85, "threshold_quantile must be numeric.")?;

    let model = spectra_risk::EvtTailModel::fit(&losses, threshold_quantile).map_err(|e| engine_error(&e))?;
    let evt_var = model.var(confidence).map_err(|e| engine_error(&e))?;
    let evt_cvar = model.cvar(confidence).map_err(|e| engine_error(&e))?;

    Ok(Json::object()
        .with("threshold", Json::number(model.threshold).unwrap_or(Json::Null))
        .with("xi", Json::number(model.xi).unwrap_or(Json::Null))
        .with("beta", Json::number(model.beta).unwrap_or(Json::Null))
        .with("total_observations", Json::integer(model.total_observations as i64))
        .with("exceedances_count", Json::integer(model.exceedances_count as i64))
        .with("ks_statistic", Json::number(model.ks_statistic).unwrap_or(Json::Null))
        .with("passes_goodness_of_fit", Json::boolean(model.passes_goodness_of_fit))
        .with("evt_var", Json::number(evt_var).unwrap_or(Json::Null))
        .with("evt_cvar", Json::number(evt_cvar).unwrap_or(Json::Null)))
}

/// Run Kupiec, Christoffersen, and Fissler-Ziegel VaR/ES backtest on realized losses vs forecasts.
///
/// # Errors
///
/// Returns an HTTP error if the loss or forecast series is invalid or sizes mismatch.
pub fn backtest(j: &Json) -> Reply {
    let realized = float_array(j, "realized_losses")?;
    let forecasts = float_array(j, "var_forecasts")?;
    let confidence = float_field(j, "confidence", 0.99, "confidence must be numeric.")?;

    let res = spectra_risk::backtest_var(&realized, &forecasts, confidence).map_err(|e| engine_error(&e))?;

    let mut out = Json::object()
        .with("total_observations", Json::integer(res.total_observations as i64))
        .with("exceptions_count", Json::integer(res.exceptions_count as i64))
        .with("expected_exceptions", Json::number(res.expected_exceptions).unwrap_or(Json::Null))
        .with("failure_rate", Json::number(res.failure_rate).unwrap_or(Json::Null))
        .with("kupiec_stat", Json::number(res.kupiec_stat).unwrap_or(Json::Null))
        .with("kupiec_p_value", Json::number(res.kupiec_p_value).unwrap_or(Json::Null))
        .with("christoffersen_stat", Json::number(res.christoffersen_stat).unwrap_or(Json::Null))
        .with("christoffersen_p_value", Json::number(res.christoffersen_p_value).unwrap_or(Json::Null))
        .with("conditional_coverage_stat", Json::number(res.conditional_coverage_stat).unwrap_or(Json::Null))
        .with(
            "conditional_coverage_p_value",
            Json::number(res.conditional_coverage_p_value).unwrap_or(Json::Null),
        )
        .with("basel_zone", Json::string(res.basel_zone.as_str()));

    if let Ok(es) = float_array(j, "es_forecasts") {
        let alpha = 1.0 - confidence;
        if let Ok(fz_loss) = spectra_risk::fissler_ziegel_loss(&realized, &forecasts, &es, alpha) {
            out = out.with("fissler_ziegel_loss", Json::number(fz_loss).unwrap_or(Json::Null));
        }
    }

    if let Ok(jb) = spectra_risk::jarque_bera_test(&realized) {
        out = out.with(
            "jarque_bera",
            Json::object()
                .with("jb_stat", Json::number(jb.jb_stat).unwrap_or(Json::Null))
                .with("p_value", Json::number(jb.p_value).unwrap_or(Json::Null))
                .with("skewness", Json::number(jb.skewness).unwrap_or(Json::Null))
                .with("excess_kurtosis", Json::number(jb.excess_kurtosis).unwrap_or(Json::Null))
                .with("is_normal", Json::boolean(jb.is_normal)),
        );
    }

    Ok(out)
}

/// The validated arguments of a benchmark request: portfolio, simulations,
/// repetitions, warmups.
fn benchmark_args(j: &Json) -> Result<(Portfolio, u64, usize, usize), (u16, String)> {
    let sims = simulations(j, 100_000)?;
    let reps = int_field(j, "repetitions", 5, "Repetitions and warmups must be integers.")?;
    let warm = int_field(j, "warmups", 1, "Repetitions and warmups must be integers.")?;
    if !(1..=30).contains(&reps) || !(0..=5).contains(&warm) {
        return Err(unprocessable("Use 1–30 repetitions and 0–5 warmups."));
    }
    if sims.saturating_mul((reps + warm) as u64).saturating_mul(3) > BENCHMARK_PATH_BUDGET {
        return Err(unprocessable(
            "This benchmark exceeds the 10 million total-path limit. Reduce simulations or repetitions.",
        ));
    }
    let p = portfolio(j)?;
    Ok((p, sims, reps as usize, warm as usize))
}

/// Benchmark risk calculations for the portfolio described by a JSON request.
///
/// # Errors
///
/// Returns an HTTP-style error when benchmark settings are invalid, the
/// requested work exceeds the path budget, the portfolio cannot be parsed,
/// or the benchmark fails.
pub fn benchmark_route(j: &Json) -> Reply {
    let (p, sims, reps, warm) = benchmark_args(j)?;
    benchmark(&p, sims, reps, warm).map_err(|e| engine_error(&e))
}

/// The validated arguments of a stress request: scenario, portfolio, settings.
fn stress_args(j: &Json) -> Result<(String, Portfolio, RiskConfig), (u16, String)> {
    let scenario = str_field(j, "scenario", "market-crash")?;
    if !SCENARIOS.iter().any(|s| s.name == scenario) {
        return Err(unprocessable("Unknown stress scenario."));
    }
    let p = portfolio(j)?;
    let sims = simulations(j, 1_000_000)?;
    let cfg = run_options(j, RiskConfig { simulations: sims, ..RiskConfig::default() })?;
    Ok((scenario, p, cfg))
}

/// Run a named stress scenario for the portfolio described by a JSON request.
///
/// # Errors
///
/// Returns an HTTP-style error when the scenario or request fields are invalid,
/// the portfolio cannot be parsed, or the stress calculation fails.
pub fn stress(j: &Json) -> Reply {
    let (scenario, p, cfg) = stress_args(j)?;
    Ok(stress_test(&RiskEngine::new(), &p, &scenario, &cfg).map_err(|e| engine_error(&e))?.to_json_value())
}

/// Checks a job's kind and payload the way the matching synchronous route
/// would, without running the computation. Used when a job is queued, so a bad
/// request fails at once instead of on the worker.
///
/// # Errors
/// A 422 (or the route's own status) and a message, as the synchronous route
/// would return.
pub fn validate_job(kind: &str, payload: &Json) -> Result<(), (u16, String)> {
    if payload.entries().is_err() {
        return Err(unprocessable("payload must be a JSON object."));
    }
    match kind {
        "backtest" => {
            if payload.find("csv").is_some() {
                backtest_inputs(payload).map(|_| ())
            } else {
                backtest_job(payload).map(|_| ())
            }
        }
        "benchmark" => benchmark_args(payload).map(|_| ()),
        "risk" => risk_args(payload).map(|_| ()),
        "stress" => stress_args(payload).map(|_| ()),
        "sweep" => {
            if payload.find("dataset_version_id").is_none() {
                return Err(unprocessable("sweep requires dataset_version_id"));
            }
            Ok(())
        }
        "walk_forward" => {
            if payload.find("dataset_version_id").is_none() {
                return Err(unprocessable("walk_forward requires dataset_version_id"));
            }
            Ok(())
        }
        INGEST_JOB_KIND => Err(unprocessable(
            "Ingest jobs are created with POST /api/v1/datasets/ingest, which checks the upload.",
        )),
        _ => Err(unprocessable(format!("Unknown job kind {kind:?}; use {}.", JOB_KINDS.join(", ")))),
    }
}

/// Job kinds `POST /api/v1/jobs` accepts.
pub const JOB_KINDS: [&str; 6] = ["backtest", "benchmark", "risk", "stress", "sweep", "walk_forward"];

/// An upload turned into a dataset version (M1 task 5); queued only by
/// `POST /api/v1/datasets/ingest`.
pub const INGEST_JOB_KIND: &str = "ingest";

/// An automated or manual dataset refresh from a market data provider (M1b task 13).
pub const PROVIDER_REFRESH_JOB_KIND: &str = crate::providers::runner::PROVIDER_REFRESH_JOB_KIND;

/// Job kinds the background worker runs.
pub const WORKER_KINDS: [&str; 10] = [
    "backtest",
    "benchmark",
    crate::fundamentals::FUNDAMENTALS_REFRESH_JOB_KIND,
    "risk",
    "stress",
    INGEST_JOB_KIND,
    "survival",
    PROVIDER_REFRESH_JOB_KIND,
    "sweep",
    "walk_forward",
];

/// A validated `backtest` payload, or a 422 listing every problem.
///
/// # Errors
/// 422 with the field errors joined into one message.
pub fn backtest_job(payload: &Json) -> Result<spectra_backtest::BacktestJob, (u16, String)> {
    spectra_backtest::BacktestJob::from_payload(payload).map_err(|e| unprocessable(e.to_string()))
}

fn backtest_inputs(payload: &Json) -> Result<(String, usize, usize, String), (u16, String)> {
    let csv = str_field(payload, "csv", "")?;
    if csv.trim().is_empty() {
        return Err(unprocessable("csv must not be empty."));
    }
    if csv.len() > 10_000_000 {
        return Err((413, "Dataset CSV exceeds the 10 MB limit.".into()));
    }
    let fast = int_field(payload, "fast", 5, "fast must be a positive integer.")?;
    let slow = int_field(payload, "slow", 20, "slow must be a positive integer.")?;
    if !(1..1000).contains(&fast) || !(2..=1000).contains(&slow) || fast >= slow {
        return Err(unprocessable("SMA periods must satisfy 1 <= fast < slow <= 1000."));
    }
    let experiment_id = str_field(payload, "experiment_id", "")?;
    if experiment_id.trim().is_empty() || experiment_id.len() > 128 {
        return Err(unprocessable("experiment_id is required and must be at most 128 characters."));
    }
    let strategy_name = str_field(payload, "strategy", "sma_cross")?;
    if strategy_name != "sma_cross" {
        let builtin = spectra_backtest::builtin(&strategy_name)
            .map_err(|_| unprocessable(format!("Unknown built-in strategy '{strategy_name}'.")))?;
        builtin
            .resolve_params_json(payload.find("params"))
            .map_err(|e| unprocessable(format!("Invalid parameters for {strategy_name}: {e}")))?;
        return Ok((
            csv,
            usize::try_from(fast).unwrap_or(5),
            usize::try_from(slow).unwrap_or(20),
            experiment_id,
        ));
    }
    Ok((csv, usize::try_from(fast).unwrap_or(5), usize::try_from(slow).unwrap_or(20), experiment_id))
}

struct SmaCross(usize, usize);

impl spectra_engine::Strategy for SmaCross {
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

/// Runs a backtest job configured from a CSV dataset and SMA cross strategy.
///
/// # Errors
/// Returns an HTTP error status code and message if payload validation or execution fails.
pub fn run_registry_backtest(payload: &Json) -> Reply {
    let (csv, fast, slow, experiment_id) = backtest_inputs(payload)?;
    let note = str_field(payload, "note", "")?;
    if note.len() > 2_000 {
        return Err(unprocessable("note must be at most 2,000 characters."));
    }
    let dataset = spectra_data::load_csv(csv.as_bytes(), &spectra_data::CsvOptions::default())
        .map_err(|error| unprocessable(format!("Dataset CSV is invalid: {error}")))?;
    let config = spectra_engine::BacktestConfig::default();
    let strategy_name = str_field(payload, "strategy", "sma_cross")?;
    let (result, params, strategy_sha256) = if strategy_name == "sma_cross"
        && payload.find("params").is_none()
    {
        let mut strategy = SmaCross(fast, slow);
        let result = spectra_engine::run_backtest(&dataset.bars, &mut strategy, &config)
            .map_err(|error| engine_error(&error))?;
        let params = spectra_research::ParamSet::from_pairs([("fast", fast as f64), ("slow", slow as f64)]);
        let sha = spectra_core::sha256_hex(b"spectra:builtin:sma-cross:v1");
        (result, params, sha)
    } else {
        let builtin = spectra_backtest::builtin(&strategy_name)
            .map_err(|_| unprocessable(format!("Unknown built-in strategy '{strategy_name}'.")))?;
        let resolved_params = builtin
            .resolve_params_json(payload.find("params"))
            .map_err(|e| unprocessable(format!("Invalid parameters for {strategy_name}: {e}")))?;
        let mut strategy = builtin
            .build(&resolved_params)
            .map_err(|e| unprocessable(format!("Could not build strategy {strategy_name}: {e}")))?;
        let result = spectra_engine::run_backtest(&dataset.bars, strategy.as_mut(), &config)
            .map_err(|error| engine_error(&error))?;
        let sha = spectra_core::sha256_hex(format!("spectra:builtin:{strategy_name}:v1").as_bytes());
        (result, resolved_params, sha)
    };
    let returns = spectra_engine::returns_from_curve(&result.equity_curve);
    let artifacts = backtest_artifacts(&result, &returns);
    let metrics = spectra_registry::registry::metrics_to_json(&result.metrics)
        .map_err(|error| unprocessable(error.to_string()))?;
    let config_json = spectra_registry::registry::config_to_json(&config)
        .map_err(|error| unprocessable(error.to_string()))?;
    let params_json = spectra_registry::registry::params_to_json(&params)
        .map_err(|error| unprocessable(error.to_string()))?;
    let returns = returns
        .into_iter()
        .map(|value| Json::number(value).map_err(|error| unprocessable(error.to_string())))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json::object()
        .with("experiment_id", Json::string(experiment_id))
        .with("dataset_id", Json::string(dataset.info.id))
        .with("currency", Json::string("USD"))
        .with("base_currency", Json::string("USD"))
        .with("strategy", Json::string(strategy_name))
        .with("strategy_sha256", Json::string(strategy_sha256))
        .with("params", params_json)
        .with("config", config_json)
        .with("metrics", metrics)
        .with("returns", Json::Array(returns))
        .with("note", Json::string(note))
        .with(BACKTEST_ARTIFACTS_KEY, artifacts)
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

/// Execute the computation associated with a queued job.
///
/// # Errors
/// Returns the same HTTP-style error as the corresponding synchronous route.
pub fn run_job(kind: &str, payload: &Json) -> Reply {
    match kind {
        "benchmark" => benchmark_route(payload),
        "risk" => risk(payload),
        "stress" => stress(payload),
        // Registry backtests run with inline CSV and SmaCross; dataset version backtests run on the worker's dedicated path.
        "backtest" => {
            if payload.find("csv").is_some() {
                run_registry_backtest(payload)
            } else {
                Err((409, "backtest jobs run on the worker's backtest path".into()))
            }
        }
        PROVIDER_REFRESH_JOB_KIND => {
            Err((409, "provider refresh jobs run on the worker's refresh path".into()))
        }
        _ => Err(unprocessable(format!("Unknown job kind {kind:?}."))),
    }
}

/// Execute queued work and report benchmark progress after each repetition.
///
/// # Errors
/// Returns the matching engine route's validation or computation error.
pub fn run_job_with_progress(kind: &str, payload: &Json, mut on_progress: impl FnMut(f32)) -> Reply {
    if kind == "benchmark" {
        let (portfolio, simulations, repetitions, warmups) = benchmark_args(payload)?;
        return spectra_risk::benchmark_with_progress(
            &portfolio,
            simulations,
            repetitions,
            warmups,
            on_progress,
        )
        .map_err(|e| engine_error(&e));
    }
    if kind == "backtest" {
        if payload.find("csv").is_some() {
            on_progress(0.0);
            let res = run_registry_backtest(payload);
            if res.is_ok() {
                on_progress(1.0);
            }
            return res;
        }
        return Err((409, "backtest jobs run on the worker's backtest path".into()));
    }
    let result = run_job(kind, payload);
    if result.is_ok() {
        on_progress(1.0);
    }
    result
}

/// Key of the backtest output holding files the worker stores as run artifacts.
pub const BACKTEST_ARTIFACTS_KEY: &str = "artifacts";

/// Maximum duration allowed for a job before its result is discarded.
pub fn job_timeout(kind: &str) -> std::time::Duration {
    std::time::Duration::from_secs(match kind {
        "backtest" | INGEST_JOB_KIND | "survival" | "sweep" | "walk_forward" | PROVIDER_REFRESH_JOB_KIND => {
            900
        }
        // Up to 100 symbols at one EDGAR request each, spaced for SEC's rate limit.
        crate::fundamentals::FUNDAMENTALS_REFRESH_JOB_KIND => 1800,
        "benchmark" => 600,
        _ => 300,
    })
}

/// Seed recorded for a job run, when the payload explicitly provides one.
pub fn job_seed(kind: &str, payload: &Json) -> Option<i64> {
    if kind == "backtest" {
        if payload.find("csv").is_some() {
            return Some(0);
        }
        return backtest_job(payload).ok().and_then(|j| i64::try_from(j.request.config.seed).ok());
    }
    if !matches!(kind, "risk" | "stress") {
        return None;
    }
    int_field(payload, "seed", RiskConfig::default().seed as i64, "Seed must be a non-negative integer.").ok()
}

/// Run parameters with potentially large CSV content replaced by its digest.
pub fn run_params(payload: &Json) -> Json {
    let mut params = Json::object();
    if let Ok(entries) = payload.entries() {
        for (key, value) in entries {
            if key == "portfolio_csv" || key == "csv" {
                if let Json::String(csv) = value {
                    let digest_key = if key == "csv" { "dataset_sha256" } else { "portfolio_sha256" };
                    let _ = params.set(digest_key, Json::string(spectra_core::sha256_hex(csv.as_bytes())));
                }
            } else {
                let _ = params.set(key.clone(), value.clone());
            }
        }
    }
    params
}

pub fn metrics_route() -> Json {
    Json::Array(
        Metric::all()
            .map(|m| {
                Json::object()
                    .with("name", Json::string(m.name()))
                    .with("supported", Json::boolean(m.is_supported()))
            })
            .collect(),
    )
}
