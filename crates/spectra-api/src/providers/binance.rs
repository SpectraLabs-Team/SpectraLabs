//! Market data connector for Binance Spot and USDⓈ-M Futures (M24 / M1).
//!
//! Fetches historical cryptocurrency bars from public Binance REST endpoints
//! (no API key required for public market data, with optional authentication).

use std::fmt;

use serde_json::Value as JsonValue;
use spectra_core::fixed::{Price, Qty};
use spectra_core::ledger::InstrumentId;
use spectra_core::Bar;

use super::{BarResolution, FetchBarsRequest, MarketDataConnector, ProviderError};

/// Default Binance Spot API base URL.
pub const BINANCE_SPOT_URL: &str = "https://api.binance.com";
/// Default Binance USDⓈ-M Futures API base URL.
pub const BINANCE_FUTURES_URL: &str = "https://fapi.binance.com";

/// Market data connector for Binance Spot and USDⓈ-M Futures.
#[derive(Clone)]
pub struct BinanceConnector {
    client: reqwest::Client,
    base_url: String,
    api_key: String,
    #[allow(dead_code)]
    api_secret: String,
    market: String,
}

impl fmt::Debug for BinanceConnector {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("BinanceConnector")
            .field("base_url", &self.base_url)
            .field("market", &self.market)
            .field("api_key", &"[REDACTED]")
            .field("api_secret", &"[REDACTED]")
            .finish_non_exhaustive()
    }
}

impl BinanceConnector {
    /// Creates a new Binance market data connector.
    #[must_use]
    pub fn new(
        base_url: impl Into<String>,
        api_key: impl Into<String>,
        api_secret: impl Into<String>,
        market: impl Into<String>,
    ) -> Self {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .build()
            .unwrap_or_default();

        let base = base_url.into();
        let m = market.into();
        let market = if m.trim().is_empty() { "spot".to_string() } else { m.to_lowercase() };

        let base_url = if base.trim().is_empty() {
            if market == "futures" {
                BINANCE_FUTURES_URL.to_string()
            } else {
                BINANCE_SPOT_URL.to_string()
            }
        } else {
            base
        };

        Self { client, base_url, api_key: api_key.into(), api_secret: api_secret.into(), market }
    }

    /// Overrides the HTTP client (useful for tests or custom proxies).
    #[must_use]
    pub fn with_client(mut self, client: reqwest::Client) -> Self {
        self.client = client;
        self
    }

    /// Normalizes symbols (e.g. `BTC/USDT` -> `BTCUSDT`, `ETH` -> `ETHUSDT`).
    #[must_use]
    pub fn normalize_symbol(symbol: &str) -> String {
        let s = symbol.trim().to_uppercase().replace(['/', '-', ' '], "");
        if s.ends_with("USDT") || s.ends_with("BUSD") || s.ends_with("USDC") || s.ends_with("USD") {
            s
        } else {
            format!("{s}USDT")
        }
    }

    fn interval_str(res: BarResolution) -> &'static str {
        match res {
            BarResolution::Minute => "1m",
            BarResolution::Hour => "1h",
            BarResolution::Day => "1d",
        }
    }

    fn is_futures(&self) -> bool {
        self.market == "futures" || self.base_url.contains("fapi")
    }

    fn parse_num(v: &JsonValue) -> Option<f64> {
        match v {
            JsonValue::Number(n) => n.as_f64(),
            JsonValue::String(s) => s.parse::<f64>().ok(),
            _ => None,
        }
    }
}

impl MarketDataConnector for BinanceConnector {
    fn name(&self) -> &'static str {
        "binance"
    }

    async fn validate_credentials(&self) -> Result<(), ProviderError> {
        let ping_path = if self.is_futures() { "/fapi/v1/ping" } else { "/api/v3/ping" };
        let url = format!("{}{}", self.base_url.trim_end_matches('/'), ping_path);

        let mut req = self.client.get(&url).header("User-Agent", "SpectraLabs-Connector/1.0");
        if !self.api_key.trim().is_empty() {
            req = req.header("X-MBX-APIKEY", &self.api_key);
        }

        let resp = req.send().await.map_err(|e| ProviderError::Http(e.to_string()))?;
        let status = resp.status();
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            let retry_after_secs = resp
                .headers()
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<u64>().ok());
            return Err(ProviderError::RateLimited { retry_after_secs });
        }
        if !status.is_success() {
            return Err(ProviderError::Http(format!("Binance ping check failed with HTTP {status}")));
        }

        Ok(())
    }

    async fn fetch_bars(&self, req: &FetchBarsRequest) -> Result<Vec<Bar>, ProviderError> {
        if req.symbols.is_empty() {
            return Ok(Vec::new());
        }

        let interval = Self::interval_str(req.resolution);
        let klines_path = if self.is_futures() { "/fapi/v1/klines" } else { "/api/v3/klines" };
        let url = format!("{}{}", self.base_url.trim_end_matches('/'), klines_path);

        let mut all_bars = Vec::new();

        for (sym_idx, sym) in req.symbols.iter().enumerate() {
            let inst = sym_idx as InstrumentId;
            let norm_sym = Self::normalize_symbol(sym);

            let mut current_start_ms = req.start_ns / 1_000_000;
            let end_ms = req.end_ns / 1_000_000;

            while current_start_ms <= end_ms {
                let start_str = current_start_ms.to_string();
                let end_str = end_ms.to_string();

                let mut request =
                    self.client.get(&url).header("User-Agent", "SpectraLabs-Connector/1.0").query(&[
                        ("symbol", norm_sym.as_str()),
                        ("interval", interval),
                        ("startTime", start_str.as_str()),
                        ("endTime", end_str.as_str()),
                        ("limit", "1000"),
                    ]);

                if !self.api_key.trim().is_empty() {
                    request = request.header("X-MBX-APIKEY", &self.api_key);
                }

                let resp = request.send().await.map_err(|e| ProviderError::Http(e.to_string()))?;
                let status = resp.status();

                if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
                    return Err(ProviderError::AuthenticationFailed(
                        "Binance authentication rejected".to_string(),
                    ));
                }
                if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
                    let retry_after_secs = resp
                        .headers()
                        .get("retry-after")
                        .and_then(|v| v.to_str().ok())
                        .and_then(|v| v.parse::<u64>().ok());
                    return Err(ProviderError::RateLimited { retry_after_secs });
                }
                if status == reqwest::StatusCode::BAD_REQUEST {
                    let err_text = resp.text().await.unwrap_or_default();
                    if err_text.contains("Invalid symbol") || err_text.contains("-1121") {
                        return Err(ProviderError::SymbolNotFound(format!("{sym} ({norm_sym})")));
                    }
                    return Err(ProviderError::Http(format!("Binance Bad Request: {err_text}")));
                }
                if !status.is_success() {
                    return Err(ProviderError::Http(format!("Binance request failed with status {status}")));
                }

                let klines: Vec<Vec<JsonValue>> = resp
                    .json()
                    .await
                    .map_err(|e| ProviderError::InvalidData(format!("invalid Binance klines JSON: {e}")))?;

                if klines.is_empty() {
                    break;
                }

                let mut last_open_time_ms = current_start_ms;
                for row in &klines {
                    if row.len() < 6 {
                        continue;
                    }
                    let Some(open_time_ms) = row[0].as_i64() else { continue };
                    last_open_time_ms = open_time_ms;

                    let Some(open_val) = Self::parse_num(&row[1]) else { continue };
                    let Some(high_val) = Self::parse_num(&row[2]) else { continue };
                    let Some(low_val) = Self::parse_num(&row[3]) else { continue };
                    let Some(close_val) = Self::parse_num(&row[4]) else { continue };
                    let vol_val = Self::parse_num(&row[5]).unwrap_or(0.0);

                    let ts_ns = open_time_ms.saturating_mul(1_000_000);
                    let open = Price::from_f64(open_val).map_err(|e| {
                        ProviderError::InvalidData(format!("invalid open price {open_val}: {e}"))
                    })?;
                    let high = Price::from_f64(high_val).map_err(|e| {
                        ProviderError::InvalidData(format!("invalid high price {high_val}: {e}"))
                    })?;
                    let low = Price::from_f64(low_val).map_err(|e| {
                        ProviderError::InvalidData(format!("invalid low price {low_val}: {e}"))
                    })?;
                    let close = Price::from_f64(close_val).map_err(|e| {
                        ProviderError::InvalidData(format!("invalid close price {close_val}: {e}"))
                    })?;
                    let volume = Qty::from_f64(vol_val)
                        .map_err(|e| ProviderError::InvalidData(format!("invalid volume {vol_val}: {e}")))?;

                    all_bars.push(Bar {
                        ts_ns,
                        known_at_ns: ts_ns,
                        instrument: inst,
                        open,
                        high,
                        low,
                        close,
                        volume,
                    });
                }

                // If returned fewer than 1000 bars or last open time did not advance, break pagination
                if klines.len() < 1000 || last_open_time_ms <= current_start_ms {
                    break;
                }
                current_start_ms = last_open_time_ms.saturating_add(1);
            }
        }

        all_bars.sort_by(|a, b| a.ts_ns.cmp(&b.ts_ns).then_with(|| a.instrument.cmp(&b.instrument)));
        Ok(all_bars)
    }
}
