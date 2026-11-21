//! Spectra Labs Data Studio: exact CSV ingest, data-quality reports and a
//! content-addressed dataset store. Ported from the C++ reference
//! (`quantforge` v0.6.0 `data` and `datastore`); dataset ids, quality reports
//! and the on-disk format are identical.

pub mod adjustment;
pub mod calendar;
pub mod chart;
pub mod dataset;
pub mod datastore;
pub mod edgar;
pub mod events;
pub mod fundamentals;
mod records;
pub mod report;
pub mod security;
pub mod settings;
pub mod time;
pub mod timezone;

pub use adjustment::{adjust_dataset, adjust_symbol_bars, ActionKind, CorporateAction};
pub use calendar::Exchange;
pub use chart::{chart_points, ChartPoint};
pub use dataset::{
    append_bars, append_bars_with_options, assess_quality, compute_dataset_id, derive_dataset,
    format_quality_report, load_csv, load_csv_file, load_csv_reader, preview_csv, report_csv_reader,
    CsvOptions, CsvPreview, DataQualityReport, Dataset, DatasetInfo, InvalidRowPolicy, RowIssue, SymbolStats,
    SymbolTable,
};
pub use datastore::{hash_holdout_slice, verify_holdout_slice_hash, DataStore};
pub use events::{
    calculate_factor_beta, EarningsEvent, EventStore, MacroObservation, MacroRelease, NewsItem,
};
pub use fundamentals::{
    FundamentalRecord, FundamentalsProvider, ListingStatus, MockFundamentalsProvider,
    PointInTimeFundamentalsStore, QuarantinedFundamental, SymbolMaster, SymbolMetadata,
};
pub use report::{preview_json, quality_report_json};
pub use security::{
    check_workspace_quota, escape_csv_cell, escape_csv_row, sanitize_filename, validate_finite,
    validate_text_upload, verify_parquet_magic, SecurityError, DEFAULT_MAX_COLUMNS,
    DEFAULT_MAX_DECOMPRESSED_SIZE, DEFAULT_MAX_FIELD_LENGTH, DEFAULT_MAX_FILE_SIZE, DEFAULT_MAX_ROWS,
    DEFAULT_MAX_UPLOADS_PER_DAY, DEFAULT_MAX_USER_STORAGE,
};
pub use settings::{parse_settings, settings_json, suggest, SettingsError, Suggestions};
pub use time::{format_timestamp, parse_fixed, parse_timestamp, ParsedTime, TimeFormat, TimeOptions};
pub use timezone::Timezone;
