//! Input limits for archive files (Zip), tabular formats (Parquet), and Regex (M32 Task 5).
//!
//! Enforces:
//! - Zip bomb defenses: max uncompressed size, max compression ratio, max file count
//! - Parquet limits: max row count, max column count
//! - Regex ReDoS defense: time budget for user-supplied regular expressions to stop catastrophic backtracking

use std::fmt;
use std::time::{Duration, Instant};

/// Default limit for uncompressed zip size (100 MiB).
pub const DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES: u64 = 100 * 1024 * 1024;

/// Default maximum allowable compression ratio (100:1) to reject zip bombs.
pub const DEFAULT_MAX_ZIP_COMPRESSION_RATIO: u64 = 100;

/// Default maximum number of files in an archive (10,000).
pub const DEFAULT_MAX_ZIP_ENTRIES: usize = 10_000;

/// Default maximum row count for Parquet datasets (50,000,000).
pub const DEFAULT_MAX_PARQUET_ROWS: usize = 50_000_000;

/// Default maximum column count for Parquet datasets (1,000).
pub const DEFAULT_MAX_PARQUET_COLS: usize = 1_000;

/// Default timeout budget for regex evaluations (50 ms).
pub const DEFAULT_REGEX_BUDGET: Duration = Duration::from_millis(50);

/// Limits applied to Zip archives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ZipLimits {
    pub max_uncompressed_bytes: u64,
    pub max_compression_ratio: u64,
    pub max_entries: usize,
}

impl Default for ZipLimits {
    fn default() -> Self {
        Self {
            max_uncompressed_bytes: DEFAULT_MAX_ZIP_UNCOMPRESSED_BYTES,
            max_compression_ratio: DEFAULT_MAX_ZIP_COMPRESSION_RATIO,
            max_entries: DEFAULT_MAX_ZIP_ENTRIES,
        }
    }
}

/// Limits applied to Parquet tables.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ParquetLimits {
    pub max_rows: usize,
    pub max_columns: usize,
}

impl Default for ParquetLimits {
    fn default() -> Self {
        Self { max_rows: DEFAULT_MAX_PARQUET_ROWS, max_columns: DEFAULT_MAX_PARQUET_COLS }
    }
}

/// Errors returned by input validation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InputLimitError {
    ZipTooLarge { uncompressed: u64, limit: u64 },
    ZipBombRatioExceeded { ratio: u64, limit: u64 },
    ZipTooManyEntries { count: usize, limit: usize },
    ZipCorrupt(String),
    ParquetTooManyRows { rows: usize, limit: usize },
    ParquetTooManyColumns { cols: usize, limit: usize },
    RegexTimeout { elapsed_ms: u128, budget_ms: u128 },
    RegexInvalid(String),
}

impl fmt::Display for InputLimitError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ZipTooLarge { uncompressed, limit } => {
                write!(f, "zip uncompressed size ({uncompressed} bytes) exceeds limit ({limit} bytes)")
            }
            Self::ZipBombRatioExceeded { ratio, limit } => {
                write!(f, "zip compression ratio ({ratio}:1) exceeds safety limit ({limit}:1)")
            }
            Self::ZipTooManyEntries { count, limit } => {
                write!(f, "zip entry count ({count}) exceeds maximum allowed ({limit})")
            }
            Self::ZipCorrupt(err) => write!(f, "corrupt zip archive: {err}"),
            Self::ParquetTooManyRows { rows, limit } => {
                write!(f, "parquet row count ({rows}) exceeds limit ({limit})")
            }
            Self::ParquetTooManyColumns { cols, limit } => {
                write!(f, "parquet column count ({cols}) exceeds limit ({limit})")
            }
            Self::RegexTimeout { elapsed_ms, budget_ms } => {
                write!(f, "regex execution timed out ({elapsed_ms}ms, budget was {budget_ms}ms)")
            }
            Self::RegexInvalid(err) => write!(f, "invalid regex pattern: {err}"),
        }
    }
}

impl std::error::Error for InputLimitError {}

/// Summary of an inspected Zip archive.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ZipSummary {
    pub total_entries: usize,
    pub compressed_size: u64,
    pub uncompressed_size: u64,
    pub compression_ratio: u64,
}

/// Zero-dependency ZIP directory and compression ratio scanner.
///
/// Parses the Central Directory record (`PK\x01\x02`) and End of Central Directory
/// (`PK\x05\x06`) to accurately measure declared uncompressed sizes and entry counts
/// before allocating memory for decompression.
pub fn validate_zip_archive(data: &[u8], limits: &ZipLimits) -> Result<ZipSummary, InputLimitError> {
    let len = data.len();
    if len < 22 {
        return Err(InputLimitError::ZipCorrupt("file too short for zip".to_string()));
    }

    // Search backwards for End of Central Directory signature (PK\x05\x06)
    let eocd_sig = [0x50, 0x4b, 0x05, 0x06];
    let max_search = len.saturating_sub(22);
    let min_search = len.saturating_sub(65535 + 22);

    let mut eocd_offset = None;
    for i in (min_search..=max_search).rev() {
        if data[i..i + 4] == eocd_sig {
            eocd_offset = Some(i);
            break;
        }
    }

    let Some(eocd_idx) = eocd_offset else {
        return Err(InputLimitError::ZipCorrupt("missing End of Central Directory record".to_string()));
    };

    if len < eocd_idx + 22 {
        return Err(InputLimitError::ZipCorrupt("truncated EOCD record".to_string()));
    }

    let total_entries = u16::from_le_bytes([data[eocd_idx + 10], data[eocd_idx + 11]]) as usize;
    let cd_size = u32::from_le_bytes([
        data[eocd_idx + 12],
        data[eocd_idx + 13],
        data[eocd_idx + 14],
        data[eocd_idx + 15],
    ]) as usize;
    let cd_offset = u32::from_le_bytes([
        data[eocd_idx + 16],
        data[eocd_idx + 17],
        data[eocd_idx + 18],
        data[eocd_idx + 19],
    ]) as usize;

    if total_entries > limits.max_entries {
        return Err(InputLimitError::ZipTooManyEntries { count: total_entries, limit: limits.max_entries });
    }

    if cd_offset + cd_size > len {
        return Err(InputLimitError::ZipCorrupt("central directory offset out of bounds".to_string()));
    }

    // Iterate through Central Directory records (PK\x01\x02)
    let mut cursor = cd_offset;
    let cd_end = cd_offset + cd_size;
    let cd_sig = [0x50, 0x4b, 0x01, 0x02];
    let mut uncompressed_size: u64 = 0;
    let mut entry_count: usize = 0;

    while cursor + 46 <= cd_end {
        if data[cursor..cursor + 4] != cd_sig {
            break;
        }

        let uncompressed =
            u32::from_le_bytes([data[cursor + 24], data[cursor + 25], data[cursor + 26], data[cursor + 27]])
                as u64;

        uncompressed_size = uncompressed_size.saturating_add(uncompressed);

        if uncompressed_size > limits.max_uncompressed_bytes {
            return Err(InputLimitError::ZipTooLarge {
                uncompressed: uncompressed_size,
                limit: limits.max_uncompressed_bytes,
            });
        }

        let fname_len = u16::from_le_bytes([data[cursor + 28], data[cursor + 29]]) as usize;
        let extra_len = u16::from_le_bytes([data[cursor + 30], data[cursor + 31]]) as usize;
        let comment_len = u16::from_le_bytes([data[cursor + 32], data[cursor + 33]]) as usize;

        cursor += 46 + fname_len + extra_len + comment_len;
        entry_count += 1;
    }

    // Enforce compression ratio limit (zip-bomb defense)
    let effective_compressed = (len as u64).max(1);
    let ratio = uncompressed_size / effective_compressed;
    if ratio > limits.max_compression_ratio {
        return Err(InputLimitError::ZipBombRatioExceeded { ratio, limit: limits.max_compression_ratio });
    }

    Ok(ZipSummary {
        total_entries: entry_count.max(total_entries),
        compressed_size: len as u64,
        uncompressed_size,
        compression_ratio: ratio,
    })
}

/// Validates Parquet dataset dimensions against resource limits.
pub fn validate_parquet_dimensions(
    rows: usize,
    columns: usize,
    limits: &ParquetLimits,
) -> Result<(), InputLimitError> {
    if rows > limits.max_rows {
        return Err(InputLimitError::ParquetTooManyRows { rows, limit: limits.max_rows });
    }

    if columns > limits.max_columns {
        return Err(InputLimitError::ParquetTooManyColumns { cols: columns, limit: limits.max_columns });
    }

    Ok(())
}

/// Safe regex runner that enforces execution time budgets to stop ReDoS attacks.
#[derive(Debug, Clone)]
pub struct SafeRegex {
    pattern: String,
    budget: Duration,
}

impl SafeRegex {
    pub fn new(pattern: impl Into<String>, budget: Duration) -> Result<Self, InputLimitError> {
        let pattern = pattern.into();
        // Verify valid syntax upfront
        regex::Regex::new(&pattern).map_err(|e| InputLimitError::RegexInvalid(e.to_string()))?;

        Ok(Self { pattern, budget })
    }

    /// Evaluates `is_match` within the allotted time budget.
    pub async fn is_match(&self, text: &str) -> Result<bool, InputLimitError> {
        let pattern = self.pattern.clone();
        let text = text.to_string();
        let budget = self.budget;

        let eval_task = tokio::task::spawn_blocking(move || -> Result<bool, InputLimitError> {
            let re = regex::Regex::new(&pattern).map_err(|e| InputLimitError::RegexInvalid(e.to_string()))?;
            Ok(re.is_match(&text))
        });

        let started = Instant::now();
        match tokio::time::timeout(budget, eval_task).await {
            Ok(res) => res.map_err(|e| InputLimitError::RegexInvalid(e.to_string()))?,
            Err(_) => Err(InputLimitError::RegexTimeout {
                elapsed_ms: started.elapsed().as_millis(),
                budget_ms: budget.as_millis(),
            }),
        }
    }
}
