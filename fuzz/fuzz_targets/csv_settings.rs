//! An ingest job's settings document and file together: the input is `settings JSON`, a NUL
//! byte, then the file. Whatever options the settings parse to, loading must not panic.
#![no_main]

use libfuzzer_sys::fuzz_target;
use spectra_core::Json;
use spectra_data::{load_csv, parse_settings};

fuzz_target!(|data: &[u8]| {
    let (settings, file) = match data.iter().position(|&b| b == 0) {
        Some(at) => (&data[..at], &data[at + 1..]),
        None => (data, &[][..]),
    };
    let Ok(text) = std::str::from_utf8(settings) else { return };
    let Ok(doc) = Json::parse(text) else { return };
    if let Ok(opt) = parse_settings(&doc) {
        let _ = load_csv(file, &opt);
    }
});
