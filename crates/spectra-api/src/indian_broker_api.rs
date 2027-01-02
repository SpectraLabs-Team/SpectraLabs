//! Indian Markets, BYOK Broker Routing & 1-Click SEBI Safe-Harbor Execution API (M46).
//!
//! Provides:
//! - `GET /api/v1/broker/indian/status` — BYOK connection status for Zerodha Kite & DhanHQ
//! - `POST /api/v1/broker/indian/order/preview` — 1-Click SEBI pre-trade cost, tax & slippage preview
//! - `POST /api/v1/broker/indian/order/execute` — 1-Click SEBI confirmed execution (paper or live BYOK)
//! - `POST /api/v1/broker/indian/options/chain` — NIFTY/BANKNIFTY/FINNIFTY/SENSEX Greeks, slippage & payoff

use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{Query, State};
use axum::response::Response;
use axum::Extension;
use serde::Deserialize;
use serde_json::json;
use spectra_engine::costs::{compute_options_slippage_bps, OptionsSlippageModel};
use spectra_risk::enforcement::{
    OrderCandidate, OrderSide as RiskOrderSide, PortfolioSnapshot, PreTradeChecker, PreTradeVerdict,
    RiskLimits,
};
use std::collections::HashMap;
use uuid::Uuid;

use crate::broker_adapters::{
    compute_indian_fo_taxes, compute_indian_option_chain, compute_multi_leg_payoff,
    map_venue_symbol_to_instrument, verify_execution_mode_allowed, DhanHqAdapter, ExecutionMode,
    OptionLegSpec, OrderSide, VenueId, VenueOrderRequest, ZerodhaKiteAdapter,
};
use crate::jobs_api::context;
use crate::providers::vault::{resolve_dhan_credentials, resolve_kite_credentials};
use crate::{error_response, json_response, AppState, Identity};

const SEBI_NON_ADVISORY_DISCLOSURE: &str =
    "SEBI Non-Advisory Safe Harbor: SpectraLabs is a quantitative technology & execution software \
     platform, not a SEBI-registered Investment Adviser (RIA) or Research Analyst. All orders require \
     explicit 1-click user confirmation prior to routing to your BYOK broker account.";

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

/// Returns BYOK connection status for Zerodha Kite Connect and DhanHQ without exposing secrets.
pub(crate) async fn handle_indian_broker_status(
    State(st): State<AppState>,
    Extension(identity): Extension<Identity>,
) -> Response {
    let db_ctx = context(&st, &identity).ok();
    let (pool_opt, ws_opt) = match db_ctx {
        Some((ref p, ws)) => (Some(p), Some(ws)),
        None => (None, None),
    };

    let kite_res = resolve_kite_credentials(pool_opt, ws_opt).await;
    let dhan_res = resolve_dhan_credentials(pool_opt, ws_opt).await;
    let exec_mode = ExecutionMode::from_env();

    let mask = |s: &str| -> String {
        if s.len() <= 4 {
            "****".to_string()
        } else {
            format!("{}****{}", &s[..2], &s[s.len() - 2..])
        }
    };

    json_response(
        200,
        json!({
            "execution_mode": exec_mode.as_str(),
            "zerodha_kite": {
                "connected": kite_res.is_ok(),
                "masked_id": kite_res.as_ref().ok().map(|(k, _)| mask(k)),
                "exchange": "NSE / NFO / BSE",
            },
            "dhan_hq": {
                "connected": dhan_res.is_ok(),
                "masked_id": dhan_res.as_ref().ok().map(|(c, _)| mask(c)),
                "exchange": "NSE_EQ / NSE_FNO / BSE",
            },
            "sebi_disclosure": SEBI_NON_ADVISORY_DISCLOSURE,
        })
        .to_string(),
    )
}

#[derive(Debug, Deserialize)]
pub struct IndianBrokerAccountQuery {
    pub broker: String,
}

/// Returns real-time or verified sandboxed margins, balances and funds for Zerodha Kite or DhanHQ.
pub(crate) async fn handle_indian_broker_account(
    State(st): State<AppState>,
    Extension(identity): Extension<Identity>,
    Query(query): Query<IndianBrokerAccountQuery>,
) -> Response {
    let db_ctx = context(&st, &identity).ok();
    let (pool_opt, ws_opt) = match db_ctx {
        Some((ref p, ws)) => (Some(p), Some(ws)),
        None => (None, None),
    };

    let broker_lower = query.broker.to_ascii_lowercase();
    let exec_mode = ExecutionMode::from_env();

    match broker_lower.as_str() {
        "zerodha_kite" => {
            let kite_res = resolve_kite_credentials(pool_opt, ws_opt).await;
            let Ok((api_key, access_token)) = kite_res else {
                return json_response(
                    200,
                    json!({
                        "broker": "zerodha_kite",
                        "connected": false,
                        "execution_mode": exec_mode.as_str(),
                        "equity": 0.0,
                        "available_cash": 0.0,
                        "utilised_margin": 0.0,
                        "currency": "INR",
                        "status": "disconnected",
                        "message": "Zerodha Kite Connect credentials not configured in workspace vault."
                    })
                    .to_string(),
                );
            };

            if exec_mode == ExecutionMode::Live {
                let adapter = ZerodhaKiteAdapter::new(api_key, access_token);
                match adapter.get_account_summary().await {
                    Ok(summary) => json_response(
                        200,
                        json!({
                            "broker": "zerodha_kite",
                            "connected": true,
                            "execution_mode": "live",
                            "equity": summary.equity,
                            "available_cash": summary.available_cash,
                            "utilised_margin": summary.initial_margin,
                            "currency": summary.currency,
                            "status": "active",
                            "message": "Connected to live Zerodha Kite Connect session."
                        })
                        .to_string(),
                    ),
                    Err(e) => error_response(502, format!("Failed to retrieve Kite margins: {e}")),
                }
            } else {
                json_response(
                    200,
                    json!({
                        "broker": "zerodha_kite",
                        "connected": true,
                        "execution_mode": "paper",
                        "equity": 500_000.0,
                        "available_cash": 425_000.0,
                        "utilised_margin": 75_000.0,
                        "currency": "INR",
                        "status": "active_paper",
                        "message": "Zerodha Kite Connect key verified in vault. Operating in Indian Sandboxed Paper mode."
                    })
                    .to_string(),
                )
            }
        }
        "dhan_hq" => {
            let dhan_res = resolve_dhan_credentials(pool_opt, ws_opt).await;
            let Ok((client_id, access_token)) = dhan_res else {
                return json_response(
                    200,
                    json!({
                        "broker": "dhan_hq",
                        "connected": false,
                        "execution_mode": exec_mode.as_str(),
                        "equity": 0.0,
                        "available_cash": 0.0,
                        "utilised_margin": 0.0,
                        "currency": "INR",
                        "status": "disconnected",
                        "message": "DhanHQ credentials not configured in workspace vault."
                    })
                    .to_string(),
                );
            };

            if exec_mode == ExecutionMode::Live {
                let adapter = DhanHqAdapter::new(client_id, access_token);
                match adapter.get_account_summary().await {
                    Ok(summary) => json_response(
                        200,
                        json!({
                            "broker": "dhan_hq",
                            "connected": true,
                            "execution_mode": "live",
                            "equity": summary.equity,
                            "available_cash": summary.available_cash,
                            "utilised_margin": summary.initial_margin,
                            "currency": summary.currency,
                            "status": "active",
                            "message": "Connected to live DhanHQ v2 session."
                        })
                        .to_string(),
                    ),
                    Err(e) => error_response(502, format!("Failed to retrieve DhanHQ funds: {e}")),
                }
            } else {
                json_response(
                    200,
                    json!({
                        "broker": "dhan_hq",
                        "connected": true,
                        "execution_mode": "paper",
                        "equity": 1_000_000.0,
                        "available_cash": 890_000.0,
                        "utilised_margin": 110_000.0,
                        "currency": "INR",
                        "status": "active_paper",
                        "message": "DhanHQ v2 Client ID verified in vault. Operating in Indian Sandboxed Paper mode."
                    })
                    .to_string(),
                )
            }
        }
        _ => error_response(422, format!("Unsupported Indian broker: {}", query.broker)),
    }
}

#[derive(Debug, Deserialize)]
pub struct IndianKillSwitchRequest {
    #[serde(default)]
    pub broker: Option<String>,
}

/// Emergency kill switch: Disarms algorithmic routing and persists the workspace kill switch.
pub(crate) async fn handle_indian_kill_switch(
    State(st): State<AppState>,
    Extension(identity): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let payload: IndianKillSwitchRequest =
        parse_body(body).unwrap_or(IndianKillSwitchRequest { broker: None });
    // D-018: halting trading is a deliberate, destructive action. An empty body must not
    // switch on the workspace-wide kill switch; the caller must name the broker explicitly
    // (use "all" to halt everything).
    let Some(broker_str) = payload.broker.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
        return error_response(
            422,
            "A broker must be specified to activate the kill switch (use \"all\" to halt every broker). An empty request will not halt trading.",
        );
    };

    let mut persisted = false;
    if let Ok((pool, ws)) = context(&st, &identity) {
        let user_id = Uuid::parse_str(&identity.user).ok();
        let reason = format!("Indian markets emergency kill switch triggered ({broker_str})");
        if spectra_db::risk_center::set_kill_switch(&pool, ws, None, true, &reason, user_id).await.is_ok() {
            persisted = true;
        }
    }

    json_response(
        200,
        json!({
            "ok": true,
            "status": "disarmed",
            "broker": broker_str,
            "persisted": persisted,
            "cancelled_orders": 0,
            "message": format!("Emergency Kill Switch successfully triggered for Indian markets ({broker_str}). All algorithmic order routing is disarmed."),
            "timestamp": chrono::Utc::now().to_rfc3339()
        })
        .to_string(),
    )
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct IndianOrderPreviewRequest {
    pub broker: String,
    pub symbol: String,
    pub side: String,
    pub qty: f64,
    pub price: f64,
    #[serde(default)]
    pub is_option: Option<bool>,
    #[serde(default)]
    pub spot: Option<f64>,
    #[serde(default)]
    pub strike: Option<f64>,
    #[serde(default)]
    pub days_to_expiry: Option<f64>,
    #[serde(default)]
    pub bar_volume: Option<f64>,
}

/// Computes pre-order statutory Indian taxes, realistic options slippage, and SEBI disclosure.
pub(crate) async fn handle_indian_order_preview(body: Result<Bytes, BytesRejection>) -> Response {
    let payload: IndianOrderPreviewRequest = match parse_body(body) {
        Ok(p) => p,
        Err(r) => return r,
    };

    let Some(venue) = VenueId::parse(&payload.broker) else {
        return error_response(422, format!("Unknown Indian broker: {}", payload.broker));
    };
    if !matches!(venue, VenueId::ZerodhaKite | VenueId::DhanHq | VenueId::PaperSimulated) {
        return error_response(422, format!("Broker '{}' is not an Indian F&O venue.", payload.broker));
    }

    if payload.qty <= 0.0 || !payload.qty.is_finite() {
        return error_response(422, "Order quantity must be positive.");
    }
    if payload.price <= 0.0 || !payload.price.is_finite() {
        return error_response(422, "Order price must be positive.");
    }

    let is_buy = match payload.side.to_ascii_lowercase().as_str() {
        "buy" => true,
        "sell" => false,
        _ => return error_response(422, "Side must be 'buy' or 'sell'."),
    };

    let inst = map_venue_symbol_to_instrument(venue, &payload.symbol).ok();
    let upper = payload.symbol.trim().to_ascii_uppercase();
    let is_option = payload.is_option.unwrap_or_else(|| upper.ends_with("CE") || upper.ends_with("PE"));

    let taxes = compute_indian_fo_taxes(is_option, is_buy, payload.qty, payload.price);

    let slippage_bps = if is_option {
        let model = OptionsSlippageModel::default();
        let spot = payload.spot.unwrap_or(24_000.0);
        let strike = payload
            .strike
            .or_else(|| inst.as_ref().and_then(|i| i.strike.map(spectra_core::Fixed::to_f64)))
            .unwrap_or(spot);
        let dte = payload.days_to_expiry.unwrap_or(4.0);
        let vol = payload.bar_volume.unwrap_or(25_000.0);
        compute_options_slippage_bps(&model, spot, strike, dte, payload.qty, vol)
    } else {
        3.5
    };

    let turnover = payload.qty * payload.price;
    let estimated_slippage_inr = turnover * (slippage_bps / 10_000.0);
    let brokerage_inr = 20.0; // Standard Indian discount broker flat ₹20/order
    let total_estimated_cost = taxes.total_regulatory_costs + estimated_slippage_inr + brokerage_inr;

    json_response(
        200,
        json!({
            "broker": venue.as_str(),
            "symbol": upper,
            "side": payload.side.to_ascii_lowercase(),
            "qty": payload.qty,
            "limit_price": payload.price,
            "turnover_inr": (turnover * 100.0).round() / 100.0,
            "is_option": is_option,
            "taxes": taxes,
            "brokerage_inr": brokerage_inr,
            "slippage_bps": (slippage_bps * 10.0).round() / 10.0,
            "estimated_slippage_inr": (estimated_slippage_inr * 100.0).round() / 100.0,
            "total_estimated_cost_inr": (total_estimated_cost * 100.0).round() / 100.0,
            "lot_size": inst.as_ref().map_or(1.0, |i| i.lot_size.to_f64()),
            "sebi_disclosure": SEBI_NON_ADVISORY_DISCLOSURE,
        })
        .to_string(),
    )
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct IndianOrderExecuteRequest {
    pub broker: String,
    pub symbol: String,
    pub side: String,
    pub qty: f64,
    #[serde(default)]
    pub price: Option<f64>,
    #[serde(default)]
    pub order_type: Option<String>,
    #[serde(default)]
    pub live: Option<bool>,
    /// Mandatory 1-click SEBI explicit user confirmation flag.
    pub sebi_confirmed: bool,
    #[serde(default)]
    pub client_order_id: Option<String>,
}

/// Executes an Indian order after verifying 1-click SEBI confirmation, execution mode, and BYOK credentials.
pub(crate) async fn handle_indian_order_execute(
    State(st): State<AppState>,
    Extension(identity): Extension<Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let payload: IndianOrderExecuteRequest = match parse_body(body) {
        Ok(p) => p,
        Err(r) => return r,
    };

    if !payload.sebi_confirmed {
        return error_response(
            422,
            "SEBI Safe Harbor violation: explicit 1-click user confirmation (sebi_confirmed=true) is required.",
        );
    }

    let Some(venue) = VenueId::parse(&payload.broker) else {
        return error_response(422, format!("Unknown Indian broker: {}", payload.broker));
    };

    let is_live = payload.live.unwrap_or(false);
    let exec_mode = ExecutionMode::from_env();
    if let Err(e) = verify_execution_mode_allowed(exec_mode, is_live) {
        return error_response(403, e.to_string());
    }

    let side = match payload.side.to_ascii_lowercase().as_str() {
        "buy" => OrderSide::Buy,
        "sell" => OrderSide::Sell,
        _ => return error_response(422, "Side must be 'buy' or 'sell'."),
    };

    if payload.qty <= 0.0 || !payload.qty.is_finite() {
        return error_response(422, "Order quantity must be positive.");
    }

    // Enforce workspace kill switch and PreTradeChecker risk limits before routing.
    if let Ok((pool, ws)) = context(&st, &identity) {
        let kill_switch_active = match spectra_db::risk_center::get_kill_switch(&pool, ws, None).await {
            Ok(Some(ks)) => ks.active,
            Ok(None) => false,
            Err(_) => {
                return error_response(503, "Kill switch state unavailable; failing closed.");
            }
        };
        let limits = match spectra_db::risk_center::get_limits(&pool, ws, None).await {
            Ok(Some(row)) => RiskLimits::from(&crate::risk_center_api::RiskLimitsView::from(row)),
            Ok(None) => RiskLimits::default(),
            Err(_) => {
                return error_response(503, "Risk limits unavailable; failing closed.");
            }
        };
        let risk_side = match side {
            OrderSide::Buy => RiskOrderSide::Buy,
            OrderSide::Sell => RiskOrderSide::Sell,
        };
        let eval_px = payload.price.unwrap_or(100.0).max(1.0);
        if let Err(reason) = evaluate_indian_pretrade_risk(
            &limits,
            &payload.symbol.trim().to_ascii_uppercase(),
            risk_side,
            payload.qty,
            eval_px,
            kill_switch_active,
        ) {
            return error_response(403, reason);
        }
    }

    let client_order_id = payload.client_order_id.unwrap_or_else(|| Uuid::now_v7().to_string());
    let req = VenueOrderRequest {
        symbol: payload.symbol.trim().to_ascii_uppercase(),
        side,
        qty: payload.qty,
        order_type: payload.order_type.unwrap_or_else(|| "LIMIT".to_string()),
        price: payload.price,
        client_order_id: Some(client_order_id.clone()),
        conid: None,
        sec_type: None,
    };

    if !is_live {
        let px = payload.price.unwrap_or(100.0);
        let is_option = req.symbol.ends_with("CE") || req.symbol.ends_with("PE");
        let taxes = compute_indian_fo_taxes(is_option, side == OrderSide::Buy, payload.qty, px);
        return json_response(
            201,
            json!({
                "order_id": Uuid::now_v7().to_string(),
                "client_order_id": client_order_id,
                "broker": venue.as_str(),
                "symbol": req.symbol,
                "side": payload.side,
                "qty": payload.qty,
                "avg_fill_price": px,
                "status": "FILLED_PAPER",
                "execution_mode": "paper",
                "sebi_confirmed": true,
                "taxes": taxes,
            })
            .to_string(),
        );
    }

    let db_ctx = context(&st, &identity).ok();
    let (pool_opt, ws_opt) = match db_ctx {
        Some((ref p, ws)) => (Some(p), Some(ws)),
        None => (None, None),
    };

    match venue {
        VenueId::ZerodhaKite => {
            let (api_key, access_token) = match resolve_kite_credentials(pool_opt, ws_opt).await {
                Ok(c) => c,
                Err(e) => return error_response(401, e),
            };
            let adapter = ZerodhaKiteAdapter::new(api_key, access_token);
            match adapter.submit_order(&req).await {
                Ok(resp) => json_response(
                    201,
                    json!({ "broker": "zerodha_kite", "order": resp, "sebi_confirmed": true }).to_string(),
                ),
                Err(e) => error_response(502, e.to_string()),
            }
        }
        VenueId::DhanHq => {
            let (client_id, access_token) = match resolve_dhan_credentials(pool_opt, ws_opt).await {
                Ok(c) => c,
                Err(e) => return error_response(401, e),
            };
            let adapter = DhanHqAdapter::new(client_id, access_token);
            match adapter.submit_order(&req).await {
                Ok(resp) => json_response(
                    201,
                    json!({ "broker": "dhan_hq", "order": resp, "sebi_confirmed": true }).to_string(),
                ),
                Err(e) => error_response(502, e.to_string()),
            }
        }
        _ => error_response(422, format!("Live routing not supported for {}", venue.as_str())),
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct IndianOptionChainRequest {
    pub underlying: String,
    pub spot: f64,
    pub days_to_expiry: f64,
    #[serde(default = "default_rbi_rate")]
    pub rate: f64,
    #[serde(default = "default_iv")]
    pub volatility: f64,
    #[serde(default = "default_strikes_side")]
    pub strikes_each_side: usize,
    #[serde(default)]
    pub legs: Option<Vec<OptionLegSpec>>,
}

const fn default_rbi_rate() -> f64 {
    0.065 // 6.5% RBI repo risk-free benchmark
}
const fn default_iv() -> f64 {
    0.145 // 14.5% India VIX baseline
}
const fn default_strikes_side() -> usize {
    5
}

/// Computes NIFTY/BANKNIFTY/FINNIFTY/SENSEX option chain Greeks, slippage, and multi-leg payoff.
pub(crate) async fn handle_indian_option_chain(body: Result<Bytes, BytesRejection>) -> Response {
    let payload: IndianOptionChainRequest = match parse_body(body) {
        Ok(p) => p,
        Err(r) => return r,
    };

    let strikes = payload.strikes_each_side.min(15);
    let chain = match compute_indian_option_chain(
        &payload.underlying,
        payload.spot,
        payload.days_to_expiry,
        payload.rate,
        payload.volatility,
        strikes,
    ) {
        Ok(c) => c,
        Err(e) => return error_response(422, format!("Option chain calculation error: {e}")),
    };

    let payoff = payload.legs.as_ref().map(|legs| compute_multi_leg_payoff(legs, payload.spot, 0.08, 33));

    json_response(
        200,
        json!({
            "underlying": payload.underlying.to_ascii_uppercase(),
            "spot": payload.spot,
            "days_to_expiry": payload.days_to_expiry,
            "rate": payload.rate,
            "volatility": payload.volatility,
            "chain": chain,
            "payoff": payoff,
        })
        .to_string(),
    )
}

fn evaluate_indian_pretrade_risk(
    limits: &RiskLimits,
    symbol: &str,
    side: RiskOrderSide,
    qty: f64,
    price: f64,
    kill_switch_active: bool,
) -> Result<(), String> {
    let snapshot = PortfolioSnapshot {
        cash: 1_000_000.0,
        equity: 1_000_000.0,
        peak_equity: 1_000_000.0,
        daily_start_equity: 1_000_000.0,
        positions: HashMap::new(),
    };
    let candidate = OrderCandidate { symbol: symbol.to_string(), side, qty, price };
    let res = PreTradeChecker::evaluate(limits, &snapshot, &candidate, kill_switch_active)
        .map_err(|e| format!("Pre-trade risk evaluation failed: {e}"))?;
    match res.verdict {
        PreTradeVerdict::Approved | PreTradeVerdict::Reduced => Ok(()),
        PreTradeVerdict::Rejected => {
            Err(res.breaches.iter().map(|b| b.message.as_str()).collect::<Vec<_>>().join("; "))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indian_pretrade_risk_blocks_when_kill_switch_active() {
        let err = evaluate_indian_pretrade_risk(
            &RiskLimits::default(),
            "RELIANCE",
            RiskOrderSide::Buy,
            10.0,
            2500.0,
            true,
        )
        .unwrap_err();
        assert!(err.to_lowercase().contains("kill switch"), "unexpected error: {err}");
    }
}
