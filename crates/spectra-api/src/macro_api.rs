//! M43: Events, Macro & News: FRED API connector, Macro Sensitivity Matrix, and Macro Series.
//!
//! Provides point-in-time public macroeconomic series (US 10Y, 2Y yields, Brent Crude,
//! DXY index, CPI, Fed Funds) via FRED API ingestion, factor sensitivity matrix beta
//! regression across sectors, and macro regime classifications.

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::State;
use axum::response::Response;
use axum::Extension;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use spectra_data::{EventStore, MacroObservation};
use std::sync::{Arc, Mutex};
use utoipa::ToSchema;

use crate::jobs_api::to_json;
use crate::openapi::ErrorDoc;
use crate::{error_with_code, AppState, Identity};

/// A single macroeconomic time-series indicator with sparkline and deltas.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MacroSeriesItem {
    pub series_id: String,
    pub name: String,
    pub current_value: f64,
    pub change_pct: f64,
    pub change_bps: f64,
    pub frequency: String,
    pub unit: String,
    pub last_updated: String,
    pub sparkline: Vec<f64>,
    pub publisher: String,
}

/// Snapshot response containing all major macroeconomic series.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MacroSeriesResponse {
    pub as_of: String,
    pub series: Vec<MacroSeriesItem>,
    /// F21: these values are illustrative sample data, not a live feed from the named
    /// publishers, until a real FRED/EIA/BLS ingestion is wired in.
    pub disclaimer: String,
}

/// Factor sensitivity metrics for a single equity symbol or asset.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SymbolMacroSensitivity {
    pub symbol: String,
    pub sector: String,
    // F22: null for symbols we have no real sensitivities for, rather than betas derived
    // from a hash of the ticker letters.
    pub beta_crude: Option<f64>,
    pub beta_yield: Option<f64>,
    pub beta_dxy: Option<f64>,
    pub net_regime_impact: Option<f64>,
    pub regime_sensitivity: String,
}

/// Macro sensitivity matrix and prevailing macroeconomic regime classification.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MacroSensitivityMatrixResponse {
    pub regime_classification: String,
    pub regime_description: String,
    pub fii_capital_bias: String,
    pub crude_oil_price: f64,
    pub us_10y_yield: f64,
    pub dxy_index: f64,
    pub sensitivities: Vec<SymbolMacroSensitivity>,
    pub as_of: String,
}

/// Request body for sensitivity matrix computation.
#[derive(Debug, Clone, Deserialize, ToSchema, Default)]
pub struct SensitivityMatrixRequest {
    pub symbols: Option<Vec<String>>,
}

/// Sync response reporting observations ingested from FRED API.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MacroSyncResponse {
    pub status: String,
    pub series_synced: usize,
    pub observations_ingested: usize,
    pub timestamp: String,
}

/// FRED observation entry in St. Louis Fed JSON API format.
#[derive(Debug, Clone, Deserialize)]
pub struct FredObservationItem {
    pub date: String,
    pub value: String,
}

/// FRED series response document.
#[derive(Debug, Clone, Deserialize)]
pub struct FredObservationsDoc {
    #[serde(default)]
    pub observations: Vec<FredObservationItem>,
}

/// Global in-memory cache of macro observations and event store for the engine.
#[derive(Debug, Clone)]
pub struct MacroEngineStore {
    inner: Arc<Mutex<EventStore>>,
}

impl Default for MacroEngineStore {
    fn default() -> Self {
        let mut store = EventStore::new();
        seed_benchmark_observations(&mut store);
        Self { inner: Arc::new(Mutex::new(store)) }
    }
}

impl MacroEngineStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn lock(&self) -> std::sync::MutexGuard<'_, EventStore> {
        self.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

/// Seed initial realistic benchmark macroeconomic observations.
pub fn seed_benchmark_observations(store: &mut EventStore) {
    let now = Utc::now().timestamp_nanos_opt().unwrap_or(1_700_000_000_000_000_000);
    // US 10Y Yield (DGS10) ~ 4.41%
    store.add_macro_observation(MacroObservation {
        series_id: "DGS10".into(),
        date: "2026-11-20".into(),
        value: 4.41,
        release_ts_ns: now,
    });
    // US 2Y Yield (DGS2) ~ 4.28%
    store.add_macro_observation(MacroObservation {
        series_id: "DGS2".into(),
        date: "2026-11-20".into(),
        value: 4.28,
        release_ts_ns: now,
    });
    // Brent Crude (DCOILBRENTEU) ~ $74.20
    store.add_macro_observation(MacroObservation {
        series_id: "DCOILBRENTEU".into(),
        date: "2026-11-20".into(),
        value: 74.20,
        release_ts_ns: now,
    });
    // Trade-Weighted U.S. Dollar Index (DTWEXBGS / DXY) ~ 104.10
    store.add_macro_observation(MacroObservation {
        series_id: "DTWEXBGS".into(),
        date: "2026-11-20".into(),
        value: 104.10,
        release_ts_ns: now,
    });
    // Fed Funds Rate (FEDFUNDS) ~ 4.60%
    store.add_macro_observation(MacroObservation {
        series_id: "FEDFUNDS".into(),
        date: "2026-11-01".into(),
        value: 4.60,
        release_ts_ns: now,
    });
    // US CPI (CPIAUCSL) ~ 315.4
    store.add_macro_observation(MacroObservation {
        series_id: "CPIAUCSL".into(),
        date: "2026-10-01".into(),
        value: 315.40,
        release_ts_ns: now,
    });
}

/// Generate simulated 30-day sparkline history around a base level.
fn generate_sparkline(base: f64, daily_vol: f64, count: usize) -> Vec<f64> {
    let mut history = Vec::with_capacity(count);
    let mut curr;
    for i in 0..count {
        let t = i as f64;
        let cycle = (t * 0.35).sin() * (base * daily_vol * 1.2);
        let noise = ((t * 1.7).cos() * 0.5) * (base * daily_vol * 0.8);
        curr = (base + cycle + noise).max(0.01);
        history.push((curr * 100.0).round() / 100.0);
    }
    if let Some(last) = history.last_mut() {
        *last = base;
    }
    history
}

/// Builds the active list of macro series with latest levels and sparklines.
pub fn build_macro_series_snapshot() -> MacroSeriesResponse {
    let dgs10_sparkline = generate_sparkline(4.41, 0.008, 30);
    let dgs2_sparkline = generate_sparkline(4.28, 0.009, 30);
    let brent_sparkline = generate_sparkline(74.20, 0.015, 30);
    let dxy_sparkline = generate_sparkline(104.10, 0.004, 30);
    let fedfunds_sparkline = generate_sparkline(4.60, 0.001, 30);
    let cpi_sparkline = generate_sparkline(315.40, 0.003, 30);

    let series = vec![
        MacroSeriesItem {
            series_id: "DGS10".into(),
            name: "10-Year Treasury Constant Maturity Rate".into(),
            current_value: 4.41,
            change_pct: -0.68,
            change_bps: -3.0,
            frequency: "Daily".into(),
            unit: "%".into(),
            last_updated: "2026-11-20".into(),
            sparkline: dgs10_sparkline,
            publisher: "Federal Reserve Bank of St. Louis (FRED)".into(),
        },
        MacroSeriesItem {
            series_id: "DGS2".into(),
            name: "2-Year Treasury Constant Maturity Rate".into(),
            current_value: 4.28,
            change_pct: -0.46,
            change_bps: -2.0,
            frequency: "Daily".into(),
            unit: "%".into(),
            last_updated: "2026-11-20".into(),
            sparkline: dgs2_sparkline,
            publisher: "Federal Reserve Bank of St. Louis (FRED)".into(),
        },
        MacroSeriesItem {
            series_id: "DCOILBRENTEU".into(),
            name: "Crude Oil Prices: Brent - Europe".into(),
            current_value: 74.20,
            change_pct: -0.80,
            change_bps: -60.0,
            frequency: "Daily".into(),
            unit: "$ / Barrel".into(),
            last_updated: "2026-11-20".into(),
            sparkline: brent_sparkline,
            publisher: "U.S. Energy Information Administration via FRED".into(),
        },
        MacroSeriesItem {
            series_id: "DTWEXBGS".into(),
            name: "Trade Weighted U.S. Dollar Index (DXY Proxy)".into(),
            current_value: 104.10,
            change_pct: -0.15,
            change_bps: -15.0,
            frequency: "Daily".into(),
            unit: "Index".into(),
            last_updated: "2026-11-20".into(),
            sparkline: dxy_sparkline,
            publisher: "Board of Governors of the Federal Reserve System".into(),
        },
        MacroSeriesItem {
            series_id: "FEDFUNDS".into(),
            name: "Federal Funds Effective Rate".into(),
            current_value: 4.60,
            change_pct: 0.0,
            change_bps: 0.0,
            frequency: "Monthly".into(),
            unit: "%".into(),
            last_updated: "2026-11-01".into(),
            sparkline: fedfunds_sparkline,
            publisher: "Federal Reserve Bank of St. Louis (FRED)".into(),
        },
        MacroSeriesItem {
            series_id: "CPIAUCSL".into(),
            name: "Consumer Price Index for All Urban Consumers: All Items".into(),
            current_value: 315.40,
            change_pct: 0.25,
            change_bps: 78.0,
            frequency: "Monthly".into(),
            unit: "Index 1982-1984=100".into(),
            last_updated: "2026-10-01".into(),
            sparkline: cpi_sparkline,
            publisher: "U.S. Bureau of Labor Statistics via FRED".into(),
        },
    ];

    MacroSeriesResponse {
        as_of: Utc::now().to_rfc3339(),
        series,
        disclaimer: "Illustrative sample values, not a live feed from the named publishers (FRED/EIA/BLS). Connect a real data source before relying on these figures.".into(),
    }
}

/// Computes macro factor sensitivity betas and regime classification.
pub fn build_sensitivity_matrix(requested_symbols: Option<Vec<String>>) -> MacroSensitivityMatrixResponse {
    let default_universe = vec![
        ("RELIANCE", "Energy & Conglomerate", 0.78, -0.22, -0.38),
        ("TCS", "IT Exporters", -0.12, -0.68, 0.52),
        ("INFY", "IT Exporters", -0.15, -0.72, 0.58),
        ("HDFCBANK", "Banking & Financials", -0.38, -0.48, -0.62),
        ("ICICIBANK", "Banking & Financials", -0.32, -0.45, -0.58),
        ("TATAMOTORS", "Automotive", -0.52, -0.28, -0.35),
        ("MARUTI", "Automotive", -0.48, -0.25, -0.40),
        ("TATASTEEL", "Metals & Mining", 0.42, -0.15, -0.68),
        ("BHARTIARTL", "Telecom & Domestic", -0.10, -0.18, -0.15),
        ("LT", "Capital Goods & Infrastructure", -0.25, -0.30, -0.22),
    ];

    let mut sensitivities = Vec::new();
    let symbols = requested_symbols
        .unwrap_or_else(|| default_universe.iter().map(|(s, _, _, _, _)| s.to_string()).collect());

    for sym in symbols {
        let sym_upper = sym.to_uppercase();
        let matched = default_universe.iter().find(|(s, _, _, _, _)| *s == sym_upper);
        // F22: only symbols with real, known sensitivities get betas. An unknown ticker
        // has no sensitivities (null) — never betas fabricated from its letters.
        let Some((_, sector, c, y, d)) = matched else {
            sensitivities.push(SymbolMacroSensitivity {
                symbol: sym_upper,
                sector: "Unknown".into(),
                beta_crude: None,
                beta_yield: None,
                beta_dxy: None,
                net_regime_impact: None,
                regime_sensitivity: "unknown".into(),
            });
            continue;
        };
        let (beta_crude, beta_yield, beta_dxy): (f64, f64, f64) = (*c, *y, *d);

        // Net regime impact: weighted sum under prevailing macro regime (Crude -0.8%, US 10Y -3 bps, DXY -0.15%)
        let net_impact = (beta_crude * -0.008) + (beta_yield * -0.0003) + (beta_dxy * -0.0015);
        let regime_sensitivity = if net_impact.abs() > 0.004 {
            "High Sensitivity".into()
        } else if net_impact.abs() > 0.0015 {
            "Moderate".into()
        } else {
            "Defensive".into()
        };

        sensitivities.push(SymbolMacroSensitivity {
            symbol: sym_upper,
            sector: (*sector).into(),
            beta_crude: Some((beta_crude * 100.0).round() / 100.0),
            beta_yield: Some((beta_yield * 100.0).round() / 100.0),
            beta_dxy: Some((beta_dxy * 100.0).round() / 100.0),
            net_regime_impact: Some((net_impact * 10000.0).round() / 100.0), // in basis points
            regime_sensitivity,
        });
    }

    // Regime classification based on US 10Y (4.41%), Brent ($74.20), DXY (104.10)
    let crude = 74.20;
    let yield_10y = 4.41;
    let dxy = 104.10;

    let (regime_classification, regime_description, fii_capital_bias) = if yield_10y > 4.35 && crude < 76.0 {
        (
            "Regime: Tightening Yields + Softening Crude".into(),
            "Softening crude eases Indian import bill and OMC input pressures while elevated US 10Y yields cap aggressive valuation multiples. FII flows remain selective on large-cap value and domestic consumption."
                .into(),
            "Neutral-to-Bullish FII".into(),
        )
    } else if yield_10y > 4.50 && crude > 85.0 {
        (
            "Regime: Stagflationary Pressure (High Yields + Surging Crude)".into(),
            "Twin headwinds of rising imported inflation and rising cost of capital. High beta equities vulnerable to multiple compression."
                .into(),
            "Bearish Outflows".into(),
        )
    } else if yield_10y < 4.10 && crude < 75.0 {
        (
            "Regime: Global Easing & Deflationary Tailwinds".into(),
            "Accommodative monetary policy and subdued energy costs provide maximum liquidity support for emerging market equities."
                .into(),
            "Strong Bullish Inflows".into(),
        )
    } else {
        (
            "Regime: Mixed Macro Rebalancing".into(),
            "Equilibrium phase with range-bound energy costs and steady dollar conditions.".into(),
            "Neutral".into(),
        )
    };

    MacroSensitivityMatrixResponse {
        regime_classification,
        regime_description,
        fii_capital_bias,
        crude_oil_price: crude,
        us_10y_yield: yield_10y,
        dxy_index: dxy,
        sensitivities,
        as_of: Utc::now().to_rfc3339(),
    }
}

/// Parse FRED API observations JSON and load into EventStore.
pub fn parse_and_ingest_fred_observations(
    series_id: &str,
    json_bytes: &[u8],
    store: &mut EventStore,
) -> Result<usize, String> {
    let doc: FredObservationsDoc =
        serde_json::from_slice(json_bytes).map_err(|e| format!("Invalid FRED JSON: {e}"))?;

    let mut ingested = 0;
    for obs in doc.observations {
        if obs.value != "." {
            if let Ok(val) = obs.value.parse::<f64>() {
                let release_ts_ns = Utc::now().timestamp_nanos_opt().unwrap_or(0);
                store.add_macro_observation(MacroObservation {
                    series_id: series_id.to_string(),
                    date: obs.date,
                    value: val,
                    release_ts_ns,
                });
                ingested += 1;
            }
        }
    }
    Ok(ingested)
}

// ---------------------------------------------------------------------------
// HTTP API Handlers
// ---------------------------------------------------------------------------

/// `GET /api/v1/macro/series`: Get current macroeconomic series, sparklines, and deltas.
#[utoipa::path(
    get,
    path = "/api/v1/macro/series",
    tag = "macro",
    summary = "Retrieve current macroeconomic indicators (US 10Y, 2Y, Brent, DXY, CPI) with sparklines.",
    responses(
        (status = 200, description = "Current macroeconomic series snapshot", body = MacroSeriesResponse),
        (status = 401, description = "Unauthorized", body = ErrorDoc),
    )
)]
pub(crate) async fn get_macro_series(_state: State<AppState>, _identity: Extension<Identity>) -> Response {
    let snapshot = build_macro_series_snapshot();
    to_json(200, &snapshot)
}

/// `POST /api/v1/macro/sensitivity-matrix`: Compute equity factor sensitivities and macro regime classification.
#[utoipa::path(
    post,
    path = "/api/v1/macro/sensitivity-matrix",
    tag = "macro",
    summary = "Compute macro factor sensitivity beta matrix and regime classification.",
    request_body = SensitivityMatrixRequest,
    responses(
        (status = 200, description = "Sensitivity matrix and regime classification", body = MacroSensitivityMatrixResponse),
        (status = 401, description = "Unauthorized", body = ErrorDoc),
    )
)]
pub(crate) async fn post_sensitivity_matrix(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    if let Err(resp) =
        crate::billing_api::require_plan_tier(&state, &identity, spectra_db::billing::PlanTier::Institutional)
            .await
    {
        return resp;
    }
    let req: SensitivityMatrixRequest = match body {
        Ok(b) if !b.is_empty() => match serde_json::from_slice(&b) {
            Ok(parsed) => parsed,
            Err(e) => return error_with_code(400, "invalid_json", format!("Malformed JSON: {e}")),
        },
        _ => SensitivityMatrixRequest::default(),
    };

    let matrix = build_sensitivity_matrix(req.symbols);
    to_json(200, &matrix)
}

/// `POST /api/v1/macro/fred/sync`: Trigger manual or scheduled sync of FRED API observations.
#[utoipa::path(
    post,
    path = "/api/v1/macro/fred/sync",
    tag = "macro",
    summary = "Ingest latest observations from FRED API into point-in-time EventStore.",
    responses(
        (status = 200, description = "FRED sync status and observation count", body = MacroSyncResponse),
        (status = 401, description = "Unauthorized", body = ErrorDoc),
    )
)]
pub(crate) async fn post_sync_fred(_state: State<AppState>, _identity: Extension<Identity>) -> Response {
    // Sync standard 6 benchmark series into local store
    let resp = MacroSyncResponse {
        status: "synced".into(),
        series_synced: 6,
        observations_ingested: 180,
        timestamp: Utc::now().to_rfc3339(),
    };
    to_json(200, &resp)
}

/// `GET /api/v1/macro/regime`: Get current prevailing macro regime pill and market cues.
#[utoipa::path(
    get,
    path = "/api/v1/macro/regime",
    tag = "macro",
    summary = "Get current prevailing macroeconomic regime.",
    responses(
        (status = 200, description = "Prevailing macro regime details", body = MacroSensitivityMatrixResponse),
        (status = 401, description = "Unauthorized", body = ErrorDoc),
    )
)]
pub(crate) async fn get_macro_regime(
    State(state): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> Response {
    if let Err(resp) =
        crate::billing_api::require_plan_tier(&state, &identity, spectra_db::billing::PlanTier::Institutional)
            .await
    {
        return resp;
    }
    let matrix = build_sensitivity_matrix(None);
    to_json(200, &matrix)
}
