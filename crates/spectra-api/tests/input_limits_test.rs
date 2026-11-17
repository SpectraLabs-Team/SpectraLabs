//! Input Limits Tests: Zip, Parquet, and Regex ReDoS Protection (M32 Task 5).

use spectra_api::input_limits::{
    validate_parquet_dimensions, validate_zip_archive, InputLimitError, ParquetLimits, SafeRegex, ZipLimits,
};
use std::time::Duration;

/// Helper to build a valid minimal ZIP archive in memory for tests.
fn make_test_zip(filename: &str, uncompressed_content: &[u8]) -> Vec<u8> {
    let mut zip = Vec::new();

    // 1. Local file header (PK\x03\x04)
    zip.extend_from_slice(&[0x50, 0x4b, 0x03, 0x04]); // signature
    zip.extend_from_slice(&[20, 0]); // version needed (2.0)
    zip.extend_from_slice(&[0, 0]); // bit flag
    zip.extend_from_slice(&[0, 0]); // compression method (0 = store)
    zip.extend_from_slice(&[0, 0, 0, 0]); // mod time/date
    zip.extend_from_slice(&[0, 0, 0, 0]); // crc-32 (0 for dummy test)
    let comp_size = (uncompressed_content.len() as u32).to_le_bytes();
    zip.extend_from_slice(&comp_size); // compressed size
    zip.extend_from_slice(&comp_size); // uncompressed size
    let name_len = (filename.len() as u16).to_le_bytes();
    zip.extend_from_slice(&name_len); // file name length
    zip.extend_from_slice(&[0, 0]); // extra field length
    zip.extend_from_slice(filename.as_bytes()); // file name
    zip.extend_from_slice(uncompressed_content); // content

    let cd_offset = zip.len() as u32;

    // 2. Central directory file header (PK\x01\x02)
    let cd_start = zip.len();
    zip.extend_from_slice(&[0x50, 0x4b, 0x01, 0x02]); // signature
    zip.extend_from_slice(&[20, 0]); // version made by
    zip.extend_from_slice(&[20, 0]); // version needed
    zip.extend_from_slice(&[0, 0]); // bit flag
    zip.extend_from_slice(&[0, 0]); // method
    zip.extend_from_slice(&[0, 0, 0, 0]); // time
    zip.extend_from_slice(&[0, 0, 0, 0]); // crc
    zip.extend_from_slice(&comp_size); // compressed size
    zip.extend_from_slice(&comp_size); // uncompressed size
    zip.extend_from_slice(&name_len); // name len
    zip.extend_from_slice(&[0, 0]); // extra len
    zip.extend_from_slice(&[0, 0]); // comment len
    zip.extend_from_slice(&[0, 0]); // disk start
    zip.extend_from_slice(&[0, 0]); // internal attrs
    zip.extend_from_slice(&[0, 0, 0, 0]); // external attrs
    zip.extend_from_slice(&[0, 0, 0, 0]); // local header offset (0)
    zip.extend_from_slice(filename.as_bytes());
    let cd_size = (zip.len() - cd_start) as u32;

    // 3. End of central directory record (PK\x05\x06)
    zip.extend_from_slice(&[0x50, 0x4b, 0x05, 0x06]);
    zip.extend_from_slice(&[0, 0]); // disk number
    zip.extend_from_slice(&[0, 0]); // cd start disk
    zip.extend_from_slice(&[1, 0]); // entries on this disk (1)
    zip.extend_from_slice(&[1, 0]); // total entries (1)
    zip.extend_from_slice(&cd_size.to_le_bytes()); // cd size
    zip.extend_from_slice(&cd_offset.to_le_bytes()); // cd offset
    zip.extend_from_slice(&[0, 0]); // comment len

    zip
}

#[test]
fn test_zip_limits_normal() {
    let content = b"id,price,qty\n1,100.5,10\n2,101.0,20\n";
    let zip_bytes = make_test_zip("bars.csv", content);

    let limits = ZipLimits::default();
    let summary = validate_zip_archive(&zip_bytes, &limits).expect("valid zip should pass");

    assert_eq!(summary.total_entries, 1);
    assert_eq!(summary.uncompressed_size, content.len() as u64);
}

#[test]
fn test_zip_limits_size_exceeded() {
    let content = vec![b'A'; 2000];
    let zip_bytes = make_test_zip("big.txt", &content);

    // Set max uncompressed limit to 1000 bytes
    let limits = ZipLimits { max_uncompressed_bytes: 1000, ..ZipLimits::default() };

    let res = validate_zip_archive(&zip_bytes, &limits);
    match res {
        Err(InputLimitError::ZipTooLarge { uncompressed, limit }) => {
            assert_eq!(uncompressed, 2000);
            assert_eq!(limit, 1000);
        }
        other => panic!("Expected ZipTooLarge, got {other:?}"),
    }
}

#[test]
fn test_zip_limits_bomb_ratio_exceeded() {
    // Simulate zip bomb where declared uncompressed is huge compared to compressed
    let mut zip_bytes = make_test_zip("bomb.txt", b"small");
    // Tamper with uncompressed size field in Central Directory to simulate 1000:1 ratio
    let cd_eocd_idx = zip_bytes.len() - 22;
    let cd_offset = u32::from_le_bytes([
        zip_bytes[cd_eocd_idx + 16],
        zip_bytes[cd_eocd_idx + 17],
        zip_bytes[cd_eocd_idx + 18],
        zip_bytes[cd_eocd_idx + 19],
    ]) as usize;

    let huge_uncompressed: u32 = 500_000;
    zip_bytes[cd_offset + 24..cd_offset + 28].copy_from_slice(&huge_uncompressed.to_le_bytes());

    let limits =
        ZipLimits { max_uncompressed_bytes: 10_000_000, max_compression_ratio: 50, ..ZipLimits::default() };

    let res = validate_zip_archive(&zip_bytes, &limits);
    match res {
        Err(InputLimitError::ZipBombRatioExceeded { ratio, limit }) => {
            assert!(ratio > 50);
            assert_eq!(limit, 50);
        }
        other => panic!("Expected ZipBombRatioExceeded, got {other:?}"),
    }
}

#[test]
fn test_parquet_limits() {
    let limits = ParquetLimits { max_rows: 1_000_000, max_columns: 100 };

    assert!(validate_parquet_dimensions(500_000, 50, &limits).is_ok());

    // Exceed rows
    let row_err = validate_parquet_dimensions(2_000_000, 50, &limits);
    assert!(matches!(
        row_err,
        Err(InputLimitError::ParquetTooManyRows { rows: 2_000_000, limit: 1_000_000 })
    ));

    // Exceed columns
    let col_err = validate_parquet_dimensions(500_000, 150, &limits);
    assert!(matches!(col_err, Err(InputLimitError::ParquetTooManyColumns { cols: 150, limit: 100 })));
}

#[tokio::test]
async fn test_regex_time_budget_stops_redos() {
    // When an evaluation exceeds the timeout budget, SafeRegex must fail with RegexTimeout.
    // The regex crate is linear-time, so the input has to be genuinely slow rather than
    // classically catastrophic: `a(?:a|b){20}` needs ~2^20 DFA states, which overflows the
    // lazy DFA cache and falls back to the NFA (~200 ms per MB). That is far beyond any
    // timer granularity (Windows ticks at up to ~16 ms), unlike a prefiltered scan for a
    // literal that is absent, which finishes in microseconds.
    let safe_re =
        SafeRegex::new(r"(?:a|b)*a(?:a|b){20}c", Duration::from_millis(1)).expect("Valid regex syntax");

    let mut state = 0x9E37_79B9_7F4A_7C15_u64;
    let large_input: String = (0..1_000_000)
        .map(|_| {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            if state & 1 == 0 {
                'a'
            } else {
                'b'
            }
        })
        .collect();

    let res = safe_re.is_match(&large_input).await;
    match res {
        Err(InputLimitError::RegexTimeout { .. }) => {}
        other => panic!("Expected RegexTimeout, got {other:?}"),
    }
}

#[tokio::test]
async fn test_regex_normal_within_budget() {
    let safe_re =
        SafeRegex::new(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$", Duration::from_millis(50))
            .unwrap();

    let matched = safe_re.is_match("user.test@spectralabs.io").await.unwrap();
    assert!(matched);

    let not_matched = safe_re.is_match("invalid-email").await.unwrap();
    assert!(!not_matched);
}

/// Patterns that make backtracking engines take exponential time (classic ReDoS) are linear for
/// the `regex` crate: each finishes well within its budget on 100,000 characters crafted to
/// defeat them, and says no.
#[tokio::test]
async fn test_regex_catastrophic_backtracking_patterns_finish_within_budget() {
    let budget = Duration::from_secs(2);
    let evil = format!("{}!", "a".repeat(100_000));
    for pattern in [r"^(a+)+$", r"^(a|aa)*$", r"^(a|a?)+$", r"^(\w+\s?)*$", r"(.*a){12}!b"] {
        let re = SafeRegex::new(pattern, budget).expect(pattern);
        let started = std::time::Instant::now();
        let res = re.is_match(&evil).await;
        assert_eq!(res, Ok(false), "{pattern}");
        assert!(started.elapsed() < budget, "{pattern} took {:?}", started.elapsed());
    }
}

/// Patterns too big to compile cheaply, and inputs too big to match, are refused before any work.
#[tokio::test]
async fn test_regex_oversized_patterns_and_inputs_are_refused() {
    let budget = Duration::from_millis(50);
    // 22 bytes that compile to a million-state program.
    assert!(matches!(SafeRegex::new(r"(?:a{1000}){1000}", budget), Err(InputLimitError::RegexInvalid(_))));
    // Nested deeper than allowed.
    let deep = format!("{}a{}", "(".repeat(40), ")".repeat(40));
    assert!(matches!(SafeRegex::new(deep, budget), Err(InputLimitError::RegexInvalid(_))));
    // Longer than allowed.
    assert!(matches!(
        SafeRegex::new("a".repeat(2_000), budget),
        Err(InputLimitError::RegexTooLong { len: 2_000, limit: 1_024 })
    ));
    // Input over the cap.
    let re = SafeRegex::new("a", budget).unwrap();
    let huge = "b".repeat(2 << 20);
    assert!(matches!(re.is_match(&huge).await, Err(InputLimitError::RegexInputTooLong { .. })));
}

#[test]
fn test_regex_sync_matching_and_input_cap() {
    let budget = Duration::from_millis(50);
    let re = SafeRegex::new(r"^[A-Z0-9.\-]+$", budget).unwrap();

    assert_eq!(re.is_match_sync("AAPL"), Ok(true));
    assert_eq!(re.is_match_sync("BRK.B"), Ok(true));
    assert_eq!(re.is_match_sync("invalid symbol!"), Ok(false));

    let huge = "A".repeat(2 << 20);
    assert!(matches!(re.is_match_sync(&huge), Err(InputLimitError::RegexInputTooLong { .. })));
}
