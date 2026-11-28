//! DhanHQ v2 REST API Adapter for Indian Equities & F&O (M46).
//!
//! Supports Bring-Your-Own-Key (BYOK) order routing, order cancellation,
//! positions, and fund limits via DhanHQ v2 (`https://api.dhan.co/v2`).

use reqwest::header::{HeaderMap, HeaderValue};
use serde::{Deserialize, Serialize};

use super::{
    BrokerError, CancelOrderResponse, OrderSide, VenueAccountSummary, VenueOrderRequest, VenueOrderResponse,
    VenuePosition,
};

pub const DHAN_BASE_URL: &str = "https://api.dhan.co/v2";

/// DhanHQ v2 REST API adapter (M46).
#[derive(Debug, Clone)]
pub struct DhanHqAdapter {
    pub base_url: String,
    pub client_id: String,
    pub access_token: String,
    pub client: reqwest::Client,
}

#[derive(Debug, Serialize)]
struct DhanOrderPayload<'a> {
    #[serde(rename = "dhanClientId")]
    dhan_client_id: &'a str,
    #[serde(rename = "transactionType")]
    transaction_type: &'a str,
    #[serde(rename = "exchangeSegment")]
    exchange_segment: &'a str,
    #[serde(rename = "productType")]
    product_type: &'a str,
    #[serde(rename = "orderType")]
    order_type: &'a str,
    validity: &'a str,
    #[serde(rename = "securityId")]
    security_id: &'a str,
    quantity: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    price: Option<f64>,
    #[serde(rename = "correlationId", skip_serializing_if = "Option::is_none")]
    correlation_id: Option<&'a str>,
}

#[derive(Debug, Deserialize)]
struct DhanOrderResp {
    #[serde(rename = "orderId")]
    order_id: Option<String>,
    #[serde(rename = "orderStatus")]
    order_status: Option<String>,
}

impl DhanHqAdapter {
    #[must_use]
    pub fn new(client_id: String, access_token: String) -> Self {
        Self { base_url: DHAN_BASE_URL.to_string(), client_id, access_token, client: reqwest::Client::new() }
    }

    #[must_use]
    pub fn with_base_url(base_url: String, client_id: String, access_token: String) -> Self {
        Self { base_url, client_id, access_token, client: reqwest::Client::new() }
    }

    fn headers(&self) -> HeaderMap {
        let mut headers = HeaderMap::new();
        if let Ok(val) = HeaderValue::from_str(&self.access_token) {
            headers.insert("access-token", val);
        }
        if let Ok(val) = HeaderValue::from_str(&self.client_id) {
            headers.insert("client-id", val);
        }
        headers.insert("content-type", HeaderValue::from_static("application/json"));
        headers.insert("accept", HeaderValue::from_static("application/json"));
        headers
    }

    /// Submits an order via DhanHQ v2 (`POST /orders`).
    pub async fn submit_order(&self, req: &VenueOrderRequest) -> Result<VenueOrderResponse, BrokerError> {
        let url = format!("{}/orders", self.base_url);
        let transaction_type = match req.side {
            OrderSide::Buy => "BUY",
            OrderSide::Sell => "SELL",
        };
        let order_type = if req.price.is_some() { "LIMIT" } else { "MARKET" };
        let exchange_segment =
            if req.symbol.ends_with("CE") || req.symbol.ends_with("PE") || req.symbol.ends_with("FUT") {
                "NSE_FNO"
            } else {
                "NSE_EQ"
            };
        let product_type = if exchange_segment == "NSE_FNO" { "MARGIN" } else { "CNC" };

        let payload = DhanOrderPayload {
            dhan_client_id: &self.client_id,
            transaction_type,
            exchange_segment,
            product_type,
            order_type,
            validity: "DAY",
            security_id: &req.symbol,
            quantity: req.qty as i64,
            price: req.price,
            correlation_id: req.client_order_id.as_deref(),
        };

        let resp = self
            .client
            .post(&url)
            .headers(self.headers())
            .json(&payload)
            .send()
            .await
            .map_err(|e| BrokerError::Network(format!("DhanHQ network error: {e}")))?;

        let status = resp.status();
        let body = resp
            .text()
            .await
            .map_err(|e| BrokerError::Network(format!("Failed to read DhanHQ response: {e}")))?;

        if !status.is_success() {
            return Err(BrokerError::OrderRejected(format!(
                "DhanHQ order rejected (status {status}): {body}"
            )));
        }

        let val: serde_json::Value = serde_json::from_str(&body)
            .map_err(|e| BrokerError::MalformedResponse(format!("Invalid DhanHQ JSON: {e}")))?;
        let parsed: DhanOrderResp = serde_json::from_value(val.clone())
            .unwrap_or(DhanOrderResp { order_id: None, order_status: None });

        Ok(VenueOrderResponse {
            venue_order_id: parsed.order_id.unwrap_or_default(),
            client_order_id: req.client_order_id.clone().unwrap_or_default(),
            status: parsed.order_status.unwrap_or_else(|| "TRANSIT".to_string()),
            filled_qty: 0.0,
            avg_fill_price: req.price.unwrap_or(0.0),
            raw_response: val,
        })
    }

    /// Cancels an order via DhanHQ v2 (`DELETE /orders/{orderId}`).
    pub async fn cancel_order(&self, venue_order_id: &str) -> Result<CancelOrderResponse, BrokerError> {
        let url = format!("{}/orders/{}", self.base_url, venue_order_id);
        let resp = self
            .client
            .delete(&url)
            .headers(self.headers())
            .send()
            .await
            .map_err(|e| BrokerError::Network(format!("DhanHQ network error: {e}")))?;

        if !resp.status().is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(BrokerError::OrderRejected(format!("Failed to cancel DhanHQ order: {body}")));
        }

        Ok(CancelOrderResponse {
            venue_order_id: venue_order_id.to_string(),
            status: "CANCELLED".to_string(),
        })
    }

    /// Fetches open positions via DhanHQ v2 (`GET /positions`).
    pub async fn get_positions(&self) -> Result<Vec<VenuePosition>, BrokerError> {
        let url = format!("{}/positions", self.base_url);
        let resp = self
            .client
            .get(&url)
            .headers(self.headers())
            .send()
            .await
            .map_err(|e| BrokerError::Network(format!("DhanHQ network error: {e}")))?;

        let val: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| BrokerError::MalformedResponse(format!("Invalid DhanHQ JSON: {e}")))?;

        let arr = val.as_array().ok_or_else(|| {
            BrokerError::MalformedResponse("Expected JSON array in DhanHQ positions".to_string())
        })?;

        let mut positions = Vec::new();
        for p in arr {
            let sym = p["tradingSymbol"].as_str().unwrap_or("").to_string();
            let qty = p["netQty"].as_f64().unwrap_or(0.0);
            if qty.abs() < 1e-8 {
                continue;
            }
            let entry_price = p["buyAvg"].as_f64().unwrap_or(0.0);
            let mark_price = p["ltp"].as_f64().unwrap_or(entry_price);
            let pnl = p["unrealizedProfit"].as_f64().unwrap_or(0.0);

            positions.push(VenuePosition {
                symbol: sym,
                qty,
                entry_price,
                mark_price,
                unrealized_pnl: pnl,
                initial_margin: 0.0,
                maintenance_margin: 0.0,
            });
        }

        Ok(positions)
    }

    /// Fetches fund limits via DhanHQ v2 (`GET /fundlimit`).
    pub async fn get_account_summary(&self) -> Result<VenueAccountSummary, BrokerError> {
        let url = format!("{}/fundlimit", self.base_url);
        let resp = self
            .client
            .get(&url)
            .headers(self.headers())
            .send()
            .await
            .map_err(|e| BrokerError::Network(format!("DhanHQ network error: {e}")))?;

        let val: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| BrokerError::MalformedResponse(format!("Invalid DhanHQ JSON: {e}")))?;

        let available =
            val["availabelBalance"].as_f64().or_else(|| val["availableBalance"].as_f64()).unwrap_or(0.0);
        let utilized = val["utilizedAmount"].as_f64().unwrap_or(0.0);
        let equity = available + utilized;

        Ok(VenueAccountSummary {
            equity,
            available_cash: available,
            initial_margin: utilized,
            maintenance_margin: utilized * 0.8,
            unrealized_pnl: 0.0,
            currency: "INR".to_string(),
        })
    }
}
