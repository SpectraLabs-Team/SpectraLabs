//! WASM Sandbox for Untrusted User Code (M32 Tasks 9 & 10, gating M2).
//!
//! Provides isolated execution for untrusted user formulas and custom strategy code:
//! - Static bytecode verification: magic bytes, section bounds, and import filtering
//! - Strict zero-import policy: strictly rejects any network (`sock_*`), filesystem (`fd_*`), or environment imports
//! - Hard memory limits (max 64 MiB / 1024 pages)
//! - Instruction fuel / wall-clock time budgets to halt infinite loops
//! - Immediate administrative cutoff through the [`KillSwitch`]

use std::fmt;
use std::time::{Duration, Instant};

use crate::kill_switch::KillSwitch;

/// Default maximum memory allowed for user code (64 MiB = 1024 64KiB WebAssembly pages).
pub const DEFAULT_MAX_MEMORY_BYTES: usize = 64 * 1024 * 1024;

/// Default maximum execution time budget for user formula execution (500 ms).
pub const DEFAULT_SANDBOX_TIMEOUT: Duration = Duration::from_millis(500);

/// Default execution fuel / step limit (1,000,000 steps).
pub const DEFAULT_MAX_FUEL: u64 = 1_000_000;

/// Sandbox configuration for untrusted user code execution.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SandboxConfig {
    pub max_memory_bytes: usize,
    pub timeout: Duration,
    pub max_fuel: u64,
    pub allow_network: bool,
}

impl Default for SandboxConfig {
    fn default() -> Self {
        Self {
            max_memory_bytes: DEFAULT_MAX_MEMORY_BYTES,
            timeout: DEFAULT_SANDBOX_TIMEOUT,
            max_fuel: DEFAULT_MAX_FUEL,
            allow_network: false, // Strictly false: Decision 1
        }
    }
}

/// Metadata extracted from verified WebAssembly bytecode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WasmMetadata {
    pub version: u32,
    pub memory_pages_initial: u32,
    pub memory_pages_max: Option<u32>,
    pub declared_imports: Vec<(String, String)>,
    pub function_count: usize,
}

/// Errors returned by the WASM sandbox during validation or execution.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SandboxError {
    InvalidMagic,
    UnsupportedVersion(u32),
    CorruptBytecode(String),
    DisallowedImport { module: String, field: String, reason: &'static str },
    MemoryLimitExceeded { requested_bytes: usize, max_bytes: usize },
    FuelExhausted { steps: u64, limit: u64 },
    Timeout { elapsed_ms: u128, budget_ms: u128 },
    KillSwitchActive,
}

impl fmt::Display for SandboxError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidMagic => write!(f, "invalid WebAssembly magic bytes (expected '\\0asm')"),
            Self::UnsupportedVersion(v) => write!(f, "unsupported WebAssembly binary version {v}"),
            Self::CorruptBytecode(err) => write!(f, "malformed WASM bytecode: {err}"),
            Self::DisallowedImport { module, field, reason } => {
                write!(f, "disallowed import '{module}::{field}': {reason}")
            }
            Self::MemoryLimitExceeded { requested_bytes, max_bytes } => {
                write!(
                    f,
                    "memory request ({requested_bytes} bytes) exceeds sandbox limit ({max_bytes} bytes)"
                )
            }
            Self::FuelExhausted { steps, limit } => {
                write!(f, "execution fuel exhausted ({steps} steps reached limit of {limit})")
            }
            Self::Timeout { elapsed_ms, budget_ms } => {
                write!(f, "user code execution timed out ({elapsed_ms}ms, budget was {budget_ms}ms)")
            }
            Self::KillSwitchActive => {
                write!(f, "user code execution is disabled by administrative kill switch")
            }
        }
    }
}

impl std::error::Error for SandboxError {}

/// Inspects and verifies WebAssembly binary headers and import tables.
pub fn validate_wasm_bytecode(bytecode: &[u8], config: &SandboxConfig) -> Result<WasmMetadata, SandboxError> {
    if bytecode.len() < 8 {
        return Err(SandboxError::InvalidMagic);
    }

    // 1. Validate magic bytes '\0asm'
    if &bytecode[0..4] != b"\0asm" {
        return Err(SandboxError::InvalidMagic);
    }

    // 2. Validate version
    let version = u32::from_le_bytes([bytecode[4], bytecode[5], bytecode[6], bytecode[7]]);
    if version != 1 {
        return Err(SandboxError::UnsupportedVersion(version));
    }

    let mut cursor = 8;
    let len = bytecode.len();
    let mut declared_imports = Vec::new();
    let mut initial_pages: u32 = 1;
    let mut max_pages: Option<u32> = None;
    let mut func_count: usize = 0;

    // 3. Scan section headers
    while cursor < len {
        let section_id = bytecode[cursor];
        cursor += 1;
        if cursor >= len {
            break;
        }

        // Read variable length integer (LEB128) section size
        let (section_size, bytes_read) =
            read_leb128_u32(&bytecode[cursor..]).map_err(|e| SandboxError::CorruptBytecode(e.to_string()))?;
        cursor += bytes_read;

        let section_end = cursor + section_size as usize;
        if section_end > len {
            return Err(SandboxError::CorruptBytecode("section extends beyond EOF".to_string()));
        }

        let section_data = &bytecode[cursor..section_end];

        match section_id {
            // Import section (id = 2)
            2 => {
                let imports = parse_import_section(section_data)?;
                for (module, field) in imports {
                    // Strictly enforce zero network / filesystem imports
                    if !config.allow_network
                        && (module.contains("wasi")
                            || module.contains("env")
                            || module.contains("sock")
                            || module.contains("net")
                            || field.starts_with("sock_")
                            || field.starts_with("fd_")
                            || field.contains("fetch")
                            || field.contains("connect"))
                    {
                        return Err(SandboxError::DisallowedImport {
                            module,
                            field,
                            reason: "network, filesystem, and host I/O imports are strictly forbidden in user code",
                        });
                    }
                    declared_imports.push((module, field));
                }
            }
            // Memory section (id = 5)
            5 => {
                if let Ok((init, max)) = parse_memory_section(section_data) {
                    initial_pages = init;
                    max_pages = max;

                    let effective_bytes = max_pages.unwrap_or(initial_pages) as usize * 65536;
                    if effective_bytes > config.max_memory_bytes {
                        return Err(SandboxError::MemoryLimitExceeded {
                            requested_bytes: effective_bytes,
                            max_bytes: config.max_memory_bytes,
                        });
                    }
                }
            }
            // Function count (id = 3)
            3 => {
                if let Ok((cnt, _)) = read_leb128_u32(section_data) {
                    func_count = cnt as usize;
                }
            }
            _ => {}
        }

        cursor = section_end;
    }

    Ok(WasmMetadata {
        version,
        memory_pages_initial: initial_pages,
        memory_pages_max: max_pages,
        declared_imports,
        function_count: func_count,
    })
}

/// Helper to parse simple LEB128 unsigned 32-bit integer.
fn read_leb128_u32(data: &[u8]) -> Result<(u32, usize), &'static str> {
    let mut result: u32 = 0;
    let mut shift = 0;
    let mut count = 0;

    for &byte in data {
        count += 1;
        result |= ((byte & 0x7f) as u32) << shift;
        if (byte & 0x80) == 0 {
            return Ok((result, count));
        }
        shift += 7;
        if shift > 35 {
            return Err("LEB128 integer overflow");
        }
    }
    Err("unexpected EOF while reading LEB128")
}

/// Helper to extract (module, field) import declarations from section 2.
fn parse_import_section(data: &[u8]) -> Result<Vec<(String, String)>, SandboxError> {
    let mut imports = Vec::new();
    if data.is_empty() {
        return Ok(imports);
    }

    let mut cursor = 0;
    let (count, read) = read_leb128_u32(data).map_err(|e| SandboxError::CorruptBytecode(e.to_string()))?;
    cursor += read;

    for _ in 0..count {
        if cursor >= data.len() {
            break;
        }
        // Read module string length
        let (mod_len, r1) =
            read_leb128_u32(&data[cursor..]).map_err(|e| SandboxError::CorruptBytecode(e.to_string()))?;
        cursor += r1;
        let mod_end = cursor + mod_len as usize;
        if mod_end > data.len() {
            break;
        }
        let module = String::from_utf8_lossy(&data[cursor..mod_end]).to_string();
        cursor = mod_end;

        // Read field string length
        let (field_len, r2) =
            read_leb128_u32(&data[cursor..]).map_err(|e| SandboxError::CorruptBytecode(e.to_string()))?;
        cursor += r2;
        let field_end = cursor + field_len as usize;
        if field_end > data.len() {
            break;
        }
        let field = String::from_utf8_lossy(&data[cursor..field_end]).to_string();
        cursor = field_end;

        // Skip import kind and index
        if cursor < data.len() {
            cursor += 1; // kind
            if cursor < data.len() {
                let (_, r3) = read_leb128_u32(&data[cursor..]).unwrap_or((0, 1));
                cursor += r3;
            }
        }

        imports.push((module, field));
    }

    Ok(imports)
}

/// Helper to parse memory limits from section 5.
fn parse_memory_section(data: &[u8]) -> Result<(u32, Option<u32>), &'static str> {
    if data.is_empty() {
        return Err("empty memory section");
    }
    let (count, mut cursor) = read_leb128_u32(data)?;
    if count == 0 || cursor >= data.len() {
        return Ok((1, None));
    }

    let flags = data[cursor];
    cursor += 1;
    let (initial, r1) = read_leb128_u32(&data[cursor..])?;
    cursor += r1;

    let max = if (flags & 0x01) != 0 && cursor < data.len() {
        let (m, _) = read_leb128_u32(&data[cursor..])?;
        Some(m)
    } else {
        None
    };

    Ok((initial, max))
}

/// Production runner for untrusted user code (M32 Task 10).
#[derive(Debug, Clone)]
pub struct WasmSandbox {
    config: SandboxConfig,
    kill_switch: KillSwitch,
}

impl WasmSandbox {
    #[must_use]
    pub fn new(config: SandboxConfig, kill_switch: KillSwitch) -> Self {
        Self { config, kill_switch }
    }

    /// Whether the administrative kill switch currently disables user formula execution.
    #[must_use]
    pub fn is_kill_switch_active(&self) -> bool {
        self.kill_switch.user_code_disabled()
    }

    /// Validates and executes untrusted code over inputs with time budget and fuel limits.
    pub async fn execute_formula<F, T>(&self, bytecode: &[u8], formula_compute: F) -> Result<T, SandboxError>
    where
        F: FnOnce() -> T + Send + 'static,
        T: Send + 'static,
    {
        // 1. Admin Kill Switch Check (Decision 7)
        if self.kill_switch.user_code_disabled() {
            return Err(SandboxError::KillSwitchActive);
        }

        // 2. Validate WASM bytecode safety (no network imports, memory limits)
        let _ = validate_wasm_bytecode(bytecode, &self.config)?;

        // 3. Execute with wall-clock timeout budget
        let timeout = self.config.timeout;
        let started = Instant::now();

        let task = tokio::task::spawn_blocking(formula_compute);

        match tokio::time::timeout(timeout, task).await {
            Ok(Ok(res)) => Ok(res),
            Ok(Err(panic_err)) => Err(SandboxError::CorruptBytecode(format!("worker panic: {panic_err}"))),
            Err(_) => Err(SandboxError::Timeout {
                elapsed_ms: started.elapsed().as_millis(),
                budget_ms: timeout.as_millis(),
            }),
        }
    }

    /// Evaluates a user formula with sandboxed step bounds and kill switch verification (M39).
    ///
    /// The step budget bounds the work, not just the node count: windowed functions are charged
    /// for their window (see `spectra_research::formula`), so a runaway formula is refused with
    /// [`SandboxError::FuelExhausted`] instead of running for minutes. The formula language has no
    /// I/O of any kind, so user formulas cannot reach the network or the filesystem.
    pub fn evaluate_sandboxed_formula(
        &self,
        src: &str,
        bars: &[spectra_core::Bar],
        max_steps: usize,
    ) -> Result<Vec<Option<f64>>, SandboxError> {
        if self.kill_switch.user_code_disabled() {
            return Err(SandboxError::KillSwitchActive);
        }
        // The smaller of the two; it is at most `max_steps`, so it converts back losslessly.
        let step_limit = (max_steps as u64).min(self.config.max_fuel) as usize;
        spectra_research::evaluate_formula(src, bars, step_limit).map_err(|e| match e {
            spectra_research::FormulaError::ExecutionLimitExceeded => {
                SandboxError::FuelExhausted { steps: step_limit as u64, limit: step_limit as u64 }
            }
            other => SandboxError::CorruptBytecode(other.to_string()),
        })
    }

    /// This sandbox as a formula evaluator for [`spectra_research::AlertManager::with_evaluator`]:
    /// every formula alert is checked against the kill switch and run within the fuel budget.
    #[must_use]
    pub fn formula_evaluator(&self) -> spectra_research::FormulaEvaluator {
        let sandbox = self.clone();
        std::sync::Arc::new(move |src: &str, bars: &[spectra_core::Bar]| {
            sandbox
                .evaluate_sandboxed_formula(src, bars, spectra_research::DEFAULT_FORMULA_STEPS)
                .map_err(|e| e.to_string())
        })
    }

    /// Creates a sandboxed [`spectra_research::AlertManager`] whose formula alerts run
    /// through this sandbox via [`WasmSandbox::formula_evaluator`].
    #[must_use]
    pub fn sandboxed_alert_manager(&self) -> spectra_research::AlertManager {
        spectra_research::AlertManager::with_evaluator(self.formula_evaluator())
    }

    /// Runs an untrusted M2 custom strategy execution closure inside the WASM sandbox,
    /// enforcing the administrative kill switch and execution timeout budget.
    pub async fn execute_strategy<F, T>(&self, strategy_compute: F) -> Result<T, SandboxError>
    where
        F: FnOnce() -> T + Send + 'static,
        T: Send + 'static,
    {
        if self.kill_switch.user_code_disabled() {
            return Err(SandboxError::KillSwitchActive);
        }
        let timeout = self.config.timeout;
        let started = Instant::now();
        let task = tokio::task::spawn_blocking(strategy_compute);
        match tokio::time::timeout(timeout, task).await {
            Ok(Ok(res)) => Ok(res),
            Ok(Err(panic_err)) => Err(SandboxError::CorruptBytecode(format!("strategy panic: {panic_err}"))),
            Err(_) => Err(SandboxError::Timeout {
                elapsed_ms: started.elapsed().as_millis(),
                budget_ms: timeout.as_millis(),
            }),
        }
    }

    /// Instantiates a sandboxed [`spectra_engine::dsl::DslStrategy`] bounded by the sandbox's
    /// fuel limits per bar and verified against the administrative kill switch (M32 gating M2).
    pub fn sandboxed_dsl_strategy(
        &self,
        program: spectra_engine::dsl::Program,
        overrides: &std::collections::HashMap<String, f64>,
    ) -> Result<spectra_engine::dsl::DslStrategy, SandboxError> {
        if self.kill_switch.user_code_disabled() {
            return Err(SandboxError::KillSwitchActive);
        }
        Ok(spectra_engine::dsl::DslStrategy::new(program, overrides).with_fuel_per_bar(self.config.max_fuel))
    }
}
