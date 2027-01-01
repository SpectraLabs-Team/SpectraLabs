//! Tests for M43: FRED API connector, Macro Sensitivity Matrix, and Macro Series.

use spectra_api::macro_api::{
    build_macro_series_snapshot, build_sensitivity_matrix, parse_and_ingest_fred_observations,
};
use spectra_data::EventStore;

#[test]
fn test_fred_observations_parsing_and_pit_isolation() {
    let mut store = EventStore::new();
    let sample_fred_json = r#"{
        "realtime_start": "2026-11-20",
        "realtime_end": "2026-11-20",
        "observation_start": "2026-11-15",
        "observation_end": "2026-11-20",
        "units": "lin",
        "output_type": 1,
        "file_type": "json",
        "count": 5,
        "offset": 0,
        "limit": 1000,
        "observations": [
            {"date": "2026-11-15", "value": "4.45"},
            {"date": "2026-11-16", "value": "."},
            {"date": "2026-11-17", "value": "4.48"},
            {"date": "2026-11-18", "value": "4.43"},
            {"date": "2026-11-19", "value": "4.41"}
        ]
    }"#;

    let ingested = parse_and_ingest_fred_observations("DGS10", sample_fred_json.as_bytes(), &mut store)
        .expect("parsing FRED json should succeed");

    // Missing "." date is filtered out; 4 valid numbers ingested
    assert_eq!(ingested, 4);

    let observations = store.get_macro_observations("DGS10", i64::MAX);
    assert_eq!(observations.len(), 4);
    assert_eq!(observations[0].value, 4.45);
    assert_eq!(observations[1].value, 4.48);
    assert_eq!(observations[3].value, 4.41);

    // Latest observation check
    let latest = store.get_latest_macro_observation("DGS10", i64::MAX).expect("latest observation exists");
    assert_eq!(latest.value, 4.41);
}

#[test]
fn test_build_macro_series_snapshot() {
    let snapshot = build_macro_series_snapshot();
    assert!(!snapshot.as_of.is_empty());
    assert_eq!(snapshot.series.len(), 6);

    // Check US 10Y Yield
    let dgs10 = snapshot.series.iter().find(|s| s.series_id == "DGS10").expect("DGS10 present");
    assert_eq!(dgs10.current_value, 4.41);
    assert_eq!(dgs10.unit, "%");
    assert_eq!(dgs10.sparkline.len(), 30);
    assert!(dgs10.publisher.contains("Federal Reserve"));

    // Check Brent Crude
    let brent = snapshot.series.iter().find(|s| s.series_id == "DCOILBRENTEU").expect("Brent present");
    assert_eq!(brent.current_value, 74.20);
    assert_eq!(brent.sparkline.len(), 30);

    // Check DXY
    let dxy = snapshot.series.iter().find(|s| s.series_id == "DTWEXBGS").expect("DXY present");
    assert_eq!(dxy.current_value, 104.10);
    assert_eq!(dxy.sparkline.len(), 30);
}

#[test]
fn test_macro_factor_sensitivity_matrix_and_regimes() {
    // Test default universe
    let matrix = build_sensitivity_matrix(None);
    assert!(matrix.sensitivities.len() >= 10);
    assert!(matrix.regime_classification.contains("Tightening Yields + Softening Crude"));
    assert_eq!(matrix.fii_capital_bias, "Neutral-to-Bullish FII");

    // Reliance: positive crude beta (known symbol -> real sensitivities)
    let reliance = matrix.sensitivities.iter().find(|s| s.symbol == "RELIANCE").unwrap();
    assert!(reliance.beta_crude.unwrap() > 0.0);

    // TCS: negative yield beta (valuation compression from higher discount rate)
    let tcs = matrix.sensitivities.iter().find(|s| s.symbol == "TCS").unwrap();
    assert!(tcs.beta_yield.unwrap() < 0.0);
    assert!(tcs.beta_dxy.unwrap() > 0.0); // IT exporter benefits from stronger USD

    // D-007/F22: an unknown symbol has no fabricated sensitivities (null betas).
    let custom = build_sensitivity_matrix(Some(vec!["CUSTOMCO".into()]));
    assert_eq!(custom.sensitivities.len(), 1);
    assert_eq!(custom.sensitivities[0].symbol, "CUSTOMCO");
    assert_eq!(custom.sensitivities[0].sector, "Unknown");
    assert!(custom.sensitivities[0].beta_crude.is_none());
}
