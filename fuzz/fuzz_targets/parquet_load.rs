//! Parquet upload bytes through the loader, the lenient report and the preview. None may panic,
//! and the footer limits must stop oversized files before they are decoded.
#![no_main]

use bytes::Bytes;
use libfuzzer_sys::fuzz_target;
use spectra_data::{verify_parquet_magic, CsvOptions};

fuzz_target!(|data: &[u8]| {
    let _ = verify_parquet_magic(data);
    let opt = CsvOptions::default();
    let _ = spectra_parquet::load_parquet(Bytes::copy_from_slice(data), &opt, None);
    let _ = spectra_parquet::report_parquet(Bytes::copy_from_slice(data), &opt);
    let _ = spectra_parquet::preview_parquet(data, &opt, 20);
});
