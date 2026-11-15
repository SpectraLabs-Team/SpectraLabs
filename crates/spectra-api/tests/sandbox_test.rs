//! WASM Sandbox Tests for Untrusted User Code (M32 Tasks 9 & 10).

use spectra_api::kill_switch::KillSwitch;
use spectra_api::sandbox::{validate_wasm_bytecode, SandboxConfig, SandboxError, WasmSandbox};
use std::time::Duration;

/// Helper to generate a minimal valid WASM binary with an optional import section.
fn make_wasm(
    import_module: Option<&str>,
    import_field: Option<&str>,
    max_memory_pages: Option<u32>,
) -> Vec<u8> {
    let mut bytes = Vec::new();
    // Magic: \0asm
    bytes.extend_from_slice(b"\0asm");
    // Version: 1
    bytes.extend_from_slice(&1u32.to_le_bytes());

    // Import section (id = 2) if requested
    if let (Some(m), Some(f)) = (import_module, import_field) {
        let mut import_data = Vec::new();
        import_data.push(1); // 1 import
        import_data.push(m.len() as u8);
        import_data.extend_from_slice(m.as_bytes());
        import_data.push(f.len() as u8);
        import_data.extend_from_slice(f.as_bytes());
        import_data.push(0); // function import
        import_data.push(0); // type index 0

        bytes.push(2); // section id 2
        bytes.push(import_data.len() as u8); // section size
        bytes.extend_from_slice(&import_data);
    }

    // Memory section (id = 5) if requested
    if let Some(max_pages) = max_memory_pages {
        let mut mem_data = Vec::new();
        mem_data.push(1); // 1 memory
        mem_data.push(1); // flags: has max
        mem_data.push(1); // initial pages (1 = 64 KiB)
                          // write max pages (simple leb128 for testing)
        if max_pages < 128 {
            mem_data.push(max_pages as u8);
        } else {
            mem_data.push((max_pages & 0x7f | 0x80) as u8);
            mem_data.push((max_pages >> 7) as u8);
        }

        bytes.push(5); // section id 5
        bytes.push(mem_data.len() as u8);
        bytes.extend_from_slice(&mem_data);
    }

    bytes
}

#[test]
fn test_sandbox_allows_clean_wasm() {
    let clean_wasm = make_wasm(None, None, Some(10));
    let config = SandboxConfig::default();

    let meta = validate_wasm_bytecode(&clean_wasm, &config).expect("Clean WASM should pass validation");
    assert_eq!(meta.version, 1);
    assert_eq!(meta.memory_pages_max, Some(10));
    assert!(meta.declared_imports.is_empty());
}

#[test]
fn test_sandbox_stops_network_imports() {
    let network_attempts = [
        ("wasi_snapshot_preview1", "sock_open"),
        ("wasi_snapshot_preview1", "sock_send"),
        ("env", "fetch_url"),
        ("net", "connect_tcp"),
    ];

    let config = SandboxConfig::default();

    for (module, field) in network_attempts {
        let malicious_wasm = make_wasm(Some(module), Some(field), None);
        let res = validate_wasm_bytecode(&malicious_wasm, &config);

        match res {
            Err(SandboxError::DisallowedImport { module: m, field: f, .. }) => {
                assert_eq!(m, module);
                assert_eq!(f, field);
            }
            other => panic!("Expected DisallowedImport for {module}::{field}, got {other:?}"),
        }
    }
}

#[test]
fn test_sandbox_stops_excessive_memory_declaration() {
    // 64 MiB is 1024 pages. Request 2000 pages (~125 MiB)
    let greedy_wasm = make_wasm(None, None, Some(2000));
    let config = SandboxConfig::default(); // default max is 64 MiB

    let res = validate_wasm_bytecode(&greedy_wasm, &config);
    match res {
        Err(SandboxError::MemoryLimitExceeded { requested_bytes, max_bytes }) => {
            assert!(requested_bytes > max_bytes);
            assert_eq!(max_bytes, 64 * 1024 * 1024);
        }
        other => panic!("Expected MemoryLimitExceeded, got {other:?}"),
    }
}

#[tokio::test]
async fn test_sandbox_stops_code_running_past_time_limit() {
    let clean_wasm = make_wasm(None, None, None);
    let ks = KillSwitch::new();

    let config = SandboxConfig { timeout: Duration::from_millis(50), ..SandboxConfig::default() };
    let sandbox = WasmSandbox::new(config, ks);

    // Simulate runaway user code (e.g. infinite loop in formula computation)
    let res = sandbox
        .execute_formula(&clean_wasm, || {
            // Emulate CPU spinning longer than the 50ms budget
            std::thread::sleep(Duration::from_millis(150));
            42.0f64
        })
        .await;

    match res {
        Err(SandboxError::Timeout { budget_ms, .. }) => {
            assert_eq!(budget_ms, 50);
        }
        other => panic!("Expected SandboxError::Timeout, got {other:?}"),
    }
}

#[tokio::test]
async fn test_sandbox_stops_code_on_kill_switch() {
    let clean_wasm = make_wasm(None, None, None);
    let ks = KillSwitch::new();
    let config = SandboxConfig::default();
    let sandbox = WasmSandbox::new(config, ks.clone());

    // Toggle kill switch to disable user code execution
    ks.toggle_all(true, Some("Emergency user code shutdown".to_string()), Some("admin".to_string()));

    let res = sandbox.execute_formula(&clean_wasm, || 100.0f64).await;

    assert!(matches!(res, Err(SandboxError::KillSwitchActive)));
}

#[tokio::test]
async fn test_sandbox_successful_formula_execution() {
    let clean_wasm = make_wasm(None, None, None);
    let ks = KillSwitch::new();
    let config = SandboxConfig::default();
    let sandbox = WasmSandbox::new(config, ks);

    let res = sandbox
        .execute_formula(&clean_wasm, || {
            // Compute simple moving average crossover indicator
            let prices = [10.0, 11.0, 12.0, 13.0, 14.0];
            let sum: f64 = prices.iter().sum();
            sum / prices.len() as f64
        })
        .await;

    assert_eq!(res.unwrap(), 12.0f64);
}
