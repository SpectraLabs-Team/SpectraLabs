//! Kill Switch Unit and Integration Tests (M32 Task 4).

use reqwest::header::HeaderMap;
use reqwest::Method;
use spectra_api::kill_switch::KillSwitch;
use spectra_api::outbound::{OutboundClient, OutboundContext, OutboundError};
use std::time::Instant;

#[test]
fn test_kill_switch_initial_state() {
    let ks = KillSwitch::new();
    assert!(!ks.webhooks_disabled());
    assert!(!ks.user_code_disabled());
    assert!(!ks.is_active());

    let status = ks.status();
    assert!(!status.webhooks_disabled);
    assert!(!status.user_code_disabled);
    assert!(status.reason.is_none());
    assert!(status.updated_by.is_none());
}

#[test]
fn test_kill_switch_toggle_all_latency() {
    let ks = KillSwitch::new();

    // Verify sub-millisecond atomic toggle and check (Task 4: stops within one request cycle)
    let start = Instant::now();
    ks.toggle_all(true, Some("Emergency security incident".to_string()), Some("admin_1".to_string()));
    let elapsed = start.elapsed();

    assert!(elapsed.as_millis() < 5, "Kill switch toggle must complete within sub-milliseconds");
    assert!(ks.webhooks_disabled());
    assert!(ks.user_code_disabled());
    assert!(ks.is_active());

    let status = ks.status();
    assert!(status.webhooks_disabled);
    assert!(status.user_code_disabled);
    assert_eq!(status.reason.as_deref(), Some("Emergency security incident"));
    assert_eq!(status.updated_by.as_deref(), Some("admin_1"));
    assert!(status.updated_at.is_some());

    // Restore
    ks.toggle_all(false, Some("Incident resolved".to_string()), Some("admin_1".to_string()));
    assert!(!ks.webhooks_disabled());
    assert!(!ks.user_code_disabled());
    assert!(!ks.is_active());
}

#[test]
fn test_kill_switch_granular_control() {
    let ks = KillSwitch::new();

    // Disable only user code
    ks.set_granular(false, true, Some("DSL engine upgrade".to_string()), Some("admin_2".to_string()));
    assert!(!ks.webhooks_disabled());
    assert!(ks.user_code_disabled());
    assert!(ks.is_active());

    // Disable only webhooks
    ks.set_granular(true, false, Some("SSRF investigation".to_string()), Some("admin_2".to_string()));
    assert!(ks.webhooks_disabled());
    assert!(!ks.user_code_disabled());
    assert!(ks.is_active());
}

#[tokio::test]
async fn test_outbound_client_stops_immediately_on_kill_switch() {
    let ks = KillSwitch::new();
    let client = OutboundClient::new(ks.clone()).expect("outbound client build");

    let ctx = OutboundContext::new("webhook_test").with_user("user_123");

    // Enable kill switch
    ks.toggle_all(true, Some("Testing cutoff".to_string()), Some("admin".to_string()));

    let res = client.execute(Method::POST, "https://example.com/webhook", HeaderMap::new(), None, &ctx).await;

    match res {
        Err(OutboundError::KillSwitchActive) => {
            // Expected immediate cutoff
        }
        other => panic!("Expected OutboundError::KillSwitchActive, got {other:?}"),
    }
}
