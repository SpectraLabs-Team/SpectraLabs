//! Webhook delivery through the SSRF guard (M32 Task 2, unblocking M27).
//!
//! Delivers outbound webhook notifications with:
//! - Strict SSRF validation through [`OutboundClient`]
//! - HTTPS only enforcement
//! - Refusal of private/internal networks with audit logging
//! - HMAC-SHA256 signature (`X-Spectra-Signature: sha256=<hex>`)
//! - Event typing and timestamp headers

use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use reqwest::Method;
use ring::hmac;
use serde::{Deserialize, Serialize};

use crate::outbound::{OutboundClient, OutboundContext, OutboundError};

/// Delivery result of a webhook notification.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookDeliveryResult {
    pub status_code: u16,
    pub destination_url: String,
    pub event_type: String,
    pub duration_ms: u128,
}

/// Errors occurring during webhook delivery.
#[derive(Debug, Clone)]
pub enum WebhookError {
    Outbound(OutboundError),
    Serialization(String),
}

impl fmt::Display for WebhookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Outbound(e) => write!(f, "webhook delivery failed: {e}"),
            Self::Serialization(e) => write!(f, "failed to serialize webhook payload: {e}"),
        }
    }
}

impl std::error::Error for WebhookError {}

impl From<OutboundError> for WebhookError {
    fn from(err: OutboundError) -> Self {
        Self::Outbound(err)
    }
}

/// Computes an HMAC-SHA256 signature for a webhook payload.
#[must_use]
pub fn compute_signature(secret: &str, payload_bytes: &[u8]) -> String {
    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    let tag = hmac::sign(&key, payload_bytes);
    let mut hex = String::with_capacity(tag.as_ref().len() * 2);
    for b in tag.as_ref() {
        hex.push_str(&format!("{b:02x}"));
    }
    hex
}

/// Delivers a webhook event through the safe outbound client.
pub async fn deliver_webhook(
    client: &OutboundClient,
    destination_url: &str,
    event_type: &str,
    payload: &serde_json::Value,
    secret: Option<&str>,
    ctx: &OutboundContext,
) -> Result<WebhookDeliveryResult, WebhookError> {
    let body_bytes = serde_json::to_vec(payload).map_err(|e| WebhookError::Serialization(e.to_string()))?;

    let now_ms = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis().to_string();

    let mut headers = HeaderMap::new();
    headers.insert(HeaderName::from_static("content-type"), HeaderValue::from_static("application/json"));
    if let Ok(v) = HeaderValue::from_str(event_type) {
        headers.insert(HeaderName::from_static("x-spectra-event"), v);
    }
    if let Ok(v) = HeaderValue::from_str(&now_ms) {
        headers.insert(HeaderName::from_static("x-spectra-timestamp"), v);
    }

    if let Some(sec) = secret {
        let sig = compute_signature(sec, &body_bytes);
        if let Ok(v) = HeaderValue::from_str(&format!("sha256={sig}")) {
            headers.insert(HeaderName::from_static("x-spectra-signature"), v);
        }
    }

    let started = std::time::Instant::now();
    let (status, _, _) =
        client.execute(Method::POST, destination_url, headers, Some(body_bytes), ctx).await?;

    Ok(WebhookDeliveryResult {
        status_code: status.as_u16(),
        destination_url: destination_url.to_string(),
        event_type: event_type.to_string(),
        duration_ms: started.elapsed().as_millis(),
    })
}
