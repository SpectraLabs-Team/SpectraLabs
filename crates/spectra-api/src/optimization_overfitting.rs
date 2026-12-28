//! Overfitting diagnostics handler (PSR, DSR, MinTRL, CSCV PBO, autocorr-adjusted DSR).

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::response::Response;
use spectra_research::pbo::cscv_pbo;
use spectra_research::stats::{
    deflated_sharpe, deflated_sharpe_autocorr, effective_sample_size, effective_trials_from_corr,
    expected_max_sharpe, min_track_record_length, moments, probabilistic_sharpe, sharpe_per_period,
};

use crate::error_response;
use crate::jobs_api::to_json;
use crate::optimization_dtos::{ComputeOverfittingRequest, OverfittingResponse};

/// Computes PSR, DSR, MinTRL, and CSCV PBO on a trial returns matrix.
#[utoipa::path(post, path = "/api/v1/optimization/overfitting", tag = "optimization",
    request_body = ComputeOverfittingRequest,
    responses((status = 200, body = OverfittingResponse)))]
pub(crate) async fn compute_overfitting(body: Result<Bytes, BytesRejection>) -> Response {
    let Ok(bytes) = body else { return error_response(400, "Could not read the request body.") };
    let req: ComputeOverfittingRequest = match serde_json::from_slice(&bytes) {
        Ok(r) => r,
        Err(e) => return error_response(422, format!("Invalid overfitting request: {e}")),
    };

    if req.returns_matrix.is_empty() {
        return error_response(422, "returns_matrix must contain at least one trial returns vector.");
    }

    let n_trials = req.returns_matrix.len();
    let n_obs = req.returns_matrix[0].len();
    if n_obs < 2 {
        return error_response(422, "Each trial returns vector must have at least 2 observations.");
    }

    let sharpes: Vec<f64> =
        match req.returns_matrix.iter().map(|r| sharpe_per_period(r)).collect::<Result<Vec<f64>, _>>() {
            Ok(s) => s,
            Err(e) => return error_response(400, format!("Invalid returns for Sharpe calculation: {e}")),
        };
    let mut best_idx = 0;
    for i in 1..sharpes.len() {
        if sharpes[i] > sharpes[best_idx] {
            best_idx = i;
        }
    }
    let best_sr = sharpes[best_idx];
    let best_returns = &req.returns_matrix[best_idx];
    let m = match moments(best_returns) {
        Ok(m) => m,
        Err(e) => return error_response(400, format!("Invalid returns for moments calculation: {e}")),
    };

    let sr_var = if sharpes.len() >= 2 {
        match moments(&sharpes) {
            Ok(sr_m) => sr_m.stdev * sr_m.stdev,
            Err(e) => return error_response(400, format!("Invalid Sharpe distribution: {e}")),
        }
    } else {
        0.0
    };

    let benchmark = req.benchmark_sharpe.unwrap_or(0.0);
    let psr = match probabilistic_sharpe(best_sr, benchmark, m.n, m.skew, m.raw_kurtosis) {
        Ok(p) => p,
        Err(e) => return error_response(400, format!("Invalid parameters for PSR: {e}")),
    };
    let dsr = match deflated_sharpe(best_returns, n_trials, sr_var) {
        Ok(d) => d,
        Err(e) => return error_response(400, format!("Invalid parameters for DSR: {e}")),
    };
    let max_lag = ((n_obs as f64).powf(1.0 / 3.0) as usize).max(1);
    let n_eff = effective_sample_size(best_returns, max_lag).ok().filter(|v| v.is_finite());
    let dsr_autocorr =
        deflated_sharpe_autocorr(best_returns, n_trials, sr_var, max_lag).ok().filter(|v| v.is_finite());
    let min_trl = match min_track_record_length(best_sr, benchmark, m.skew, m.raw_kurtosis, req.confidence) {
        Ok(l) => l,
        Err(e) => return error_response(400, format!("Invalid parameters for MinTRL: {e}")),
    };
    let exp_max_sr = match expected_max_sharpe(sr_var, n_trials) {
        Ok(ems) => ems,
        Err(e) => return error_response(400, format!("Invalid parameters for expected max Sharpe: {e}")),
    };

    let pbo_opt = if n_trials >= 2 && n_obs >= 8 {
        cscv_pbo(&req.returns_matrix, 16).ok().map(|p| p.pbo)
    } else {
        None
    };

    let m_eff = if n_trials >= 2 && req.returns_matrix.iter().all(|r| r.len() == n_obs) {
        let mut means = Vec::with_capacity(n_trials);
        let mut stds = Vec::with_capacity(n_trials);
        for row in &req.returns_matrix {
            let mean = row.iter().sum::<f64>() / n_obs as f64;
            let var = row.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / n_obs as f64;
            means.push(mean);
            stds.push(var.sqrt());
        }
        let mut corr = vec![vec![0.0_f64; n_trials]; n_trials];
        for i in 0..n_trials {
            corr[i][i] = 1.0;
            for j in (i + 1)..n_trials {
                let c = if stds[i] > 0.0 && stds[j] > 0.0 {
                    let cov = req.returns_matrix[i]
                        .iter()
                        .zip(&req.returns_matrix[j])
                        .map(|(a, b)| (a - means[i]) * (b - means[j]))
                        .sum::<f64>()
                        / n_obs as f64;
                    (cov / (stds[i] * stds[j])).clamp(-1.0, 1.0)
                } else {
                    0.0
                };
                corr[i][j] = c;
                corr[j][i] = c;
            }
        }
        effective_trials_from_corr(&corr).ok().filter(|v| v.is_finite())
    } else {
        None
    };

    let effective_n =
        req.m_eff_override.filter(|&v| v >= 1).or_else(|| m_eff.map(|v| (v.round() as usize).max(1)));
    let dsr_m_eff =
        effective_n.and_then(|n| deflated_sharpe(best_returns, n, sr_var).ok()).filter(|v| v.is_finite());

    to_json(
        200,
        &OverfittingResponse {
            psr: if psr.is_nan() { 0.0 } else { psr },
            dsr: if dsr.is_nan() { 0.0 } else { dsr },
            min_trl: if min_trl.is_infinite() || min_trl.is_nan() { 0.0 } else { min_trl },
            pbo: pbo_opt.unwrap_or(0.0),
            psr_defined: psr.is_finite(),
            dsr_defined: dsr.is_finite(),
            min_trl_defined: min_trl.is_finite(),
            pbo_defined: pbo_opt.is_some(),
            expected_max_sharpe: exp_max_sr,
            sharpe_variance: sr_var,
            best_sharpe: best_sr,
            num_trials: n_trials,
            num_observations: n_obs,
            dsr_autocorr,
            n_eff,
            m_eff,
            dsr_m_eff,
        },
    )
}
