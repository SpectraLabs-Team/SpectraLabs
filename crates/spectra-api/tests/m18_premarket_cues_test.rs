//! M18: Pre-Market Intelligence Card test suite (GIFT Nifty & macro cues).

use chrono::{TimeZone, Utc};
use spectra_api::macro_cues_api::{
    build_premarket_cues, compute_market_hours, evaluate_gap_prediction, GiftNiftyCue, GlobalMacroCue,
};

#[test]
fn test_market_hours_ist_countdown_and_phases() {
    // 1. Overnight test: 03:00 UTC = 08:30:00 IST (30 minutes before 9:00 AM)
    let t_overnight = Utc.with_ymd_and_hms(2026, 11, 23, 3, 0, 0).unwrap();
    let hours_overnight = compute_market_hours(t_overnight);
    assert_eq!(hours_overnight.session_phase, "overnight");
    assert_eq!(hours_overnight.seconds_to_pre_market, 1800); // 30 mins = 1800s
    assert_eq!(hours_overnight.seconds_to_regular_open, 2700); // 45 mins = 2700s
    assert!(hours_overnight.current_time_ist.contains("08:30:00 IST"));

    // 2. Pre-market test: 03:35 UTC = 09:05:00 IST (during 9:00 to 9:15 pre-market)
    let t_premarket = Utc.with_ymd_and_hms(2026, 11, 23, 3, 35, 0).unwrap();
    let hours_premarket = compute_market_hours(t_premarket);
    assert_eq!(hours_premarket.session_phase, "pre_market");
    assert_eq!(hours_premarket.seconds_to_pre_market, 0);
    assert_eq!(hours_premarket.seconds_to_regular_open, 600); // 10 mins = 600s
    assert!(hours_premarket.current_time_ist.contains("09:05:00 IST"));

    // 3. Regular market test: 05:00 UTC = 10:30:00 IST
    let t_regular = Utc.with_ymd_and_hms(2026, 11, 23, 5, 0, 0).unwrap();
    let hours_regular = compute_market_hours(t_regular);
    assert_eq!(hours_regular.session_phase, "regular_open");
    assert_eq!(hours_regular.seconds_to_pre_market, 0);
    assert_eq!(hours_regular.seconds_to_regular_open, 0);

    // 4. Market closed test: 11:00 UTC = 16:30:00 IST (after 15:30)
    let t_closed = Utc.with_ymd_and_hms(2026, 11, 23, 11, 0, 0).unwrap();
    let hours_closed = compute_market_hours(t_closed);
    assert_eq!(hours_closed.session_phase, "market_closed");
}

#[test]
fn test_gap_prediction_scenarios() {
    let macro_cue = GlobalMacroCue {
        us_10y_yield: 4.40,
        us_10y_change_bps: -2.5,
        brent_crude: 72.80,
        brent_crude_change_pct: -0.45,
        dxy_index: 106.10,
        dxy_change_pct: -0.20,
        sp500_futures_change_pct: 0.35,
        nikkei_change_pct: 0.60,
    };

    // Scenario A: Bullish GIFT Nifty (+85 pts / +0.35%)
    let bullish_gift = GiftNiftyCue {
        level: 24_185.0,
        change: 85.0,
        change_pct: 0.35,
        prev_close: 24_100.0,
        spot_reference: 24_140.0,
        spread_basis_bps: 18.6,
        status: "Trading / Active".into(),
    };
    let pred_bullish = evaluate_gap_prediction(&bullish_gift, &macro_cue);
    assert_eq!(pred_bullish.sentiment, "gap_up");
    assert!(pred_bullish.expected_points_min > 0.0);
    assert!(pred_bullish.expected_points_max > pred_bullish.expected_points_min);
    assert!(pred_bullish.probability_pct >= 80.0);
    assert!(pred_bullish.summary_headline.contains("Bullish opening gap"));
    assert_eq!(pred_bullish.key_drivers.len(), 4);

    // Scenario B: Bearish GIFT Nifty (-110 pts / -0.46%)
    let bearish_gift = GiftNiftyCue {
        level: 23_990.0,
        change: -110.0,
        change_pct: -0.46,
        prev_close: 24_100.0,
        spot_reference: 24_080.0,
        spread_basis_bps: -37.4,
        status: "Trading / Active".into(),
    };
    let pred_bearish = evaluate_gap_prediction(&bearish_gift, &macro_cue);
    assert_eq!(pred_bearish.sentiment, "gap_down");
    assert!(pred_bearish.expected_points_min < 0.0);
    assert!(
        pred_bearish.expected_points_max < pred_bearish.expected_points_min
            || pred_bearish.expected_points_max <= 0.0
    );
    assert!(pred_bearish.probability_pct >= 80.0);
    assert!(pred_bearish.summary_headline.contains("Bearish opening gap"));

    // Scenario C: Flat / Neutral (+12 pts / +0.05%)
    let flat_gift = GiftNiftyCue {
        level: 24_112.0,
        change: 12.0,
        change_pct: 0.05,
        prev_close: 24_100.0,
        spot_reference: 24_105.0,
        spread_basis_bps: 2.9,
        status: "Trading / Active".into(),
    };
    let pred_flat = evaluate_gap_prediction(&flat_gift, &macro_cue);
    assert_eq!(pred_flat.sentiment, "flat");
    assert_eq!(pred_flat.expected_points_min, -25.0);
    assert_eq!(pred_flat.expected_points_max, 25.0);
    assert!(pred_flat.summary_headline.contains("flat"));
}

#[test]
fn test_build_premarket_cues_snapshot() {
    let now = Utc.with_ymd_and_hms(2026, 11, 23, 3, 10, 0).unwrap();
    let cues = build_premarket_cues(now);

    assert_eq!(cues.gift_nifty.level, 24_185.0);
    assert_eq!(cues.gift_nifty.change, 85.0);
    assert_eq!(cues.global_macro.us_10y_yield, 4.41);
    assert_eq!(cues.gap_prediction.sentiment, "gap_up");
    assert_eq!(cues.market_hours.session_phase, "overnight");
    assert!(!cues.as_of.is_empty());
}
