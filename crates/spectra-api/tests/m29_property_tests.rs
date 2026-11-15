//! M29 property tests for the parsers that take untrusted files or text.
//!
//! The same inputs as `docs/security/input-inventory.md` and
//! `spectra-data/tests/m29_corpus_test.rs`, generated instead of hand-picked:
//! CSV import (as `ingest` runs it: content check, then the streaming loader),
//! the ingest job payload and its settings, Parquet uploads (magic sniff, row
//! count, loader, report, preview), the formula DSL used by alerts, and the
//! CSV export escape helpers. Every property is "never panics"; the escape
//! helpers must also never emit a cell that starts with a formula character.
//!
//! These live here, not in spectra-data or spectra-research, because those
//! crates are standard-library only (`scripts/check_std_only.py`) and proptest
//! is a third-party crate. Case counts are fixed so the file runs in a few
//! seconds under `cargo test --workspace`, debug and release.

use axum::body::Bytes;
use proptest::prelude::*;
use spectra_api::ingest::IngestPayload;
use spectra_data::{
    escape_csv_cell, escape_csv_row, load_csv, load_csv_reader, report_csv_reader, validate_text_upload,
    verify_parquet_magic, CsvOptions, InvalidRowPolicy,
};

/// Characters a spreadsheet may read as the start of a formula.
const FORMULA_START: &[char] = &['=', '+', '-', '@', '\t', '\r'];

const SEED_CSV: &[u8] = b"timestamp,open,high,low,close,volume,symbol\n\
2024-01-02 09:30:00Z,185.50,186.00,185.00,185.75,10000,AAPL\n\
2024-01-02 09:31:00Z,185.75,186.25,185.50,186.00,15000,AAPL\n\
2024-01-02 09:30:00Z,375.00,376.50,374.50,376.00,8000,MSFT\n";

fn config(cases: u32) -> ProptestConfig {
    ProptestConfig { cases, failure_persistence: None, ..ProptestConfig::default() }
}

/// Strings biased towards what the escape helper has to catch: an optional
/// run of padding, then a trigger character, then anything.
fn cell() -> impl Strategy<Value = String> {
    prop_oneof![
        any::<String>(),
        (
            "[ \\x0B\\x0C\\t\\r\\n\u{A0}]{0,4}",
            prop::sample::select(vec!['=', '+', '-', '@', '\t', '\r', '%', '\'', '"', 'A', '1']),
            ".{0,16}"
        )
            .prop_map(|(pad, c, rest)| format!("{pad}{c}{rest}")),
    ]
}

/// CSV-shaped text: header and rows built from a small alphabet of the
/// characters the record reader treats specially, so quoting, delimiters and
/// line endings collide far more often than in random bytes.
fn csv_like() -> impl Strategy<Value = Vec<u8>> {
    let field = prop_oneof![
        "[A-Za-z0-9 .:\"',;\\t\\r\\n=+@-]{0,12}",
        Just("2024-01-02 09:30:00Z".to_string()),
        Just("185.50".to_string()),
        Just("NaN".to_string()),
        Just("-Infinity".to_string()),
        Just("1e309".to_string()),
    ];
    let header = prop_oneof![
        Just("timestamp,open,high,low,close,volume,symbol".to_string()),
        Just("timestamp,symbol,close".to_string()),
        "[a-z,;\"]{0,40}",
    ];
    let row = prop::collection::vec(field, 0..9).prop_map(|f| f.join(","));
    let ending = prop::sample::select(vec!["\n", "\r\n", "\r", ""]);
    (header, prop::collection::vec((row, ending.clone()), 0..12), prop::bool::ANY).prop_map(
        |(h, rows, bom)| {
            let mut out = if bom { vec![0xEF, 0xBB, 0xBF] } else { Vec::new() };
            out.extend_from_slice(h.as_bytes());
            out.push(b'\n');
            for (r, end) in rows {
                out.extend_from_slice(r.as_bytes());
                out.extend_from_slice(end.as_bytes());
            }
            out
        },
    )
}

/// The ingest worker's CSV path: content check on the first 4 KiB, then the
/// streaming loader, then (on refusal) the lenient report reader.
fn ingest_csv(bytes: &[u8], opt: &CsvOptions) {
    let sample = &bytes[..bytes.len().min(4096)];
    if validate_text_upload(sample, spectra_data::DEFAULT_MAX_FILE_SIZE).is_err() {
        return;
    }
    let mut reader = bytes;
    if load_csv_reader(&mut reader, opt, Some(&mut |_| true)).is_err() {
        let _ = report_csv_reader(bytes, opt);
    }
}

fn json_leaf() -> impl Strategy<Value = serde_json::Value> {
    prop_oneof![
        Just(serde_json::Value::Null),
        any::<bool>().prop_map(serde_json::Value::from),
        any::<i64>().prop_map(serde_json::Value::from),
        any::<f64>().prop_map(serde_json::Value::from),
        ".{0,8}".prop_map(serde_json::Value::from),
        prop::sample::select(vec![",", ";", "\t", "|", "\"", "", "ab", "iso8601", "UTC", "XNYS", "AAPL"])
            .prop_map(serde_json::Value::from),
    ]
}

/// Settings documents: mostly the real field names (and `columns` /
/// `quality` keys) with arbitrary values, sometimes unknown keys.
fn settings() -> impl Strategy<Value = serde_json::Value> {
    let key = prop::sample::select(vec![
        "delimiter",
        "time_format",
        "utc_offset_minutes",
        "timezone",
        "exchange",
        "columns",
        "default_symbol",
        "skip_bad_rows",
        "quality",
        "timestamp",
        "open",
        "close",
        "symbol",
        "gap_factor",
        "outlier_z",
        "stale_run",
        "unknown",
    ])
    .prop_map(str::to_string);
    let value = json_leaf().prop_recursive(3, 24, 6, move |inner| {
        prop_oneof![
            prop::collection::vec(inner.clone(), 0..4).prop_map(serde_json::Value::from),
            prop::collection::btree_map(key.clone(), inner, 0..6)
                .prop_map(|m| serde_json::Value::Object(m.into_iter().collect())),
        ]
    });
    prop_oneof![
        value.clone(),
        prop::collection::btree_map(
            prop::sample::select(vec![
                "delimiter",
                "time_format",
                "columns",
                "skip_bad_rows",
                "quality",
                "x"
            ])
            .prop_map(str::to_string),
            value,
            0..8
        )
        .prop_map(|m| serde_json::Value::Object(m.into_iter().collect()))
    ]
}

fn seed_parquet() -> Vec<u8> {
    let ds = load_csv(SEED_CSV, &CsvOptions::default()).expect("seed CSV loads");
    let mut buf = Vec::new();
    spectra_parquet::export_parquet(&ds, &mut buf).expect("seed Parquet writes");
    buf
}

/// A valid Parquet file with bytes overwritten, truncated, or both.
fn mutated_parquet() -> impl Strategy<Value = Vec<u8>> {
    let seed = seed_parquet();
    let len = seed.len();
    (prop::collection::vec((0..len, any::<u8>()), 0..12), prop::option::of(0..=len)).prop_map(
        move |(edits, cut)| {
            let mut bytes = seed.clone();
            for (i, b) in edits {
                bytes[i] = b;
            }
            if let Some(n) = cut {
                bytes.truncate(n);
            }
            bytes
        },
    )
}

/// The ingest worker's Parquet path: magic sniff, row count from the footer,
/// the loader and (on refusal) the report, all on a file on disk; plus the
/// in-memory preview the upload page uses.
fn ingest_parquet(bytes: &[u8], dir: &std::path::Path, case: usize) {
    let opt = CsvOptions::default();
    let _ = spectra_parquet::preview_parquet(bytes, &opt, 5);
    let _ = spectra_parquet::load_parquet(Bytes::copy_from_slice(bytes), &opt, None);
    if verify_parquet_magic(bytes).is_err() {
        return;
    }
    let path = dir.join(format!("case-{case}.parquet"));
    std::fs::write(&path, bytes).expect("temp file writes");
    let _ = spectra_parquet::parquet_total_rows(&path);
    if spectra_parquet::load_parquet_file(&path, &opt, Some(&mut |_| true)).is_err() {
        let _ = spectra_parquet::report_parquet_file(&path, &opt);
    }
    let _ = std::fs::remove_file(&path);
}

/// Formula-shaped text from the DSL's own tokens.
fn formula() -> impl Strategy<Value = String> {
    let token = prop::sample::select(vec![
        "Close", "Open", "High", "Low", "Volume", "Mov", "Ref", "AND", "OR", "NOT", "(", ")", ",", "+", "-",
        "*", "/", ">", "<", ">=", "<=", "==", "!=", "=", "1", "0", "-1", "10", "1.5", ".5", "\"", "'", " ",
    ]);
    prop::collection::vec(token, 0..40).prop_map(|t| t.concat())
}

proptest! {
    #![proptest_config(config(4096))]

    #[test]
    fn escape_csv_cell_never_starts_with_formula_char(s in cell()) {
        let out = escape_csv_cell(&s);
        prop_assert!(
            !out.starts_with(FORMULA_START),
            "escape_csv_cell({s:?}) = {out:?} starts with a formula character"
        );
        prop_assert!(out == s || out == format!("'{s}"), "escape_csv_cell({s:?}) changed the text: {out:?}");
    }

    #[test]
    fn escape_csv_row_never_starts_with_formula_char(row in prop::collection::vec(cell(), 0..8)) {
        let out = escape_csv_row(row.iter().map(String::as_str));
        prop_assert_eq!(out.len(), row.len());
        for (s, o) in row.iter().zip(&out) {
            prop_assert!(!o.starts_with(FORMULA_START), "{s:?} escaped to {o:?}");
        }
    }
}

proptest! {
    #![proptest_config(config(1024))]

    #[test]
    fn validate_text_upload_never_panics(bytes in prop::collection::vec(any::<u8>(), 0..512), max in 0usize..600) {
        if let Ok(text) = validate_text_upload(&bytes, max) {
            prop_assert!(bytes.len() <= max);
            prop_assert!(!text.contains('\0'));
        }
    }

    #[test]
    fn verify_parquet_magic_never_panics(bytes in prop::collection::vec(any::<u8>(), 0..16)) {
        prop_assert_eq!(verify_parquet_magic(&bytes).is_ok(), bytes.starts_with(b"PAR1"));
    }

    #[test]
    fn formula_parser_never_panics(src in prop_oneof![formula(), ".{0,64}"]) {
        let _ = spectra_research::parse_formula(&src);
    }
}

proptest! {
    #![proptest_config(config(512))]

    #[test]
    fn csv_import_never_panics_on_arbitrary_bytes(bytes in prop::collection::vec(any::<u8>(), 0..1024)) {
        ingest_csv(&bytes, &CsvOptions::default());
    }

    #[test]
    fn csv_import_never_panics_on_csv_like_text(
        bytes in csv_like(),
        delimiter in prop::sample::select(vec![b',', b';', b'\t', b'|']),
        skip in any::<bool>(),
    ) {
        let on_invalid = if skip { InvalidRowPolicy::Skip } else { InvalidRowPolicy::Reject };
        ingest_csv(&bytes, &CsvOptions { delimiter, on_invalid, ..CsvOptions::default() });
    }

    #[test]
    fn ingest_payload_never_panics(
        settings in settings(),
        name in ".{0,12}",
        csv in csv_like(),
    ) {
        let payload = serde_json::json!({
            "upload_id": "00000000-0000-4000-8000-000000000000",
            "dataset_name": name,
            "settings": settings,
            "request_id": "proptest",
        });
        // Whatever settings parse to, the loader must cope with them.
        if let Ok(p) = IngestPayload::from_json(&payload) {
            ingest_csv(&csv, &p.options);
        }
    }
}

proptest! {
    #![proptest_config(config(256))]

    #[test]
    fn parquet_upload_never_panics_on_corrupted_files(bytes in mutated_parquet(), case in any::<usize>()) {
        let dir = std::env::temp_dir().join(format!("spectra-m29-proptest-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        ingest_parquet(&bytes, &dir, case);
    }

    #[test]
    fn parquet_upload_never_panics_on_arbitrary_bytes(
        tail in prop::collection::vec(any::<u8>(), 0..256),
        magic in any::<bool>(),
        case in any::<usize>(),
    ) {
        let mut bytes = if magic { b"PAR1".to_vec() } else { Vec::new() };
        bytes.extend_from_slice(&tail);
        if magic {
            bytes.extend_from_slice(b"PAR1");
        }
        let dir = std::env::temp_dir().join(format!("spectra-m29-proptest-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("temp dir");
        ingest_parquet(&bytes, &dir, case);
    }
}

proptest! {
    #![proptest_config(config(64))]

    /// Alerts take formulas from users; nesting must be refused or parsed, not
    /// overflow the stack.
    #[test]
    fn formula_parser_survives_deep_nesting(depth in 1usize..20_000) {
        let src = format!("{}Close{}", "(".repeat(depth), ")".repeat(depth));
        let _ = spectra_research::parse_formula(&src);
    }
}
