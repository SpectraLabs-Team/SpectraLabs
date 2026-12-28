//! Validation report export handlers (CSV and PDF) for Optimization Lab sweeps.

use axum::extract::rejection::{PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::response::Response;
use axum::Extension;
use chrono::{DateTime, Utc};
use serde::Deserialize;
use spectra_db::optimization::{self, HoldoutEvaluation, OptimizationSweep, OptimizationTrial};
use spectra_db::reports;
use uuid::Uuid;

use crate::jobs_api::{context, db_error};
use crate::optimization_api::{ensure_can_view_holdout, user_of, NOT_FOUND};
use crate::pdf::{escape_pdf, stream_object, SimplePdf};
use crate::{error_response, AppState, Identity};

/// Query parameters for validation report export.
#[derive(Debug, Default, Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub(crate) struct ExportSweepQuery {
    #[param(inline)]
    pub format: Option<String>,
}

/// Export sweep validation report as CSV or PDF (Task 8).
#[utoipa::path(get, path = "/api/v1/optimization/sweep/{id}/export", tag = "optimization",
    params(
        ("id" = Uuid, Path, description = "Sweep id"),
        ExportSweepQuery
    ),
    responses(
        (status = 200, description = "Validation report CSV or PDF"),
        (status = 404, body = crate::openapi::ErrorDoc),
        (status = 413, description = "The report is over 5 MiB and was not stored", body = crate::openapi::ErrorDoc),
        (status = 422, description = "A format other than csv or pdf", body = crate::openapi::ErrorDoc),
    ))]
pub(crate) async fn export_sweep(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    sweep_id: Result<Path<Uuid>, PathRejection>,
    query: Result<Query<ExportSweepQuery>, QueryRejection>,
) -> Response {
    let Ok(Path(sweep_id)) = sweep_id else { return error_response(404, NOT_FOUND) };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    let Ok(Query(q)) = query else {
        return error_response(422, "Invalid query parameters.");
    };
    let export_format = q.format.unwrap_or_else(|| "csv".to_string()).to_lowercase();
    if export_format != "csv" && export_format != "pdf" {
        return error_response(422, "format must be csv or pdf.");
    }
    let sweep = match optimization::get_sweep(&pool, ws, sweep_id).await {
        Ok(Some(s)) => s,
        Ok(None) => return error_response(404, NOT_FOUND),
        Err(e) => return db_error(&e),
    };
    let trials = match optimization::trials_of_sweep(&pool, sweep_id).await {
        Ok(t) => t,
        Err(e) => return db_error(&e),
    };

    let holdout_eval = if ensure_can_view_holdout(&pool, ws, user_of(&id)).await.is_err() {
        None
    } else {
        optimization::evaluations_for_run_target(
            &pool,
            ws,
            sweep.strategy_version_id,
            Some(sweep.dataset_version_id),
        )
        .await
        .ok()
        .and_then(|list| list.into_iter().next())
    };

    if export_format == "pdf" {
        let pdf_bytes = generate_validation_pdf(&sweep, &trials, holdout_eval.as_ref(), Utc::now());
        let filename = format!("sweep-{}-validation-report.pdf", sweep.id);
        return store_and_send(&pool, ws, &id, &sweep, "pdf", "application/pdf", filename, pdf_bytes).await;
    }

    let csv = generate_validation_csv(&sweep, &trials, holdout_eval.as_ref());
    let filename = format!("sweep-{}-validation-report.csv", sweep.id);
    store_and_send(&pool, ws, &id, &sweep, "csv", "text/csv; charset=utf-8", filename, csv.into_bytes()).await
}

pub fn generate_validation_csv(
    sweep: &OptimizationSweep,
    trials: &[OptimizationTrial],
    holdout_eval: Option<&HoldoutEvaluation>,
) -> String {
    let mut csv = String::new();
    csv.push_str("# SpectraLabs M4 Optimization & Validation Report\n");
    csv.push_str(&format!("# Sweep ID: {}\n", sweep.id));
    csv.push_str(&format!("# Method: {}\n", sweep.method));
    csv.push_str(&format!("# Objective: {}\n", sweep.objective));
    csv.push_str(&format!("# Total Trials Attempted: {}\n", sweep.trial_count));
    csv.push_str(&format!(
        "# Best Trial: {}\n",
        sweep.best_trial_num.map_or("-".to_string(), |n| n.to_string())
    ));
    csv.push_str(&format!(
        "# Best Objective: {}\n",
        sweep.best_objective.map_or("-".to_string(), |v| v.to_string())
    ));
    csv.push_str(&format!(
        "# Deflated Sharpe Ratio (DSR): {}\n",
        sweep.dsr.map_or("-".to_string(), |v| format!("{v:.4}"))
    ));
    csv.push_str(&format!(
        "# Probabilistic Sharpe Ratio (PSR): {}\n",
        sweep.psr.map_or("-".to_string(), |v| format!("{v:.4}"))
    ));
    csv.push_str(
        "# PSR assumption: serially independent returns, normal distribution, and independent trials\n",
    );
    csv.push_str(
        "# Effective Trials (M_eff) / Sample Size (N_eff): computed on /api/v1/optimization/overfitting\n",
    );
    csv.push_str(&format!(
        "# Minimum Track Record Length (MinTRL): {}\n",
        sweep.min_trl.map_or("-".to_string(), |v| format!("{v:.2}"))
    ));
    csv.push_str(&format!("# CSCV PBO: {}\n", sweep.pbo.map_or("-".to_string(), |v| format!("{v:.4}"))));
    if let Some(h) = holdout_eval {
        csv.push_str(&format!("# Holdout Evaluation Num: {}\n", h.evaluation_num));
        csv.push_str(&format!("# Holdout Evaluated At: {}\n", h.evaluated_at));
        csv.push_str(&format!("# Holdout DSR: {}\n", h.dsr.map_or("-".to_string(), |v| format!("{v:.4}"))));
    } else {
        csv.push_str("# Holdout Evaluation: None\n");
    }
    csv.push_str("\ntrial_num,objective_value,returns_mean,returns_vol,params\n");
    for t in trials {
        let p_str = serde_json::to_string(&t.params).unwrap_or_default().replace('"', "\"\"");
        let escaped_params = spectra_data::escape_csv_cell(&p_str);
        csv.push_str(&format!(
            "{},{},{},{},\"{}\"\n",
            t.trial_num,
            t.objective_value,
            t.returns_mean.map_or(String::new(), |v| v.to_string()),
            t.returns_vol.map_or(String::new(), |v| v.to_string()),
            escaped_params
        ));
    }
    csv
}

/// Stores an export as the next version of the sweep's validation report (M16), then sends it.
/// Every export is kept: a second export of the same sweep is version 2, and so on.
#[allow(clippy::too_many_arguments)]
async fn store_and_send(
    pool: &spectra_db::PgPool,
    ws: Uuid,
    id: &Identity,
    sweep: &OptimizationSweep,
    format: &str,
    content_type: &str,
    filename: String,
    body: Vec<u8>,
) -> Response {
    let report = reports::NewReport {
        report_type: reports::report_type::VALIDATION,
        run_kind: reports::run_kind::SWEEP,
        run_id: sweep.id,
        format,
        content_type,
        content: &body,
        created_by: user_of(id),
    };
    match reports::create_version(pool, ws, &report).await {
        Ok(meta) => crate::reports_api::report_response(&meta, &filename, body),
        Err(e) => crate::reports_api::store_error(&e),
    }
}

pub(super) fn generate_validation_pdf(
    sweep: &OptimizationSweep,
    trials: &[OptimizationTrial],
    holdout_eval: Option<&HoldoutEvaluation>,
    generated_at: DateTime<Utc>,
) -> Vec<u8> {
    let mut pdf = SimplePdf::new();

    // 1: Catalog
    pdf.add_object(b"<< /Type /Catalog /Pages 2 0 R >>".to_vec());
    // 2: Pages
    pdf.add_object(b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_vec());
    // 3: Page (US Letter: 612 x 792 pt)
    pdf.add_object(b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>".to_vec());
    // 4: Font F1 (Helvetica)
    pdf.add_object(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_vec());
    // 5: Font F2 (Helvetica-Bold)
    pdf.add_object(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>".to_vec());

    let mut stream = String::new();

    // Top Brand Accent Bar (Blue)
    stream.push_str("0.12 0.35 0.85 rg\n");
    stream.push_str("40 756 532 5 re f\n");

    // Header Text
    stream.push_str("0.08 0.08 0.12 rg\n");
    stream.push_str("BT\n/F2 16 Tf\n40 734 Td\n(SPECTRALABS OPTIMIZATION & VALIDATION REPORT) Tj\n");
    stream.push_str("/F1 8.5 Tf\n0 -14 Td\n0.4 0.42 0.48 rg\n(M4 Robustness Audit, Deflated Sharpe Ratio (DSR) & Overfitting Validation) Tj\nET\n");

    // Divider Line
    stream.push_str("0.85 0.86 0.90 RG\n0.75 w\n40 706 m 572 706 l S\n");

    // Metadata Bar
    let sweep_id_short = sweep.id.to_string();
    let method = sweep.method.to_uppercase();
    let objective = sweep.objective.to_uppercase();
    let now = generated_at.format("%Y-%m-%d %H:%M UTC").to_string();
    stream.push_str("0.2 0.22 0.28 rg\n");
    stream.push_str("BT\n/F2 8.5 Tf\n40 690 Td\n(Sweep ID: ) Tj\n/F1 8.5 Tf\n");
    stream.push_str(&format!("({}) Tj\n", escape_pdf(&sweep_id_short)));
    stream.push_str("/F2 8.5 Tf\n200 0 Td\n(Method: ) Tj\n/F1 8.5 Tf\n");
    stream.push_str(&format!("({}) Tj\n", escape_pdf(&method)));
    stream.push_str("/F2 8.5 Tf\n100 0 Td\n(Objective: ) Tj\n/F1 8.5 Tf\n");
    stream.push_str(&format!("({}) Tj\n", escape_pdf(&objective)));
    stream.push_str("/F1 8 Tf\n120 0 Td\n0.45 0.47 0.52 rg\n");
    stream.push_str(&format!("(Generated: {}) Tj\n", escape_pdf(&now)));
    stream.push_str("ET\n");

    let best_trial_sub = format!("Trial #{}", sweep.best_trial_num.unwrap_or(0));
    // 6 Key Metric Cards (2 rows of 3)
    let cards = [
        (
            "DEFLATED SHARPE (DSR)",
            sweep.dsr.map_or("—".to_string(), |v| format!("{v:.4}")),
            "Haircut for trial selection bias",
            40,
            615,
        ),
        (
            "PBO (CSCV OVERFITTING)",
            sweep.pbo.map_or("—".to_string(), |v| format!("{v:.4}")),
            "Probability of out-of-sample loss",
            222,
            615,
        ),
        (
            "TOTAL TRIALS COUNTED",
            sweep.trial_count.to_string(),
            "Honest trial accounting (all runs)",
            404,
            615,
        ),
        (
            "MIN TRACK RECORD (MinTRL)",
            sweep.min_trl.map_or("—".to_string(), |v| format!("{v:.2} obs")),
            "Observations for significance",
            40,
            550,
        ),
        (
            "PROBABILISTIC SHARPE (PSR)",
            sweep.psr.map_or("—".to_string(), |v| format!("{v:.4}")),
            "Confidence vs zero benchmark",
            222,
            550,
        ),
        (
            "BEST IN-SAMPLE OBJECTIVE",
            sweep.best_objective.map_or("—".to_string(), |v| format!("{v:.4}")),
            best_trial_sub.as_str(),
            404,
            550,
        ),
    ];

    for (label, val, sub, x, y) in cards {
        stream.push_str(&format!("0.96 0.97 0.99 rg\n{x} {y} 168 54 re f\n"));
        stream.push_str(&format!("0.86 0.88 0.92 RG\n0.5 w\n{x} {y} 168 54 re S\n"));
        stream.push_str("BT\n");
        stream.push_str(&format!(
            "/F2 7 Tf\n0.4 0.44 0.50 rg\n{} {} Td\n({}) Tj\n",
            x + 10,
            y + 40,
            escape_pdf(label)
        ));
        stream.push_str(&format!("/F2 13 Tf\n0.10 0.12 0.18 rg\n0 -16 Td\n({}) Tj\n", escape_pdf(&val)));
        stream.push_str(&format!("/F1 6.5 Tf\n0.48 0.52 0.58 rg\n0 -11 Td\n({}) Tj\n", escape_pdf(sub)));
        stream.push_str("ET\n");
    }

    // Holdout Vault Result Banner (y = 485, h = 50)
    stream.push_str("0.95 0.97 1.00 rg\n40 485 532 50 re f\n");
    stream.push_str("0.70 0.80 0.95 RG\n0.75 w\n40 485 532 50 re S\n");

    stream.push_str("BT\n");
    stream.push_str(
        "/F2 9.5 Tf\n0.12 0.32 0.70 rg\n52 520 Td\n(HOLDOUT VAULT INTEGRITY & OUT-OF-SAMPLE RESULT) Tj\n",
    );
    stream.push_str("/F1 8 Tf\n0.25 0.30 0.40 rg\n0 -14 Td\n");
    if let Some(h) = holdout_eval {
        let holdout_text = format!(
            "EVALUATED: Evaluation #{} on {} | Holdout DSR: {}",
            h.evaluation_num,
            h.evaluated_at.format("%Y-%m-%d %H:%M UTC"),
            h.dsr.map_or("—".to_string(), |v| format!("{v:.4}"))
        );
        stream.push_str(&format!("({}) Tj\n", escape_pdf(&holdout_text)));
    } else {
        stream.push_str("(SEALED & PROTECTED: Holdout partition remains locked. Direct bar reads are blocked until evaluation.) Tj\n");
    }
    stream.push_str("/F1 7 Tf\n0.45 0.50 0.60 rg\n0 -10 Td\n(All accesses to the holdout dataset are cryptographically audited and sealed against selection leakage.) Tj\n");
    stream.push_str("ET\n");

    // Trials Table Title
    stream.push_str("BT\n/F2 10 Tf\n0.12 0.14 0.18 rg\n40 455 Td\n(TOP PARAMETER COMBINATIONS & SENSITIVITY RUNS) Tj\nET\n");

    // Table Header Bar (y = 432, h = 16)
    stream.push_str("0.92 0.94 0.97 rg\n40 432 532 16 re f\n");
    stream.push_str("BT\n/F2 7.5 Tf\n0.30 0.35 0.42 rg\n");
    stream.push_str("48 436 Td\n(RANK) Tj\n");
    stream.push_str("45 0 Td\n(TRIAL #) Tj\n");
    stream.push_str("55 0 Td\n(OBJECTIVE) Tj\n");
    stream.push_str("70 0 Td\n(RETURN MEAN) Tj\n");
    stream.push_str("85 0 Td\n(RETURN VOL) Tj\n");
    stream.push_str("80 0 Td\n(PARAMETERS) Tj\n");
    stream.push_str("ET\n");

    let mut sorted_trials = trials.to_vec();
    sorted_trials.sort_by(|a, b| {
        b.objective_value.partial_cmp(&a.objective_value).unwrap_or(std::cmp::Ordering::Equal)
    });
    let top_trials = &sorted_trials[..sorted_trials.len().min(12)];

    let mut row_y = 414;
    for (i, t) in top_trials.iter().enumerate() {
        if i % 2 == 1 {
            stream.push_str(&format!("0.98 0.98 0.99 rg\n40 {row_y} 532 15 re f\n"));
        }
        stream.push_str(&format!("0.90 0.91 0.94 RG\n0.25 w\n40 {row_y} m 572 {row_y} l S\n"));

        let rank = format!("#{}", i + 1);
        let trial_num = format!("Trial {}", t.trial_num);
        let obj = format!("{:.4}", t.objective_value);
        let ret_mean = t.returns_mean.map_or("—".to_string(), |v| format!("{v:.4}"));
        let ret_vol = t.returns_vol.map_or("—".to_string(), |v| format!("{v:.4}"));
        let params_str = serde_json::to_string(&t.params).unwrap_or_default();
        let params_truncated =
            if params_str.len() > 38 { format!("{}...", prefix_within(&params_str, 35)) } else { params_str };

        stream.push_str("BT\n");
        stream.push_str(&format!(
            "/F2 7 Tf\n0.2 0.22 0.28 rg\n48 {} Td\n({}) Tj\n",
            row_y + 4,
            escape_pdf(&rank)
        ));
        stream.push_str(&format!("/F1 7 Tf\n45 0 Td\n({}) Tj\n", escape_pdf(&trial_num)));
        stream.push_str(&format!("/F2 7 Tf\n0.12 0.35 0.85 rg\n55 0 Td\n({}) Tj\n", escape_pdf(&obj)));
        stream.push_str(&format!("/F1 7 Tf\n0.25 0.28 0.32 rg\n70 0 Td\n({}) Tj\n", escape_pdf(&ret_mean)));
        stream.push_str(&format!("85 0 Td\n({}) Tj\n", escape_pdf(&ret_vol)));
        stream.push_str(&format!("80 0 Td\n({}) Tj\n", escape_pdf(&params_truncated)));
        stream.push_str("ET\n");

        row_y -= 16;
    }

    // Footer Section (y = 55)
    stream.push_str("0.85 0.86 0.90 RG\n0.75 w\n40 55 m 572 55 l S\n");
    stream.push_str("BT\n/F1 6.5 Tf\n0.45 0.48 0.54 rg\n40 42 Td\n");
    stream.push_str("(SpectraLabs Engine M4 · Cryptographic Trial Tracking · DSR/PSR computed with independent-returns model) Tj\n");
    stream.push_str("0 -9 Td\n");
    stream.push_str(
        "(Holdout evaluation history is permanently anchored. Page 1 of 1 · Generated automatically) Tj\n",
    );
    stream.push_str("ET\n");

    // 6: Stream Contents
    pdf.add_object(stream_object(&stream));

    pdf.finish()
}

/// The longest prefix of `s` that is at most `max` bytes and ends on a character boundary.
pub(super) fn prefix_within(s: &str, max: usize) -> &str {
    let mut end = max.min(s.len());
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    &s[..end]
}
