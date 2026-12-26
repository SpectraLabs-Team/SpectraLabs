//! Input limits for archive files (Zip), tabular formats (Parquet), and Regex (M32 Task 5).
//!
//! Enforces:
//! - Zip bomb defenses: max uncompressed size, max compression ratio, max file count
//! - Parquet limits: max row count, max column count
//! - Regex ReDoS defense for user-supplied patterns ([`SafeRegex`]). The `regex` crate never
//!   backtracks (matching is linear in pattern size times input size), so the risks are a pattern
//!   that compiles into something huge and a match over a huge input: both are capped up front,
//!   and a time budget bounds how long a caller waits. Any user pattern must go through
//!   [`SafeRegex`]; `tests/regex_guard.rs` fails if a `Regex` is built anywhere else.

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

/// Longest user pattern accepted, in bytes.
pub const MAX_REGEX_PATTERN_BYTES: usize = 1_024;

/// Largest compiled program a user pattern may produce, in bytes (the crate's default is 10 MiB).
pub const MAX_REGEX_COMPILED_BYTES: usize = 1 << 20;

/// Deepest nesting of groups and repetitions in a user pattern.
pub const MAX_REGEX_NESTING: u32 = 32;

/// Longest text a user pattern is run over, in bytes. With the compiled size capped this bounds
/// the work of one match, which keeps running on its thread even after the budget has expired.
pub const MAX_REGEX_INPUT_BYTES: usize = 1 << 20;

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
    RegexTooLong { len: usize, limit: usize },
    RegexInputTooLong { len: usize, limit: usize },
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
            Self::RegexTooLong { len, limit } => {
                write!(f, "regex pattern is {len} bytes, more than the {limit} allowed")
            }
            Self::RegexInputTooLong { len, limit } => {
                write!(f, "text to match is {len} bytes, more than the {limit} allowed")
            }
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
/// Streaming ZIP Central Directory scanner that avoids loading the whole archive into memory.
///
/// Only reads the trailing EOCD search window (<= 65,557 bytes) and the Central Directory bytes.
pub fn validate_zip_file(path: &std::path::Path, limits: &ZipLimits) -> Result<ZipSummary, InputLimitError> {
    use std::io::{Read, Seek, SeekFrom};

    let mut file = std::fs::File::open(path)
        .map_err(|e| InputLimitError::ZipCorrupt(format!("failed to open archive: {e}")))?;
    let file_len = file
        .metadata()
        .map_err(|e| InputLimitError::ZipCorrupt(format!("failed to stat archive: {e}")))?
        .len();
    if file_len < 22 {
        return Err(InputLimitError::ZipCorrupt("file too short for zip".to_string()));
    }

    let tail_len = file_len.min(65_535 + 22);
    let tail_start = file_len - tail_len;
    file.seek(SeekFrom::Start(tail_start))
        .map_err(|e| InputLimitError::ZipCorrupt(format!("seek failed: {e}")))?;
    let mut tail = vec![0u8; tail_len as usize];
    file.read_exact(&mut tail)
        .map_err(|e| InputLimitError::ZipCorrupt(format!("read tail failed: {e}")))?;

    let eocd_sig = [0x50, 0x4b, 0x05, 0x06];
    let mut eocd_rel = None;
    for i in (0..=tail.len() - 22).rev() {
        if tail[i..i + 4] == eocd_sig {
            eocd_rel = Some(i);
            break;
        }
    }
    let Some(eocd_idx) = eocd_rel else {
        return Err(InputLimitError::ZipCorrupt("missing End of Central Directory record".to_string()));
    };

    let total_entries = u16::from_le_bytes([tail[eocd_idx + 10], tail[eocd_idx + 11]]) as usize;
    let cd_size = u32::from_le_bytes([
        tail[eocd_idx + 12],
        tail[eocd_idx + 13],
        tail[eocd_idx + 14],
        tail[eocd_idx + 15],
    ]) as u64;
    let cd_offset = u32::from_le_bytes([
        tail[eocd_idx + 16],
        tail[eocd_idx + 17],
        tail[eocd_idx + 18],
        tail[eocd_idx + 19],
    ]) as u64;

    if total_entries > limits.max_entries {
        return Err(InputLimitError::ZipTooManyEntries { count: total_entries, limit: limits.max_entries });
    }
    // Cap CD read size so a crafted archive cannot force an unbounded allocation.
    let max_cd_bytes = (limits.max_entries as u64).saturating_mul(256).max(65_536).min(16 * 1024 * 1024);
    if cd_size > max_cd_bytes {
        return Err(InputLimitError::ZipCorrupt("central directory exceeds safety cap".to_string()));
    }
    if cd_offset.saturating_add(cd_size) > file_len {
        return Err(InputLimitError::ZipCorrupt("central directory offset out of bounds".to_string()));
    }

    file.seek(SeekFrom::Start(cd_offset))
        .map_err(|e| InputLimitError::ZipCorrupt(format!("seek to central directory failed: {e}")))?;
    let mut cd = vec![0u8; cd_size as usize];
    file.read_exact(&mut cd)
        .map_err(|e| InputLimitError::ZipCorrupt(format!("read central directory failed: {e}")))?;

    let mut cursor = 0usize;
    let cd_sig = [0x50, 0x4b, 0x01, 0x02];
    let mut uncompressed_size: u64 = 0;
    let mut entry_count: usize = 0;
    while cursor + 46 <= cd.len() {
        if cd[cursor..cursor + 4] != cd_sig {
            break;
        }
        let uncompressed =
            u32::from_le_bytes([cd[cursor + 24], cd[cursor + 25], cd[cursor + 26], cd[cursor + 27]]) as u64;
        uncompressed_size = uncompressed_size.saturating_add(uncompressed);
        if uncompressed_size > limits.max_uncompressed_bytes {
            return Err(InputLimitError::ZipTooLarge {
                uncompressed: uncompressed_size,
                limit: limits.max_uncompressed_bytes,
            });
        }
        let fname_len = u16::from_le_bytes([cd[cursor + 28], cd[cursor + 29]]) as usize;
        let extra_len = u16::from_le_bytes([cd[cursor + 30], cd[cursor + 31]]) as usize;
        let comment_len = u16::from_le_bytes([cd[cursor + 32], cd[cursor + 33]]) as usize;
        cursor += 46 + fname_len + extra_len + comment_len;
        entry_count += 1;
    }

    let effective_compressed = file_len.max(1);
    let ratio = uncompressed_size / effective_compressed;
    if ratio > limits.max_compression_ratio {
        return Err(InputLimitError::ZipBombRatioExceeded { ratio, limit: limits.max_compression_ratio });
    }

    Ok(ZipSummary {
        total_entries: entry_count.max(total_entries),
        compressed_size: file_len,
        uncompressed_size,
        compression_ratio: ratio,
    })
}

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

/// A user-supplied regular expression, compiled once within size and nesting limits, and matched
/// under a time budget over input of bounded size.
#[derive(Debug, Clone)]
pub struct SafeRegex {
    regex: std::sync::Arc<regex::Regex>,
    budget: Duration,
}

impl SafeRegex {
    /// Compiles `pattern`, refusing one longer than [`MAX_REGEX_PATTERN_BYTES`], nested deeper
    /// than [`MAX_REGEX_NESTING`], or compiling to more than [`MAX_REGEX_COMPILED_BYTES`]
    /// (`(?:a{1000}){1000}` is 22 bytes of pattern but a million-state program).
    ///
    /// # Errors
    /// [`InputLimitError::RegexTooLong`] or [`InputLimitError::RegexInvalid`].
    pub fn new(pattern: impl Into<String>, budget: Duration) -> Result<Self, InputLimitError> {
        let pattern = pattern.into();
        if pattern.len() > MAX_REGEX_PATTERN_BYTES {
            return Err(InputLimitError::RegexTooLong { len: pattern.len(), limit: MAX_REGEX_PATTERN_BYTES });
        }
        let regex = regex::RegexBuilder::new(&pattern)
            .size_limit(MAX_REGEX_COMPILED_BYTES)
            .dfa_size_limit(MAX_REGEX_COMPILED_BYTES)
            .nest_limit(MAX_REGEX_NESTING)
            .build()
            .map_err(|e| InputLimitError::RegexInvalid(e.to_string()))?;
        Ok(Self { regex: std::sync::Arc::new(regex), budget })
    }

    /// Whether the pattern matches `text`, within the time budget.
    ///
    /// # Errors
    /// [`InputLimitError::RegexInputTooLong`] for text over [`MAX_REGEX_INPUT_BYTES`] (refused
    /// before any matching), [`InputLimitError::RegexTimeout`] when the budget runs out.
    pub async fn is_match(&self, text: &str) -> Result<bool, InputLimitError> {
        if text.len() > MAX_REGEX_INPUT_BYTES {
            return Err(InputLimitError::RegexInputTooLong { len: text.len(), limit: MAX_REGEX_INPUT_BYTES });
        }
        let regex = std::sync::Arc::clone(&self.regex);
        let text = text.to_string();
        let budget = self.budget;
        let started = Instant::now();
        let eval_task = tokio::task::spawn_blocking(move || regex.is_match(&text));
        match tokio::time::timeout(budget, eval_task).await {
            Ok(res) => res.map_err(|e| InputLimitError::RegexInvalid(e.to_string())),
            Err(_) => Err(InputLimitError::RegexTimeout {
                elapsed_ms: started.elapsed().as_millis(),
                budget_ms: budget.as_millis(),
            }),
        }
    }

    /// Whether the pattern matches `text`, checked synchronously within input size limits.
    ///
    /// # Errors
    /// [`InputLimitError::RegexInputTooLong`] for text over [`MAX_REGEX_INPUT_BYTES`].
    pub fn is_match_sync(&self, text: &str) -> Result<bool, InputLimitError> {
        if text.len() > MAX_REGEX_INPUT_BYTES {
            return Err(InputLimitError::RegexInputTooLong { len: text.len(), limit: MAX_REGEX_INPUT_BYTES });
        }
        Ok(self.regex.is_match(text))
    }
}
