//! Tests for Binance and Yahoo Finance market data connectors (M24 / M1).
#![allow(clippy::unreadable_literal)]

use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;

use axum::extract::Query;
use axum::http::{HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::routing::get;
use axum::Router;
use serde_json::json;
use spectra_api::providers::binance::BinanceConnector;
use spectra_api::providers::runner::Connector;
use spectra_api::providers::yahoo::YahooConnector;
use spectra_api::providers::{BarResolution, FetchBarsRequest, MarketDataConnector, ProviderError};

fn json_response(status: StatusCode, value: &serde_json::Value) -> impl IntoResponse {
    (status, [("content-type", "application/json")], value.to_string())
}

#[test]
fn test_binance_connector_redacts_credentials_in_debug() {
    let conn =
        BinanceConnector::new("https://example.com", "BINANCE_API_KEY_123", "BINANCE_SECRET_456", "spot");
    let debug_str = format!("{conn:?}");
    assert!(!debug_str.contains("BINANCE_API_KEY_123"), "api_key must not leak in Debug");
    assert!(!debug_str.contains("BINANCE_SECRET_456"), "api_secret must not leak in Debug");
    assert!(debug_str.contains("[REDACTED]"));
    assert!(debug_str.contains("spot"));
}

#[test]
fn test_binance_symbol_normalization() {
    assert_eq!(BinanceConnector::normalize_symbol("BTC/USDT"), "BTCUSDT");
    assert_eq!(BinanceConnector::normalize_symbol("btc-usdt"), "BTCUSDT");
    assert_eq!(BinanceConnector::normalize_symbol("ETH"), "ETHUSDT");
    assert_eq!(BinanceConnector::normalize_symbol("SOL_BUSD"), "SOL_BUSD");
    assert_eq!(BinanceConnector::normalize_symbol("ADA/USDC"), "ADAUSDC");
}

#[test]
fn test_yahoo_symbol_normalization() {
    assert_eq!(YahooConnector::normalize_symbol("AAPL"), "AAPL");
    assert_eq!(YahooConnector::normalize_symbol(" reliance.ns "), "RELIANCE.NS");
    assert_eq!(YahooConnector::normalize_symbol("EURUSD=X"), "EURUSD=X");
    assert_eq!(YahooConnector::normalize_symbol("GC=F"), "GC=F");
    assert_eq!(YahooConnector::normalize_symbol("BTC/USD"), "BTC-USD");
    assert_eq!(YahooConnector::normalize_symbol("BTC/USDT"), "BTC-USD");
}

#[tokio::test]
async fn test_binance_connector_mock_http_flow() {
    let call_count = Arc::new(AtomicU32::new(0));
    let cc = Arc::clone(&call_count);

    let app = Router::new()
        .route("/api/v3/ping", get(|| async { json_response(StatusCode::OK, &json!({})) }))
        .route(
            "/api/v3/klines",
            get(move |Query(params): Query<HashMap<String, String>>, _headers: HeaderMap| {
                let cc = Arc::clone(&cc);
                async move {
                    cc.fetch_add(1, Ordering::Relaxed);

                    if params.get("symbol").map(String::as_str) == Some("RATE_LIMITEDUSDT") {
                        return (
                            StatusCode::TOO_MANY_REQUESTS,
                            [("retry-after", "30"), ("content-type", "application/json")],
                            json!({"code": -1003, "msg": "Too many requests"}).to_string(),
                        )
                            .into_response();
                    }

                    if params.get("symbol").map(String::as_str) == Some("BAD_SYM_FAILUSDT") {
                        return json_response(
                            StatusCode::BAD_REQUEST,
                            &json!({"code": -1121, "msg": "Invalid symbol."}),
                        )
                        .into_response();
                    }

                    // Standard 2-bar response
                    // [open_time, open, high, low, close, volume, close_time, quote_asset_vol, num_trades, ...]
                    json_response(
                        StatusCode::OK,
                        &json!([
                            [
                                1704067200000i64,
                                "42000.50",
                                "42500.00",
                                "41800.00",
                                "42200.00",
                                "125.45",
                                1704153599999i64
                            ],
                            [
                                1704153600000i64,
                                "42200.00",
                                "43000.00",
                                "42100.00",
                                "42850.50",
                                "180.12",
                                1704239999999i64
                            ]
                        ]),
                    )
                    .into_response()
                }
            }),
        );

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });

    let base_url = format!("http://{addr}");
    let connector = BinanceConnector::new(&base_url, "", "", "spot");

    // 1. Validation check
    let val_res = connector.validate_credentials().await;
    assert!(val_res.is_ok(), "validate_credentials must succeed: {val_res:?}");

    // 2. Fetch bars check
    let req = FetchBarsRequest {
        symbols: vec!["BTC/USDT".to_string()],
        start_ns: 1704067200000 * 1_000_000,
        end_ns: 1704153600000 * 1_000_000,
        resolution: BarResolution::Day,
    };
    let bars = connector.fetch_bars(&req).await.expect("fetch_bars succeeds");
    assert_eq!(bars.len(), 2);
    assert_eq!(bars[0].open.to_f64(), 42000.50);
    assert_eq!(bars[0].high.to_f64(), 42500.00);
    assert_eq!(bars[0].low.to_f64(), 41800.00);
    assert_eq!(bars[0].close.to_f64(), 42200.00);
    assert_eq!(bars[0].volume.to_f64(), 125.45);
    assert_eq!(bars[0].ts_ns, 1704067200000 * 1_000_000);

    // 3. Test through Connector enum dispatch
    let enum_conn = Connector::Binance(connector.clone());
    let dispatched_bars = enum_conn.fetch_bars(&req).await.expect("dispatch fetch_bars succeeds");
    assert_eq!(dispatched_bars.len(), 2);

    // 4. Rate limit check
    let rate_req = FetchBarsRequest {
        symbols: vec!["RATE_LIMITED".to_string()],
        start_ns: 1704067200000 * 1_000_000,
        end_ns: 1704153600000 * 1_000_000,
        resolution: BarResolution::Day,
    };
    let err = connector.fetch_bars(&rate_req).await.unwrap_err();
    match err {
        ProviderError::RateLimited { retry_after_secs } => {
            assert_eq!(retry_after_secs, Some(30));
        }
        other => panic!("expected RateLimited, got {other:?}"),
    }

    // 5. Symbol not found check
    let sym_req = FetchBarsRequest {
        symbols: vec!["BAD_SYM_FAIL".to_string()],
        start_ns: 1704067200000 * 1_000_000,
        end_ns: 1704153600000 * 1_000_000,
        resolution: BarResolution::Day,
    };
    let err2 = connector.fetch_bars(&sym_req).await.unwrap_err();
    match err2 {
        ProviderError::SymbolNotFound(sym) => {
            assert!(sym.contains("BAD_SYM_FAIL"));
        }
        other => panic!("expected SymbolNotFound, got {other:?}"),
    }
}

#[tokio::test]
async fn test_yahoo_connector_mock_http_flow() {
    let app = Router::new()
        .route(
            "/v8/finance/chart/SPY",
            get(|| async {
                json_response(
                    StatusCode::OK,
                    &json!({
                        "chart": {
                            "result": [{
                                "meta": { "symbol": "SPY" },
                                "timestamp": [1704067200i64],
                                "indicators": {
                                    "quote": [{
                                        "open": [470.0],
                                        "high": [475.0],
                                        "low": [468.0],
                                        "close": [472.5],
                                        "volume": [50000000.0]
                                    }]
                                }
                            }],
                            "error": null
                        }
                    }),
                )
            }),
        )
        .route(
            "/v8/finance/chart/RELIANCE.NS",
            get(|| async {
                json_response(
                    StatusCode::OK,
                    &json!({
                        "chart": {
                            "result": [{
                                "meta": { "symbol": "RELIANCE.NS" },
                                "timestamp": [1704067200i64, 1704153600i64],
                                "indicators": {
                                    "quote": [{
                                        "open": [2500.0, 2520.0],
                                        "high": [2550.0, 2560.0],
                                        "low": [2490.0, 2510.0],
                                        "close": [2530.0, 2555.0],
                                        "volume": [8000000.0, 7500000.0]
                                    }]
                                }
                            }],
                            "error": null
                        }
                    }),
                )
            }),
        )
        .route(
            "/v8/finance/chart/NOT_FOUND",
            get(|| async { json_response(StatusCode::NOT_FOUND, &json!({"chart": {"result": null}})) }),
        );

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });

    let base_url = format!("http://{addr}");
    let connector = YahooConnector::new(&base_url, "SpectraLabsTest/1.0");

    // 1. Validation check
    let val_res = connector.validate_credentials().await;
    assert!(val_res.is_ok(), "validate_credentials must succeed: {val_res:?}");

    // 2. Fetch bars check for Indian stock (RELIANCE.NS)
    let req = FetchBarsRequest {
        symbols: vec!["RELIANCE.NS".to_string()],
        start_ns: 1704067200i64 * 1_000_000_000,
        end_ns: 1704153600i64 * 1_000_000_000,
        resolution: BarResolution::Day,
    };
    let bars = connector.fetch_bars(&req).await.expect("fetch_bars succeeds");
    assert_eq!(bars.len(), 2);
    assert_eq!(bars[0].open.to_f64(), 2500.0);
    assert_eq!(bars[0].high.to_f64(), 2550.0);
    assert_eq!(bars[0].low.to_f64(), 2490.0);
    assert_eq!(bars[0].close.to_f64(), 2530.0);
    assert_eq!(bars[0].volume.to_f64(), 8000000.0);

    // 3. Test through Connector enum dispatch
    let enum_conn = Connector::Yahoo(connector.clone());
    let dispatched_bars = enum_conn.fetch_bars(&req).await.expect("dispatch fetch_bars succeeds");
    assert_eq!(dispatched_bars.len(), 2);

    // 4. Not found check
    let not_found_req = FetchBarsRequest {
        symbols: vec!["NOT_FOUND".to_string()],
        start_ns: 1704067200i64 * 1_000_000_000,
        end_ns: 1704153600i64 * 1_000_000_000,
        resolution: BarResolution::Day,
    };
    let err = connector.fetch_bars(&not_found_req).await.unwrap_err();
    match err {
        ProviderError::SymbolNotFound(sym) => {
            assert!(sym.contains("NOT_FOUND"));
        }
        other => panic!("expected SymbolNotFound, got {other:?}"),
    }
}
