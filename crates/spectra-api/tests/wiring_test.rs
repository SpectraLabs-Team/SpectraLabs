//! Integration tests for wiring WASM sandbox, M2 custom code, M39 formula alerts, and input limits (M32).

use spectra_api::input_limits::{
    validate_parquet_dimensions, validate_zip_archive, ParquetLimits, SafeRegex, ZipLimits,
};
use spectra_api::kill_switch::KillSwitch;
use spectra_api::sandbox::{SandboxConfig, WasmSandbox};
use spectra_core::{Bar, InstrumentId, Price, Qty};
use spectra_research::alerts::{AlertCondition, AlertDefinition, AlertManager, TriggerFrequency};
use std::time::Duration;

fn make_bar(ts_ns: i64, close: f64) -> Bar {
    Bar::new(
        ts_ns,
        InstrumentId::default(),
        Price::from_f64(close).unwrap(),
        Price::from_f64(close + 2.0).unwrap(),
        Price::from_f64(close - 1.0).unwrap(),
        Price::from_f64(close).unwrap(),
        Qty::from_f64(1000.0).unwrap(),
    )
}

#[test]
fn test_m39_formula_alert_respects_kill_switch() {
    let ks = KillSwitch::new();
    let sandbox = WasmSandbox::new(SandboxConfig::default(), ks.clone());
    let mut mgr = AlertManager::with_evaluator(sandbox.formula_evaluator());

    let def = AlertDefinition {
        id: "alert-formula-1".into(),
        name: "Close above 100".into(),
        condition: AlertCondition::Formula { symbol: "AAPL".into(), formula: "Close > 100".into() },
        frequency: TriggerFrequency::Repeating { min_interval_ns: 0 },
        created_ts_ns: 1_000_000,
        active: true,
        last_triggered_ts_ns: None,
    };
    mgr.add_alert(def);

    let bars = vec![make_bar(1_000_000, 108.0)];

    // 1. Normal state: formula alert evaluates and fires
    let events = mgr.evaluate_market(2_000_000, &[("AAPL", &bars)]);
    assert_eq!(events.len(), 1, "alert should trigger under normal state");
    assert_eq!(events[0].alert_id, "alert-formula-1");

    // 2. Kill switch active: formula alert evaluation is immediately suppressed via sandbox
    ks.toggle_all(true, Some("Emergency alert freeze".into()), Some("admin".into()));
    let events_suppressed = mgr.evaluate_market(3_000_000, &[("AAPL", &bars)]);
    assert!(events_suppressed.is_empty(), "formula alerts must be suppressed when kill switch is active");

    // 3. Kill switch turned back off: alert evaluation resumes
    ks.toggle_all(false, None, Some("admin".into()));
    let events_resumed = mgr.evaluate_market(4_000_000, &[("AAPL", &bars)]);
    assert_eq!(events_resumed.len(), 1, "alert evaluation resumes after kill switch release");
}

#[test]
fn test_m2_strategy_runs_through_wasm_sandbox() {
    let ks = KillSwitch::new();
    let sandbox = WasmSandbox::new(SandboxConfig::default(), ks.clone());
    let code = r"
param period: int = 10;
on_bar {
    let s = sma(close, period);
    if close > s {
        market_buy(1.0);
    }
}
";
    let program = spectra_engine::dsl::parse_and_validate(code).expect("valid dsl");
    let overrides = std::collections::HashMap::new();

    // 1. Normal state: strategy builds through sandbox
    let res = sandbox.sandboxed_dsl_strategy(program.clone(), &overrides);
    assert!(res.is_ok(), "sandboxed strategy should build cleanly");

    // 2. Kill switch active: strategy build is refused
    ks.toggle_all(true, Some("Emergency strategy freeze".into()), Some("admin".into()));
    let res_killed = sandbox.sandboxed_dsl_strategy(program, &overrides);
    assert!(matches!(res_killed, Err(spectra_api::sandbox::SandboxError::KillSwitchActive)));
}

#[test]
fn test_m39_sandboxed_formula_evaluation() {
    let ks = KillSwitch::new();
    let config =
        SandboxConfig { timeout: Duration::from_millis(500), max_fuel: 10_000, ..SandboxConfig::default() };
    let sandbox = WasmSandbox::new(config, ks.clone());

    let bars = vec![make_bar(1_000, 11.0), make_bar(2_000, 14.0)];

    // Evaluate formula inside sandbox
    let res = sandbox.evaluate_sandboxed_formula("Close * 2.0", &bars, 1_000);
    assert!(res.is_ok());
    let values = res.unwrap();
    assert_eq!(values.len(), 2);
    assert_eq!(values[1], Some(28.0));

    // When kill switch is active, sandboxed formula execution refuses to run
    ks.toggle_all(true, Some("Emergency formula freeze".into()), Some("admin".into()));
    let res_killed = sandbox.evaluate_sandboxed_formula("Close * 2.0", &bars, 1_000);
    assert!(matches!(res_killed, Err(spectra_api::sandbox::SandboxError::KillSwitchActive)));
}

#[test]
fn test_m2_kill_switch_cuts_off_user_code() {
    let ks = KillSwitch::new();
    assert!(!ks.user_code_disabled());

    // Toggle kill switch to disable user code
    ks.toggle_all(true, Some("Incident drill".into()), Some("security-ops".into()));
    assert!(ks.user_code_disabled());

    // Verify metadata was recorded
    let meta = ks.status();
    assert!(meta.user_code_disabled);
    assert!(meta.webhooks_disabled);
    assert_eq!(meta.reason.as_deref(), Some("Incident drill"));
    assert_eq!(meta.updated_by.as_deref(), Some("security-ops"));
}

#[test]
fn test_parquet_input_limits_enforced() {
    let limits = ParquetLimits { max_rows: 5_000, max_columns: 20 };

    // Valid dimensions
    assert!(validate_parquet_dimensions(1_000, 10, &limits).is_ok());

    // Row overflow
    assert!(matches!(
        validate_parquet_dimensions(10_000, 10, &limits),
        Err(spectra_api::input_limits::InputLimitError::ParquetTooManyRows { rows: 10_000, limit: 5_000 })
    ));

    // Column overflow
    assert!(matches!(
        validate_parquet_dimensions(1_000, 50, &limits),
        Err(spectra_api::input_limits::InputLimitError::ParquetTooManyColumns { cols: 50, limit: 20 })
    ));
}

#[test]
fn test_zip_bomb_limits_enforced() {
    let limits = ZipLimits { max_uncompressed_bytes: 100_000, max_compression_ratio: 10, max_entries: 5 };

    // Synthesize a minimal valid zip archive central directory
    let mut zip = Vec::new();
    // Local file header (PK\x03\x04)
    zip.extend_from_slice(&[0x50, 0x4b, 0x03, 0x04]);
    zip.extend_from_slice(&[0u8; 26]); // dummy local header fields

    // Compressed data payload (10 bytes)
    zip.extend_from_slice(&[0x42; 10]);

    // Central directory header (PK\x01\x02)
    let cd_offset = zip.len() as u32;
    zip.extend_from_slice(&[0x50, 0x4b, 0x01, 0x02]);
    zip.extend_from_slice(&[0u8; 16]); // flags, method, time, crc
    zip.extend_from_slice(&10u32.to_le_bytes()); // compressed size: 10 bytes (offset 20..24)
    zip.extend_from_slice(&50_000u32.to_le_bytes()); // uncompressed size: 50,000 bytes (offset 24..28)
    zip.extend_from_slice(&4u16.to_le_bytes()); // filename len: 4 ("test") (offset 28..30)
    zip.extend_from_slice(&[0u8; 12]); // extra len, comment len, disk, attrs, offset (offset 30..42)
    zip.extend_from_slice(&[0u8; 4]); // relative offset of local header (offset 42..46)
    zip.extend_from_slice(b"test");
    let cd_size = (zip.len() as u32) - cd_offset;

    // End of Central Directory (PK\x05\x06)
    zip.extend_from_slice(&[0x50, 0x4b, 0x05, 0x06]);
    zip.extend_from_slice(&[0u8; 4]); // disk numbers
    zip.extend_from_slice(&1u16.to_le_bytes()); // entries on this disk
    zip.extend_from_slice(&1u16.to_le_bytes()); // total entries: 1
    zip.extend_from_slice(&cd_size.to_le_bytes()); // CD size
    zip.extend_from_slice(&cd_offset.to_le_bytes()); // CD offset
    zip.extend_from_slice(&[0u8; 2]); // comment length: 0

    let res = validate_zip_archive(&zip, &limits);
    assert!(
        matches!(res, Err(spectra_api::input_limits::InputLimitError::ZipBombRatioExceeded { .. })),
        "expected zip bomb ratio rejection, got: {res:?}"
    );
}

#[tokio::test]
async fn test_safe_regex_budget_prevents_hang() {
    let budget = Duration::from_millis(50);
    let safe_re = SafeRegex::new(r"^[A-Z0-9_\-]+$", budget).expect("valid regex");

    assert_eq!(safe_re.is_match("VALID_SYMBOL_123").await, Ok(true));
    assert_eq!(safe_re.is_match("invalid symbol!").await, Ok(false));
}
