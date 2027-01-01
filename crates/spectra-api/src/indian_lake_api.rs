//! Indian Historical Parquet Data Lake API (M49).
//!
//! Provides local 10-year NSE/BSE Parquet cache catalog, sync, and zero-network
//! high-throughput replay endpoints, bypassing Zerodha Kite's 3 req/s rate limit.

use std::path::PathBuf;

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::State;
use axum::response::Response;
use serde::Deserialize;
use serde_json::json;
use spectra_parquet::{indian_lake_catalog, IndianDataLake};

use crate::{error_response, json_response, AppState};

fn lake_for_state(st: &AppState) -> IndianDataLake {
    let default_dir = PathBuf::from("data");
    let data_dir = st.cfg.data_dir.as_deref().unwrap_or(&default_dir);
    IndianDataLake::new(data_dir)
}

#[allow(clippy::result_large_err)]
fn parse_body<T: serde::de::DeserializeOwned>(body: Result<Bytes, BytesRejection>) -> Result<T, Response> {
    let Ok(bytes) = body else {
        return Err(error_response(400, "Could not read request body."));
    };
    if bytes.is_empty() {
        return Err(error_response(400, "Request body is empty."));
    }
    serde_json::from_slice(&bytes).map_err(|e| error_response(400, format!("Malformed JSON: {e}")))
}

/// Lists the 10-year NSE/BSE Parquet Data Lake catalog and local cache status.
pub(crate) async fn list_indian_lake_catalog(State(st): State<AppState>) -> Response {
    let lake = lake_for_state(&st);
    let entries: Vec<_> = indian_lake_catalog()
        .iter()
        .map(|spec| {
            let (cached, rows, file_bytes) = lake.cache_status(spec.symbol);
            json!({
                "symbol": spec.symbol,
                "name": spec.name,
                "exchange": spec.exchange,
                "timeframe": spec.timeframe,
                "coverage": spec.coverage,
                "constituents": spec.constituents,
                "cached": cached,
                "cached_rows": rows,
                "file_bytes": file_bytes,
                "kite_rate_limit_bypass": true,
                // F25: this cache holds generated synthetic bars, not real NSE/BSE history.
                "data_kind": "synthetic",
            })
        })
        .collect();

    json_response(
        200,
        json!({
            "lake_dir": lake.lake_dir().to_string_lossy(),
            "datasets": entries,
            "count": entries.len(),
            "target_throughput_bars_per_sec": 10_000_000,
            "zero_network_backtesting": true,
            "disclaimer": "These datasets are generated synthetic bars for offline backtesting, not real NSE/BSE market data.",
        })
        .to_string(),
    )
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SyncIndianLakeRequest {
    pub symbol: String,
    #[serde(default = "default_sync_bars")]
    pub bars: usize,
}

const fn default_sync_bars() -> usize {
    5_000
}

/// Materializes/refreshes a local clean `.parquet` cache file on disk for an NSE/BSE universe.
pub(crate) async fn sync_indian_lake_dataset(
    State(st): State<AppState>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let req: SyncIndianLakeRequest = match parse_body(body) {
        Ok(r) => r,
        Err(r) => return r,
    };

    let lake = lake_for_state(&st);
    match lake.sync_symbol(&req.symbol, req.bars) {
        Ok(t) => json_response(
            201,
            json!({
                "symbol": t.symbol,
                "dataset_id": t.dataset_id,
                "bars_loaded": t.bars_loaded,
                "elapsed_ms": t.elapsed_ms,
                "throughput_bars_per_sec": t.throughput_bars_per_sec,
                "zero_network_calls": t.zero_network_calls,
                "file_bytes": t.file_bytes,
                "data_kind": "synthetic",
                "disclaimer": "Generated synthetic bars for offline backtesting, not real NSE/BSE market data.",
            })
            .to_string(),
        ),
        Err(e) => error_response(422, e.to_string()),
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReplayIndianLakeRequest {
    pub symbol: String,
}

/// Replays a local `.parquet` cache file directly from disk with zero external network calls.
pub(crate) async fn replay_indian_lake_dataset(
    State(st): State<AppState>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let req: ReplayIndianLakeRequest = match parse_body(body) {
        Ok(r) => r,
        Err(r) => return r,
    };

    let lake = lake_for_state(&st);
    match lake.replay_symbol(&req.symbol) {
        Ok(t) => json_response(
            200,
            json!({
                "symbol": t.symbol,
                "dataset_id": t.dataset_id,
                "bars_loaded": t.bars_loaded,
                "elapsed_ms": t.elapsed_ms,
                "throughput_bars_per_sec": t.throughput_bars_per_sec,
                "zero_network_calls": t.zero_network_calls,
                "file_bytes": t.file_bytes,
            })
            .to_string(),
        ),
        Err(e) => error_response(404, e.to_string()),
    }
}
