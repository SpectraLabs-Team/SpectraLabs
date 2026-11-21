//! M41: Scheduled EOD formula scanner daemon and alert rules tests.

use chrono::Utc;
use spectra_api::kill_switch::KillSwitch;
use spectra_api::sandbox::{SandboxConfig, WasmSandbox};
use spectra_api::scanner_daemon::{dry_run_rule, evaluate_eod_alerts};
use spectra_core::{Bar, Price, Qty};
use spectra_db::alerts::{self, Channel, NewAlertRule};
use spectra_db::{connect, migrate, PgPool, PoolConfig};
use std::collections::HashMap;
use uuid::Uuid;

static QUEUE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

async fn pool() -> Option<PgPool> {
    let url = std::env::var("DATABASE_URL").ok()?;
    let pool = connect(&PoolConfig::new(url)).await.expect("DATABASE_URL is set but database unreachable");
    migrate(&pool).await.expect("migrations");
    Some(pool)
}

async fn test_user(pool: &PgPool) -> (Uuid, Uuid) {
    let ws = spectra_db::new_id();
    let user = spectra_db::new_id();
    spectra_db::identity::ensure_identity(pool, Some(user), ws).await.unwrap();
    (user, ws)
}

fn sample_bars(close_prices: &[f64]) -> Vec<Bar> {
    let mut bars = Vec::new();
    let now_ns = Utc::now().timestamp_nanos_opt().unwrap_or(0);
    let day_ns = 86_400_000_000_000_i64;

    for (i, &c) in close_prices.iter().enumerate() {
        let ts = now_ns - (close_prices.len() - i) as i64 * day_ns;
        bars.push(Bar::new(
            ts,
            0,
            Price::from_f64(c - 5.0).unwrap_or(Price::ZERO),
            Price::from_f64(c + 10.0).unwrap_or(Price::ZERO),
            Price::from_f64(c - 10.0).unwrap_or(Price::ZERO),
            Price::from_f64(c).unwrap_or(Price::ZERO),
            Qty::from_f64(100_000.0).unwrap_or(Qty::ZERO),
        ));
    }
    bars
}

#[test]
fn test_pure_formula_dry_run_satisfied() {
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let bars = sample_bars(&[100.0, 105.0, 110.0, 120.0]);

    let rule = NewAlertRule {
        user_id: spectra_db::new_id(),
        workspace_id: None,
        name: "Breakout Alert".to_string(),
        condition_type: "formula".to_string(),
        symbol: Some("INFY".to_string()),
        formula: Some("CLOSE > 115.0".to_string()),
        screen_id: None,
        target_price: None,
        baseline_price: None,
        pct_threshold: None,
        frequency: None,
        min_interval_seconds: None,
    };

    let result = dry_run_rule(&rule, &bars, &sandbox).expect("dry run success");
    assert!(result.satisfied);
    assert_eq!(result.evaluated_bars_count, 4);
    assert!(result.latest_price.unwrap() >= 120.0);
}

#[test]
fn test_pure_formula_dry_run_not_satisfied() {
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let bars = sample_bars(&[100.0, 105.0, 110.0, 112.0]);

    let rule = NewAlertRule {
        user_id: spectra_db::new_id(),
        workspace_id: None,
        name: "Breakout Alert".to_string(),
        condition_type: "formula".to_string(),
        symbol: Some("INFY".to_string()),
        formula: Some("CLOSE > 115.0".to_string()),
        screen_id: None,
        target_price: None,
        baseline_price: None,
        pct_threshold: None,
        frequency: None,
        min_interval_seconds: None,
    };

    let result = dry_run_rule(&rule, &bars, &sandbox).expect("dry run success");
    assert!(!result.satisfied);
}

#[test]
fn test_pure_price_threshold_dry_run() {
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let bars = sample_bars(&[2400.0, 2450.0, 2520.0]);

    let rule_above = NewAlertRule {
        user_id: spectra_db::new_id(),
        workspace_id: None,
        name: "Crossing 2500".to_string(),
        condition_type: "price_above".to_string(),
        symbol: Some("RELIANCE".to_string()),
        formula: None,
        screen_id: None,
        target_price: Some(2500.0),
        baseline_price: None,
        pct_threshold: None,
        frequency: None,
        min_interval_seconds: None,
    };

    let res = dry_run_rule(&rule_above, &bars, &sandbox).expect("dry run success");
    assert!(res.satisfied);

    let rule_below = NewAlertRule {
        user_id: spectra_db::new_id(),
        workspace_id: None,
        name: "Below 2400".to_string(),
        condition_type: "price_below".to_string(),
        symbol: Some("RELIANCE".to_string()),
        formula: None,
        screen_id: None,
        target_price: Some(2400.0),
        baseline_price: None,
        pct_threshold: None,
        frequency: None,
        min_interval_seconds: None,
    };

    let res_below = dry_run_rule(&rule_below, &bars, &sandbox).expect("dry run success");
    assert!(!res_below.satisfied);
}

#[test]
fn test_pure_percent_move_dry_run() {
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let bars = sample_bars(&[100.0, 105.0, 110.0]); // +10% from 100

    let rule = NewAlertRule {
        user_id: spectra_db::new_id(),
        workspace_id: None,
        name: "Move 5%".to_string(),
        condition_type: "percent_move".to_string(),
        symbol: Some("TCS".to_string()),
        formula: None,
        screen_id: None,
        target_price: None,
        baseline_price: Some(100.0),
        pct_threshold: Some(0.05),
        frequency: None,
        min_interval_seconds: None,
    };

    let res = dry_run_rule(&rule, &bars, &sandbox).expect("dry run success");
    assert!(res.satisfied);
}

#[tokio::test]
async fn test_database_alert_rules_crud_and_scanner_execution() {
    let Some(pool) = pool().await else { return };
    let _turn = QUEUE.lock().await;
    let (user_id, ws) = test_user(&pool).await;

    // Enable in_app alerts for user
    alerts::set_channel_enabled(&pool, user_id, Channel::InApp, true).await.unwrap();

    // 1. Create a formula alert rule
    let rule_input = NewAlertRule {
        user_id,
        workspace_id: Some(ws),
        name: "RSI Bullish Cross".to_string(),
        condition_type: "formula".to_string(),
        symbol: Some("TCS".to_string()),
        formula: Some("CLOSE > 3000.0".to_string()),
        screen_id: None,
        target_price: None,
        baseline_price: None,
        pct_threshold: None,
        frequency: Some("once_only".to_string()),
        min_interval_seconds: Some(86400),
    };

    let created = alerts::create_alert_rule(&pool, &rule_input).await.expect("create rule");
    assert_eq!(created.name, "RSI Bullish Cross");
    assert!(created.active);
    assert_eq!(created.frequency, "once_only");

    // 2. Fetch by ID
    let fetched = alerts::get_alert_rule(&pool, created.id, user_id).await.expect("get rule").expect("found");
    assert_eq!(fetched.id, created.id);

    // 3. List rules
    let rules = alerts::list_alert_rules(&pool, user_id, Some(ws), false).await.expect("list rules");
    assert!(rules.iter().any(|r| r.id == created.id));

    // 4. Run EOD scanner with simulated closing bars
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let mut market_data = HashMap::new();
    market_data.insert("TCS".to_string(), sample_bars(&[2900.0, 2950.0, 3100.0])); // Latest close 3100 > 3000

    let as_of = Utc::now();
    let triggered = evaluate_eod_alerts(&pool, &sandbox, &market_data, as_of).await.expect("evaluate EOD");
    assert!(triggered.contains(&created.id));

    // 5. Verify once_only alert is now deactivated
    let post_scan = alerts::get_alert_rule(&pool, created.id, user_id).await.unwrap().unwrap();
    assert!(!post_scan.active);
    assert_eq!(post_scan.trigger_count, 1);
    assert!(post_scan.last_triggered_at.is_some());

    // 6. Verify alert event was enqueued in in-app inbox
    let (inbox_items, total) =
        alerts::get_inbox_notifications(&pool, user_id, false, None, 10, 0).await.unwrap();
    assert!(total >= 1);
    assert!(inbox_items.iter().any(|i| i.title.contains("RSI Bullish Cross")));

    // 7. Verify deduplication: running scanner again on same date will not re-enqueue
    let triggered_again =
        evaluate_eod_alerts(&pool, &sandbox, &market_data, as_of).await.expect("evaluate EOD again");
    assert!(!triggered_again.contains(&created.id));

    // 8. Delete rule
    let deleted = alerts::delete_alert_rule(&pool, created.id, user_id).await.expect("delete");
    assert!(deleted);
    let after_delete = alerts::get_alert_rule(&pool, created.id, user_id).await.unwrap();
    assert!(after_delete.is_none());
}
