//! Parquet upload bytes through the loader, the lenient report and the preview. No panic may
//! escape them, and the footer limits must stop oversized files before they are decoded.
//!
//! The parquet crate asserts on some malformed pages, and spectra_parquet contains those panics
//! (`guarded`) and returns a "corrupt file" error, which is what production relies on. libFuzzer's
//! panic hook would abort on the contained panic too, so `init` replaces it with a silent one: a
//! panic that escapes spectra_parquet still aborts, through libfuzzer-sys's own catch_unwind.
#![no_main]

use bytes::Bytes;
use libfuzzer_sys::fuzz_target;
use spectra_data::{verify_parquet_magic, CsvOptions};

fuzz_target!(init: std::panic::set_hook(Box::new(|_| {})), |data: &[u8]| {
    let _ = verify_parquet_magic(data);
    let opt = CsvOptions::default();
    let _ = spectra_parquet::load_parquet(Bytes::copy_from_slice(data), &opt, None);
    let _ = spectra_parquet::report_parquet(Bytes::copy_from_slice(data), &opt);
    let _ = spectra_parquet::preview_parquet(data, &opt, 20);
});
