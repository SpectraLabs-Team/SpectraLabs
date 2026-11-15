//! CSV upload bytes through every reader the Studio uses: the content check, the loader, the
//! lenient quality report and the preview. None may panic.
#![no_main]

use libfuzzer_sys::fuzz_target;
use spectra_data::{
    load_csv, preview_csv, report_csv_reader, validate_text_upload, CsvOptions, InvalidRowPolicy,
};

fuzz_target!(|data: &[u8]| {
    let _ = validate_text_upload(data, spectra_data::DEFAULT_MAX_FILE_SIZE);
    for on_invalid in [InvalidRowPolicy::Reject, InvalidRowPolicy::Skip] {
        let opt = CsvOptions { on_invalid, ..CsvOptions::default() };
        let _ = load_csv(data, &opt);
        let _ = preview_csv(data, &opt, 20);
    }
    let _ = report_csv_reader(data, &CsvOptions::default());
});
