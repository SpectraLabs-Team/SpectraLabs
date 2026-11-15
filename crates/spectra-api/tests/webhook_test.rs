//! Webhook Delivery and Outbound Client Tests (M32 Tasks 2 & 3).

use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde_json::json;
use spectra_api::kill_switch::KillSwitch;
use spectra_api::outbound::{OutboundClient, OutboundContext, OutboundError};
use spectra_api::ssrf::{BlockReason, SsrfError};
use spectra_api::webhook::{compute_signature, deliver_webhook, WebhookError};

#[test]
fn test_webhook_hmac_signature() {
    let secret = "topsecretkey123";
    let payload = b"{\"event\":\"backtest.completed\",\"run_id\":\"12345\"}";
    let signature = compute_signature(secret, payload);

    assert_eq!(signature.len(), 64, "HMAC-SHA256 hex string should be 64 characters");

    // Same secret and payload must yield identical signature
    let sig2 = compute_signature(secret, payload);
    assert_eq!(signature, sig2);

    // Different secret must yield different signature
    let sig3 = compute_signature("othersecret", payload);
    assert_ne!(signature, sig3);
}

#[tokio::test]
async fn test_webhook_delivery_to_private_address_refused() {
    let ks = KillSwitch::new();
    let client = OutboundClient::new(ks).unwrap();
    let ctx = OutboundContext::new("webhook_test").with_user("user_42").with_job("job_99");

    let payload = json!({
        "status": "failed",
        "error": "out_of_memory"
    });

    // Attempting delivery to loopback address must be refused
    let res = deliver_webhook(
        &client,
        "https://127.0.0.1:8443/events",
        "test.alert",
        &payload,
        Some("secret"),
        &ctx,
    )
    .await;

    match res {
        Err(WebhookError::Outbound(OutboundError::Ssrf(SsrfError::BlockedIp(ip, reason)))) => {
            assert!(ip.is_loopback());
            assert_eq!(reason, BlockReason::Loopback);
        }
        other => panic!("Expected BlockedIp(Loopback) error, got {other:?}"),
    }

    // Attempting delivery to cloud metadata service must be refused
    let res_meta =
        deliver_webhook(&client, "https://169.254.169.254/events", "test.alert", &payload, None, &ctx).await;
    match res_meta {
        Err(WebhookError::Outbound(OutboundError::Ssrf(SsrfError::BlockedIp(_, reason)))) => {
            assert_eq!(reason, BlockReason::CloudMetadata);
        }
        other => panic!("Expected BlockedIp(CloudMetadata) error, got {other:?}"),
    }

    // Attempting delivery to RFC 1918 private IP must be refused
    let res_priv =
        deliver_webhook(&client, "https://10.0.0.1/events", "test.alert", &payload, None, &ctx).await;
    match res_priv {
        Err(WebhookError::Outbound(OutboundError::Ssrf(SsrfError::BlockedIp(_, reason)))) => {
            assert_eq!(reason, BlockReason::PrivateNetwork);
        }
        other => panic!("Expected BlockedIp(PrivateNetwork) error, got {other:?}"),
    }
}

#[tokio::test]
async fn test_webhook_delivery_insecure_http_refused() {
    let ks = KillSwitch::new();
    let client = OutboundClient::new(ks).unwrap();
    let ctx = OutboundContext::new("webhook_test");

    let payload = json!({"alert": "high_drawdown"});
    let res = deliver_webhook(&client, "http://example.com/events", "test.alert", &payload, None, &ctx).await;

    match res {
        Err(WebhookError::Outbound(OutboundError::Ssrf(SsrfError::InsecureScheme(scheme)))) => {
            assert_eq!(scheme, "http");
        }
        other => panic!("Expected InsecureScheme error, got {other:?}"),
    }
}

#[test]
fn test_secret_scrubbing_headers() {
    let mut headers = HeaderMap::new();
    headers.insert(
        HeaderName::from_static("authorization"),
        HeaderValue::from_static("Bearer super_secret_jwt"),
    );
    headers.insert(HeaderName::from_static("x-api-key"), HeaderValue::from_static("secret_api_key_xyz"));
    headers.insert(HeaderName::from_static("cookie"), HeaderValue::from_static("session=123456789"));
    headers.insert(HeaderName::from_static("content-type"), HeaderValue::from_static("application/json"));
    headers.insert(HeaderName::from_static("user-agent"), HeaderValue::from_static("SpectraLabs-Engine/1.0"));

    let scrubbed = OutboundClient::scrub_headers(&headers);
    let map: std::collections::HashMap<String, String> = scrubbed.into_iter().collect();

    assert_eq!(map.get("authorization").map(String::as_str), Some("[REDACTED]"));
    assert_eq!(map.get("x-api-key").map(String::as_str), Some("[REDACTED]"));
    assert_eq!(map.get("cookie").map(String::as_str), Some("[REDACTED]"));
    assert_eq!(map.get("content-type").map(String::as_str), Some("application/json"));
    assert_eq!(map.get("user-agent").map(String::as_str), Some("SpectraLabs-Engine/1.0"));
}

#[test]
fn test_secret_scrubbing_url() {
    let url = "https://api.vendor.com/v1/notify?token=super_secret_token&user=john&api_key=secretkey123&signature=abc123xyz";
    let scrubbed = OutboundClient::scrub_url(url);

    assert!(!scrubbed.contains("super_secret_token"), "Token was not scrubbed: {scrubbed}");
    assert!(!scrubbed.contains("secretkey123"), "api_key was not scrubbed: {scrubbed}");
    assert!(!scrubbed.contains("abc123xyz"), "signature was not scrubbed: {scrubbed}");
    assert!(scrubbed.contains("user=john"), "Non-secret parameter was removed: {scrubbed}");
}
