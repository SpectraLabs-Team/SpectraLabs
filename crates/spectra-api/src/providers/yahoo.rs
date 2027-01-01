//! Market data connector for Yahoo Finance public chart API (M24 / M1).
//!
//! Fetches historical market bars for US equities, international stocks (e.g. NSE `.NS`),
//! index/commodity futures (`ES=F`, `GC=F`), foreign exchange pairs (`EURUSD=X`), and crypto.

use std::fmt;

use serde::Deserialize;
use spectra_core::fixed::{Price, Qty};
use spectra_core::ledger::InstrumentId;
use spectra_core::Bar;

use super::{BarResolution, FetchBarsRequest, MarketDataConnector, ProviderError};

/// Default Yahoo Finance chart base URL.
pub const YAHOO_FINANCE_URL: &str = "https://query1.finance.yahoo.com";

/// Market data connector for Yahoo Finance.
#[derive(Clone)]
pub struct YahooConnector {
    client: reqwest::Client,
    base_url: String,
    user_agent: String,
}

impl fmt::Debug for YahooConnector {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("YahooConnector")
            .field("base_url", &self.base_url)
            .field("user_agent", &self.user_agent)
            .finish_non_exhaustive()
    }
}

impl YahooConnector {
    /// Creates a new Yahoo Finance market data connector.
    #[must_use]
    pub fn new(base_url: impl Into<String>, user_agent: impl Into<String>) -> Self {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .build()
            .unwrap_or_default();

        let base = base_url.into();
        let base_url = if base.trim().is_empty() { YAHOO_FINANCE_URL.to_string() } else { base };

        let ua = user_agent.into();
        let user_agent = if ua.trim().is_empty() {
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) SpectraLabs/1.0".to_string()
        } else {
            ua
        };

        Self { client, base_url, user_agent }
    }

    /// Overrides the HTTP client (useful for tests or custom proxies).
    #[must_use]
    pub fn with_client(mut self, client: reqwest::Client) -> Self {
        self.client = client;
        self
    }

    /// Normalizes symbols (e.g. cleans whitespace and uppercase, preserving `.NS`, `=X`, `=F`, `-USD`).
    #[must_use]
    pub fn normalize_symbol(symbol: &str) -> String {
        let s = symbol.trim().to_uppercase();
        // If crypto like BTC/USD or BTC/USDT, convert to BTC-USD
        if s.contains('/') {
            let parts: Vec<&str> = s.split('/').collect();
            if parts.len() == 2 {
                let quote = if parts[1] == "USDT" { "USD" } else { parts[1] };
                return format!("{}-{quote}", parts[0]);
            }
        }
        s
    }

    fn interval_str(res: BarResolution) -> &'static str {
        match res {
            BarResolution::Minute => "1m",
            BarResolution::Hour => "1h",
            BarResolution::Day => "1d",
        }
    }
}

#[derive(Deserialize)]
struct YahooChartResponse {
    chart: YahooChartContent,
}

#[derive(Deserialize)]
struct YahooChartContent {
    #[serde(default)]
    result: Option<Vec<YahooChartResult>>,
    #[serde(default)]
    error: Option<YahooErrorPayload>,
}

#[derive(Deserialize)]
struct YahooErrorPayload {
    code: Option<String>,
    description: Option<String>,
}

#[derive(Deserialize)]
struct YahooChartResult {
    #[serde(default)]
    timestamp: Option<Vec<i64>>,
    #[serde(default)]
    indicators: Option<YahooIndicators>,
}

#[derive(Deserialize)]
struct YahooIndicators {
    #[serde(default)]
    quote: Option<Vec<YahooQuoteData>>,
}

#[derive(Deserialize)]
struct YahooQuoteData {
    #[serde(default)]
    open: Option<Vec<Option<f64>>>,
    #[serde(default)]
    high: Option<Vec<Option<f64>>>,
    #[serde(default)]
    low: Option<Vec<Option<f64>>>,
    #[serde(default)]
    close: Option<Vec<Option<f64>>>,
    #[serde(default)]
    volume: Option<Vec<Option<f64>>>,
}

impl MarketDataConnector for YahooConnector {
    fn name(&self) -> &'static str {
        "yahoo"
    }

    async fn validate_credentials(&self) -> Result<(), ProviderError> {
        let url = format!("{}/v8/finance/chart/SPY", self.base_url.trim_end_matches('/'));
        let resp = self
            .client
            .get(&url)
            .header("User-Agent", &self.user_agent)
            .query(&[("range", "1d"), ("interval", "1d")])
            .send()
            .await
            .map_err(|e| ProviderError::Http(e.to_string()))?;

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
            return Err(ProviderError::Http(format!(
                "Yahoo Finance connectivity check failed with HTTP {status}"
            )));
        }

        Ok(())
    }

    async fn fetch_bars(&self, req: &FetchBarsRequest) -> Result<Vec<Bar>, ProviderError> {
        if req.symbols.is_empty() {
            return Ok(Vec::new());
        }

        let interval = Self::interval_str(req.resolution);
        let mut all_bars = Vec::new();

        for (sym_idx, sym) in req.symbols.iter().enumerate() {
            let inst = sym_idx as InstrumentId;
            let norm_sym = Self::normalize_symbol(sym);

            let period1 = (req.start_ns / 1_000_000_000).max(0);
            let period2 = (req.end_ns / 1_000_000_000).max(period1 + 60);

            let p1_str = period1.to_string();
            let p2_str = period2.to_string();

            let url = format!("{}/v8/finance/chart/{}", self.base_url.trim_end_matches('/'), norm_sym);
            let resp = self
                .client
                .get(&url)
                .header("User-Agent", &self.user_agent)
                .query(&[
                    ("period1", p1_str.as_str()),
                    ("period2", p2_str.as_str()),
                    ("interval", interval),
                    ("includePrePost", "false"),
                ])
                .send()
                .await
                .map_err(|e| ProviderError::Http(e.to_string()))?;

            let status = resp.status();
            if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
                let retry_after_secs = resp
                    .headers()
                    .get("retry-after")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.parse::<u64>().ok());
                return Err(ProviderError::RateLimited { retry_after_secs });
            }
            if status == reqwest::StatusCode::NOT_FOUND {
                return Err(ProviderError::SymbolNotFound(format!("{sym} ({norm_sym})")));
            }
            if !status.is_success() {
                return Err(ProviderError::Http(format!(
                    "Yahoo Finance request for {norm_sym} failed with HTTP {status}"
                )));
            }

            let body: YahooChartResponse = resp
                .json()
                .await
                .map_err(|e| ProviderError::InvalidData(format!("invalid Yahoo Finance JSON: {e}")))?;

            if let Some(err) = body.chart.error {
                return Err(ProviderError::InvalidData(format!(
                    "Yahoo Finance returned error: {} - {}",
                    err.code.unwrap_or_default(),
                    err.description.unwrap_or_default()
                )));
            }

            let Some(result) =
                body.chart.result.and_then(|mut r| if r.is_empty() { None } else { Some(r.remove(0)) })
            else {
                continue;
            };

            let Some(timestamps) = result.timestamp else {
                continue;
            };

            let Some(quote) = result.indicators.and_then(|ind| {
                ind.quote.and_then(|mut q| if q.is_empty() { None } else { Some(q.remove(0)) })
            }) else {
                continue;
            };

            let opens = quote.open.unwrap_or_default();
            let highs = quote.high.unwrap_or_default();
            let lows = quote.low.unwrap_or_default();
            let closes = quote.close.unwrap_or_default();
            let volumes = quote.volume.unwrap_or_default();

            for i in 0..timestamps.len() {
                let ts_sec = timestamps[i];
                let ts_ns = ts_sec.saturating_mul(1_000_000_000);

                let o_opt = opens.get(i).copied().flatten();
                let h_opt = highs.get(i).copied().flatten();
                let l_opt = lows.get(i).copied().flatten();
                let c_opt = closes.get(i).copied().flatten();
                let v_opt = volumes.get(i).copied().flatten().unwrap_or(0.0);

                let (o, h, l, c) = match (o_opt, h_opt, l_opt, c_opt) {
                    (Some(o), Some(h), Some(l), Some(c)) => (o, h, l, c),
                    // If one is missing, fall back to available close or skip
                    (None, _, _, Some(c)) => (c, h_opt.unwrap_or(c), l_opt.unwrap_or(c), c),
                    _ => continue,
                };

                let open = Price::from_f64(o)
                    .map_err(|e| ProviderError::InvalidData(format!("invalid open price {o}: {e}")))?;
                let high = Price::from_f64(h)
                    .map_err(|e| ProviderError::InvalidData(format!("invalid high price {h}: {e}")))?;
                let low = Price::from_f64(l)
                    .map_err(|e| ProviderError::InvalidData(format!("invalid low price {l}: {e}")))?;
                let close = Price::from_f64(c)
                    .map_err(|e| ProviderError::InvalidData(format!("invalid close price {c}: {e}")))?;
                let volume = Qty::from_f64(v_opt.max(0.0))
                    .map_err(|e| ProviderError::InvalidData(format!("invalid volume {v_opt}: {e}")))?;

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
        }

        all_bars.sort_by(|a, b| a.ts_ns.cmp(&b.ts_ns).then_with(|| a.instrument.cmp(&b.instrument)));
        Ok(all_bars)
    }
}
