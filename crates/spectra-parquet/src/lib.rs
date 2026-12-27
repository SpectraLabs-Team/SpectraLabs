//! Spectra Labs Parquet ingestion and export service (M1b task 9 part B).
//!
//! Provides streaming row-group based ingestion and export of market data datasets
//! in Apache Parquet format while preserving exact-decimal rules and dataset identity parity.

#![deny(unsafe_code)]

pub mod indian_lake;
pub mod reader;
pub mod writer;

pub use indian_lake::{
    build_clean_indian_dataset, find_indian_lake_spec, indian_lake_catalog, list_materialized_symbols,
    IndianDataLake, IndianLakeDatasetSpec, ReplayTelemetry,
};

pub use reader::{
    load_parquet, load_parquet_file, parquet_dimensions, parquet_total_rows, preview_parquet, report_parquet,
    report_parquet_file, run_backtest_from_parquet_file,
};
pub use writer::export_parquet;
