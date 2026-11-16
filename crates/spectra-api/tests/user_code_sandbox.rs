//! M32: user formulas run inside the sandbox's limits (kill switch and fuel), a runaway formula
//! is stopped, and user code has no way to reach the network.

use std::time::{Duration, Instant};

use spectra_api::kill_switch::KillSwitch;
use spectra_api::sandbox::{validate_wasm_bytecode, SandboxConfig, SandboxError, WasmSandbox};
use spectra_core::{Bar, InstrumentId, Price, Qty};
use spectra_research::alerts::{AlertCondition, AlertDefinition, AlertManager, TriggerFrequency};

fn bars(n: usize) -> Vec<Bar> {
    (0..n)
        .map(|i| {
            let close = 100.0 + (i % 97) as f64;
            Bar::new(
                i as i64 * 60_000_000_000,
                InstrumentId::default(),
                Price::from_f64(close).unwrap(),
                Price::from_f64(close + 2.0).unwrap(),
                Price::from_f64(close - 1.0).unwrap(),
                Price::from_f64(close).unwrap(),
                Qty::from_f64(1000.0).unwrap(),
            )
        })
        .collect()
}

fn formula_alert(id: &str, formula: &str) -> AlertDefinition {
    AlertDefinition {
        id: id.into(),
        name: id.into(),
        condition: AlertCondition::Formula { symbol: "AAPL".into(), formula: formula.into() },
        frequency: TriggerFrequency::Repeating { min_interval_ns: 0 },
        created_ts_ns: 0,
        active: true,
        last_triggered_ts_ns: None,
    }
}

/// A runaway formula is refused by the fuel budget instead of running: `Hhv` over a 100,000-bar
/// window on 200,000 bars is 2e10 comparisons, charged for its window it never starts.
#[test]
fn runaway_formula_is_stopped_by_the_sandbox_fuel_budget() {
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let bars = bars(200_000);
    let started = Instant::now();
    for src in ["Hhv(Close, 100000)", "Llv(Close, 100000)", "Mov(Close, 100000, 2)"] {
        let res = sandbox.evaluate_sandboxed_formula(src, &bars, 10_000);
        assert!(matches!(res, Err(SandboxError::FuelExhausted { limit: 10_000, .. })), "{src}: {res:?}");
    }
    assert!(started.elapsed() < Duration::from_secs(5), "took {:?}", started.elapsed());
    assert!(sandbox.evaluate_sandboxed_formula("Hhv(Close, 20)", &bars[..500], 10_000).is_ok());
}

/// Formula alerts evaluated through the sandbox: a normal formula fires, a runaway one does not
/// (and returns at once), and the platform kill switch stops every formula alert.
#[test]
fn formula_alerts_run_through_the_sandbox() {
    let ks = KillSwitch::new();
    let sandbox = WasmSandbox::new(SandboxConfig::default(), ks.clone());
    let mut alerts = AlertManager::with_evaluator(sandbox.formula_evaluator());
    alerts.add_alert(formula_alert("normal", "Close > 100"));
    alerts.add_alert(formula_alert("runaway", "Hhv(Close, 100000) > 0"));
    let bars = bars(200_000);

    let started = Instant::now();
    let fired: Vec<String> =
        alerts.evaluate_market(1, &[("AAPL", &bars)]).into_iter().map(|e| e.alert_id).collect();
    assert_eq!(fired, ["normal"]);
    assert!(started.elapsed() < Duration::from_secs(5), "took {:?}", started.elapsed());

    // The platform switch, not just the manager's own flag, stops them.
    ks.set_granular(false, true, Some("formula incident".into()), Some("admin".into()));
    assert!(alerts.evaluate_market(2, &[("AAPL", &bars)]).is_empty());
    ks.set_granular(false, false, None, Some("admin".into()));
    assert_eq!(alerts.evaluate_market(3, &[("AAPL", &bars)]).len(), 1);
}

/// User code cannot reach the network. Formulas have no I/O functions (an unknown function is
/// refused before evaluation), and WebAssembly that imports any host networking, filesystem or
/// environment function is refused when it is validated.
#[test]
fn user_code_cannot_reach_the_network() {
    let sandbox = WasmSandbox::new(SandboxConfig::default(), KillSwitch::new());
    let bars = bars(10);
    for src in ["Fetch(1)", "Http(1)", "Connect(1)", "Socket(1)", "ReadFile(1)"] {
        let res = sandbox.evaluate_sandboxed_formula(src, &bars, 10_000);
        assert!(
            matches!(&res, Err(SandboxError::CorruptBytecode(msg)) if msg.contains("unknown function")),
            "{src}: {res:?}"
        );
    }

    for (module, field) in [
        ("wasi_snapshot_preview1", "sock_send"),
        ("wasi_snapshot_preview1", "fd_write"),
        ("env", "fetch"),
        ("net", "connect"),
    ] {
        let wasm = wasm_importing(module, field);
        let res = validate_wasm_bytecode(&wasm, &SandboxConfig::default());
        assert!(matches!(res, Err(SandboxError::DisallowedImport { .. })), "{module}::{field}: {res:?}");
    }
}

/// A minimal module whose import section imports one function `module::field`.
fn wasm_importing(module: &str, field: &str) -> Vec<u8> {
    let mut entry = Vec::new();
    entry.push(module.len() as u8);
    entry.extend_from_slice(module.as_bytes());
    entry.push(field.len() as u8);
    entry.extend_from_slice(field.as_bytes());
    entry.extend_from_slice(&[0x00, 0x00]); // a function, of type 0
    let mut section = vec![0x01]; // one import
    section.extend_from_slice(&entry);
    let mut wasm = b"\0asm".to_vec();
    wasm.extend_from_slice(&1u32.to_le_bytes());
    wasm.push(0x02); // import section
    wasm.push(section.len() as u8);
    wasm.extend_from_slice(&section);
    wasm
}
