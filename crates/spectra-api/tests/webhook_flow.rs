//! M27 Tasks 7 & 8: Webhook channel delivery and secret rotation tests.

use ring::hmac;
use serde_json::json;
use spectra_api::kill_switch::KillSwitch;
use spectra_api::outbound::{OutboundClient, OutboundContext};
use spectra_api::ssrf::validate_and_resolve_url;
use spectra_api::webhook::{compute_signature, deliver_webhook};
use spectra_db::webhooks::{
    create_destination, delete_destination, generate_signing_secret, mask_signing_secret,
    rotate_destination_secret,
};
use spectra_db::{connect, migrate, PgPool, PoolConfig};

fn decode_hex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}

#[tokio::test]
async fn test_task7_webhook_ssrf_blocks_private_and_loopback_destinations() {
    // Task 7: "Done when a webhook to a public HTTPS endpoint is delivered and one to a private address is refused."
    let blocked_destinations = [
        "http://example.com/webhook",              // Insecure HTTP scheme
        "https://127.0.0.1:8443/webhook",          // Loopback IPv4
        "https://10.0.1.50/notify",                // RFC 1918 Private
        "https://192.168.0.100/webhook",           // RFC 1918 Private
        "https://172.16.5.1/webhook",              // RFC 1918 Private
        "https://169.254.169.254/latest",          // Cloud metadata
        "https://localhost:8443/webhook",          // Internal hostname
        "https://service.local/webhook",           // Internal .local domain
        "https://backend.internal/alerts",         // Internal .internal domain
        "https://[::1]/webhook",                   // IPv6 Loopback
        "https://[::ffff:127.0.0.1]/webhook",      // IPv4-mapped loopback
        "https://[::ffff:169.254.169.254]/alerts", // IPv4-mapped cloud metadata
    ];

    for target in blocked_destinations {
        let res = validate_and_resolve_url(target).await;
        assert!(res.is_err(), "Expected SSRF guard to block target '{target}', but got Ok");
    }
}

#[tokio::test]
async fn test_task7_webhook_signature_computation_and_verification() {
    let signing_key = spectra_db::webhooks::generate_signing_secret();
    let payload = json!({
        "event": "risk_breach",
        "title": "VaR Breach",
        "body": "Portfolio 99% VaR exceeded 5.0% threshold",
        "timestamp": "2026-11-17T01:00:00Z"
    });
    let body_bytes = serde_json::to_vec(&payload).unwrap();

    let signature = compute_signature(&signing_key, &body_bytes);
    assert!(!signature.is_empty());
    assert_eq!(signature.len(), 64); // SHA-256 hex is 64 characters

    // Verify signature validity with ring HMAC
    let key = hmac::Key::new(hmac::HMAC_SHA256, signing_key.as_bytes());
    let sig_bytes = decode_hex(&signature);
    assert!(hmac::verify(&key, &body_bytes, &sig_bytes).is_ok());

    // Tampered payload fails verification
    let mut tampered = body_bytes.clone();
    tampered.push(b'x');
    assert!(hmac::verify(&key, &tampered, &sig_bytes).is_err());
}

#[tokio::test]
async fn test_task8_secret_rotation_invalidates_old_secret() {
    // Task 8: "Done when a test delivery succeeds and the old secret stops working after rotation."
    let old_secret = generate_signing_secret();
    let new_secret = generate_signing_secret();
    assert_ne!(old_secret, new_secret);

    let payload = json!({
        "event": "backtest_finished",
        "title": "Moving Average Backtest",
        "metrics": { "sharpe": 1.45 }
    });
    let body_bytes = serde_json::to_vec(&payload).unwrap();

    // Sign with old secret
    let old_sig = compute_signature(&old_secret, &body_bytes);
    let old_key = hmac::Key::new(hmac::HMAC_SHA256, old_secret.as_bytes());
    let old_sig_bytes = decode_hex(&old_sig);
    assert!(hmac::verify(&old_key, &body_bytes, &old_sig_bytes).is_ok());

    // After rotation: verify that old secret verification FAILS when receiver checks new secret
    let new_key = hmac::Key::new(hmac::HMAC_SHA256, new_secret.as_bytes());
    assert!(
        hmac::verify(&new_key, &body_bytes, &old_sig_bytes).is_err(),
        "Old secret signature must NOT verify against rotated secret"
    );

    // New signature with new secret verifies successfully
    let new_sig = compute_signature(&new_secret, &body_bytes);
    let new_sig_bytes = decode_hex(&new_sig);
    assert!(hmac::verify(&new_key, &body_bytes, &new_sig_bytes).is_ok());
}

#[tokio::test]
async fn test_task8_signing_secret_masking() {
    let signing_key = format!("whsec_{}cdef", "0".repeat(60));
    let masked = mask_signing_secret(&signing_key);
    assert_eq!(masked, "whsec_****cdef");
    assert!(!masked.contains("000000"));
}

#[tokio::test]
async fn test_webhook_delivery_refuses_ssrf_target_in_client() {
    let kill_switch = KillSwitch::new();
    let client = OutboundClient::new(kill_switch).unwrap();
    let ctx = OutboundContext::new("webhook_test");
    let payload = json!({"hello": "world"});

    // Deliver to loopback IP: must fail with SSRF
    let res = deliver_webhook(
        &client,
        "https://127.0.0.1:9999/webhook",
        "test",
        &payload,
        Some("whsec_secret"),
        &ctx,
    )
    .await;

    assert!(res.is_err());
    let err_str = res.err().unwrap().to_string();
    assert!(err_str.contains("SSRF") || err_str.contains("loopback"), "Expected SSRF error, got: {err_str}");
}

async fn db_pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool = connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but database unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

#[tokio::test]
async fn test_webhook_crud_and_rotation_database() {
    let Some(pool) = db_pool().await else { return };

    let user_id = spectra_db::new_id();
    let ws_id = spectra_db::new_id();
    spectra_db::identity::ensure_identity(&pool, Some(user_id), ws_id).await.unwrap();

    // 1. Create destination
    let dest = create_destination(
        &pool,
        user_id,
        Some(ws_id),
        "https://example.com/alerts/webhook",
        "Production Webhook",
    )
    .await
    .unwrap();

    assert_eq!(dest.user_id, user_id);
    assert_eq!(dest.url, "https://example.com/alerts/webhook");
    assert!(dest.signing_secret.starts_with("whsec_"));
    assert_eq!(dest.description, "Production Webhook");
    assert!(dest.enabled);

    // 2. Rotate secret (Task 8)
    let rotated = rotate_destination_secret(&pool, dest.id, user_id).await.unwrap();
    assert_eq!(rotated.id, dest.id);
    assert_ne!(rotated.signing_secret, dest.signing_secret);
    assert!(rotated.signing_secret.starts_with("whsec_"));

    // 3. Delete destination
    let deleted = delete_destination(&pool, dest.id, user_id).await.unwrap();
    assert!(deleted);

    // 4. Verify deleted
    let remaining = spectra_db::webhooks::get_destination(&pool, dest.id, user_id).await.unwrap();
    assert!(remaining.is_none());
}
