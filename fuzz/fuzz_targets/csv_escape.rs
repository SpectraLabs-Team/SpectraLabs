//! CSV export escaping: a cell never starts with a character a spreadsheet reads as a formula,
//! and escaping only ever prefixes a quote.
#![no_main]

use libfuzzer_sys::fuzz_target;
use spectra_data::escape_csv_cell;

fuzz_target!(|cell: &str| {
    let out = escape_csv_cell(cell);
    assert!(!out.starts_with(['=', '+', '-', '@', '\t', '\r']), "{cell:?} escaped to {out:?}");
    assert!(out == cell || out == format!("'{cell}"), "{cell:?} escaped to {out:?}");
});
