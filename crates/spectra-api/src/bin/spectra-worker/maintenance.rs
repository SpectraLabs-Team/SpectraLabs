//! Periodic maintenance, metrics endpoint, and `.env` loading helpers for `spectra-worker`.

use spectra_api::observability;
use spectra_db::artifacts::ArtifactBackend;
use spectra_db::PgPool;
use tracing::{error, info, warn};

/// How many expired uploads one sweep removes.
pub(super) const EXPIRE_UPLOADS_BATCH: i32 = 500;

/// Deletes daily activity rows past the retention window and records the result: a log line,
/// Prometheus counters and a last-success timestamp. Failures are logged at error level, which
/// Sentry captures when `SENTRY_DSN` is set.
pub(super) async fn purge_activity_now(pool: &PgPool) {
    use spectra_db::activity::{purge_activity, PurgeOutcome, ACTIVITY_RETENTION_DAYS};
    match purge_activity(pool, ACTIVITY_RETENTION_DAYS, false).await {
        Ok(PurgeOutcome::Done { rows, .. }) => {
            metrics::counter!("activity_purge_runs_total", "status" => "ok").increment(1);
            metrics::counter!("activity_purge_rows_total").increment(rows);
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0.0, |d| d.as_secs_f64());
            metrics::gauge!("activity_purge_last_success_timestamp_seconds").set(now);
            info!(
                rows,
                retention_days = ACTIVITY_RETENTION_DAYS,
                "activity purge removed {rows} daily activity row(s)"
            );
        }
        Ok(PurgeOutcome::Busy) => {
            metrics::counter!("activity_purge_runs_total", "status" => "busy").increment(1);
            info!("activity purge skipped: another purge is running");
        }
        Err(e) => {
            metrics::counter!("activity_purge_runs_total", "status" => "error").increment(1);
            error!("activity purge failed: {e}");
        }
    }
}

/// Prometheus text for the worker's own metrics.
#[allow(clippy::unused_async)] // axum handlers are async fns
pub(super) async fn metrics_text() -> axum::response::Response {
    use axum::response::IntoResponse;
    match observability::render_metrics() {
        Some(text) => {
            ([(axum::http::header::CONTENT_TYPE, "text/plain; version=0.0.4; charset=utf-8")], text)
                .into_response()
        }
        None => (axum::http::StatusCode::SERVICE_UNAVAILABLE, "metrics not initialised").into_response(),
    }
}

pub(super) fn load_dotenv() {
    let candidates = [".env", "../.env", "../../.env"];
    for path in candidates {
        if let Ok(content) = std::fs::read_to_string(path) {
            for line in content.lines() {
                let line = line.trim();
                if line.is_empty() || line.starts_with('#') {
                    continue;
                }
                if let Some((k, v)) = line.split_once('=') {
                    let k = k.trim();
                    let v = v.trim().trim_matches('"').trim_matches('\'');
                    if std::env::var(k).is_err() {
                        std::env::set_var(k, v);
                    }
                }
            }
            break;
        }
    }
    if std::env::var("DATABASE_URL").is_err() {
        std::env::set_var("DATABASE_URL", "postgres://spectra:change-me-local-only@127.0.0.1:5432/spectra");
    }
}

/// Removes uploads that were never ingested within their 24 hours, and the
/// stored files nothing else uses any more.
pub(super) async fn expire_uploads(pool: &PgPool, store: &ArtifactBackend) {
    match spectra_db::uploads::expire(pool, EXPIRE_UPLOADS_BATCH).await {
        Ok(orphans) => {
            for sha256 in &orphans {
                if let Err(e) = store.delete(sha256).await {
                    warn!(%sha256, "could not delete an expired upload's file: {e}");
                }
            }
            if !orphans.is_empty() {
                info!("removed {} expired upload file(s)", orphans.len());
            }
        }
        Err(e) => error!("upload expiry sweep failed: {e}"),
    }
}
