//! Public Overfitting Scorecard API (M50).
//!
//! Unauthenticated viral growth endpoint (`POST /api/v1/public/scorecard/analyze`)
//! accepting CSV trade logs or return arrays and returning an Overfitting Grade Card
//! (Grade A+ through F) powered by `spectra-research` DSR/PBO/MinTRL math.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use serde::Deserialize;
use serde_json::json;
use spectra_research::scorecard::{evaluate_overfitting_scorecard, parse_trade_log_csv};

use crate::{error_response, json_response};

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PublicScorecardRequest {
    #[serde(default)]
    pub strategy_name: Option<String>,
    #[serde(default)]
    pub csv_text: Option<String>,
    #[serde(default)]
    pub returns: Option<Vec<f64>>,
    /// Account capital that produced a currency P&L trade log. Required only when the
    /// CSV carries absolute profit-and-loss (not percentage/return) columns, so those
    /// figures can be scaled into returns instead of assuming a fixed account size.
    #[serde(default)]
    pub account_capital: Option<f64>,
    #[serde(default = "default_trials")]
    pub n_trials: usize,
}

const fn default_trials() -> usize {
    10
}

/// Public unauthenticated endpoint evaluating overfitting risk for a submitted trade log.
pub(crate) async fn analyze_public_scorecard(body: Result<Bytes, BytesRejection>) -> Response {
    let Ok(bytes) = body else {
        return error_response(400, "Could not read request body.");
    };
    if bytes.is_empty() {
        return error_response(400, "Request body is empty.");
    }
    let req: PublicScorecardRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Malformed JSON: {e}")),
    };

    let returns = if let Some(csv) = req.csv_text.as_deref() {
        match parse_trade_log_csv(csv, req.account_capital) {
            Ok(r) => r,
            Err(e) => return error_response(422, e.to_string()),
        }
    } else if let Some(rets) = req.returns {
        rets
    } else {
        return error_response(422, "Provide either csv_text or returns.");
    };

    let name = req.strategy_name.as_deref().unwrap_or("Uploaded Strategy");
    match evaluate_overfitting_scorecard(name, &returns, req.n_trials) {
        Ok(card) => json_response(
            200,
            json!({
                "strategy_name": card.strategy_name,
                "grade": card.grade,
                "verdict": card.verdict,
                "trade_count": card.trade_count,
                "trials_tested": card.trials_tested,
                "sharpe_per_period": card.sharpe_per_period,
                "annualized_sharpe": card.annualized_sharpe,
                "dsr_probability": card.dsr_probability,
                "pbo_estimate": card.pbo_estimate,
                "min_track_record_length": card.min_track_record_length,
                "win_rate_pct": card.win_rate_pct,
                "profit_factor": card.profit_factor,
                "max_drawdown_pct": card.max_drawdown_pct,
                "skewness": card.skewness,
                "kurtosis": card.kurtosis,
                "summary": card.summary,
                "disclaimer": "Educational statistical audit powered by SpectraLabs M26/M4 math. Not investment advice.",
            })
            .to_string(),
        ),
        Err(e) => error_response(422, e.to_string()),
    }
}
