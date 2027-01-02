//! Pre-Market Intelligence and Macro Cues Engine (M18 & M43).
//!
//! Provides:
//! - GIFT Nifty overnight cues (indicative open, net points, % move, spot basis spread)
//! - Global Macro Cues: US 10Y Yield, Brent Crude Oil, US Dollar Index (DXY), S&P 500 futures, Nikkei 225
//! - Opening Gap Prediction & Sentiment Gauge (Gap Up / Flat / Gap Down probability & points range)
//! - Market Hours timing and countdown seconds to 9:00 AM IST Pre-Market and 9:15 AM IST Regular Open.

use axum::response::Response;
use chrono::{DateTime, FixedOffset, NaiveTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::jobs_api::to_json;

/// GIFT Nifty overnight indicative cue.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct GiftNiftyCue {
    /// Indicative index level (e.g. 24,185.0).
    pub level: f64,
    /// Absolute points change vs previous close (e.g. +85.0).
    pub change: f64,
    /// Percentage change (e.g. +0.35%).
    pub change_pct: f64,
    /// Previous trading session close (e.g. 24,100.0).
    pub prev_close: f64,
    /// Spot Nifty index reference (e.g. 24,140.0).
    pub spot_reference: f64,
    /// Spread / basis in basis points against spot.
    pub spread_basis_bps: f64,
    /// Trading status indicator (e.g. "Trading / Active", "Settled").
    pub status: String,
}

/// Global macroeconomic cues.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct GlobalMacroCue {
    /// US 10-Year Treasury Yield percentage (e.g. 4.42%).
    pub us_10y_yield: f64,
    /// US 10-Year Yield change in basis points (e.g. -3.2 bps).
    pub us_10y_change_bps: f64,
    /// Brent Crude oil spot/futures in USD/bbl (e.g. 73.40).
    pub brent_crude: f64,
    /// Brent crude percentage change (e.g. +0.82%).
    pub brent_crude_change_pct: f64,
    /// US Dollar Index (DXY) level (e.g. 106.20).
    pub dxy_index: f64,
    /// DXY percentage change (e.g. -0.15%).
    pub dxy_change_pct: f64,
    /// S&P 500 E-mini futures percentage change (e.g. +0.22%).
    pub sp500_futures_change_pct: f64,
    /// Nikkei 225 index percentage change (e.g. +0.45%).
    pub nikkei_change_pct: f64,
}

/// Dynamic opening gap prediction and sentiment analysis.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct GapPrediction {
    /// Directional sentiment: "gap_up", "flat", or "gap_down".
    pub sentiment: String,
    /// Minimum expected gap points on Nifty 50.
    pub expected_points_min: f64,
    /// Maximum expected gap points on Nifty 50.
    pub expected_points_max: f64,
    /// Statistical confidence / probability score (0.0 to 100.0).
    pub probability_pct: f64,
    /// Concise human-readable market rationale summary.
    pub summary_headline: String,
    /// Key market drivers impacting the opening call.
    pub key_drivers: Vec<String>,
}

/// Indian market session timeline and countdown helpers (IST = UTC+5:30).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct MarketSessionHours {
    /// ISO 8601 string of current server time (UTC).
    pub server_time_utc: String,
    /// Current time formatted in IST `YYYY-MM-DD HH:MM:SS IST`.
    pub current_time_ist: String,
    /// Scheduled pre-market opening time `09:00:00 IST`.
    pub pre_market_open_time: String,
    /// Scheduled regular trading opening time `09:15:00 IST`.
    pub regular_open_time: String,
    /// Scheduled market closing time `15:30:00 IST`.
    pub regular_close_time: String,
    /// Seconds remaining until 9:00 AM IST pre-market bell (0 if past).
    pub seconds_to_pre_market: i64,
    /// Seconds remaining until 9:15 AM IST regular bell (0 if past).
    pub seconds_to_regular_open: i64,
    /// Current session phase: "overnight", "pre_market", "regular_open", or "market_closed".
    pub session_phase: String,
}

/// Comprehensive pre-market intelligence response.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct PreMarketCuesView {
    pub gift_nifty: GiftNiftyCue,
    #[serde(alias = "macro")]
    pub global_macro: GlobalMacroCue,
    pub gap_prediction: GapPrediction,
    pub market_hours: MarketSessionHours,
    pub as_of: String,
    /// F23: the GIFT Nifty level/status and gap probability are illustrative sample
    /// values, not a live overnight feed, until a real source is connected.
    pub disclaimer: String,
}

/// Computes market timing metrics in Indian Standard Time (UTC+5:30).
pub fn compute_market_hours(now_utc: DateTime<Utc>) -> MarketSessionHours {
    let ist_offset = FixedOffset::east_opt(5 * 3600 + 30 * 60).expect("IST offset UTC+05:30 is always valid");
    let now_ist = now_utc.with_timezone(&ist_offset);

    let today = now_ist.date_naive();
    let t_pre_open = today.and_time(NaiveTime::from_hms_opt(9, 0, 0).expect("09:00:00 is valid"));
    let t_reg_open = today.and_time(NaiveTime::from_hms_opt(9, 15, 0).expect("09:15:00 is valid"));
    let t_reg_close = today.and_time(NaiveTime::from_hms_opt(15, 30, 0).expect("15:30:00 is valid"));

    let dt_pre_open = ist_offset.from_local_datetime(&t_pre_open).single().expect("IST has no DST ambiguity");
    let dt_reg_open = ist_offset.from_local_datetime(&t_reg_open).single().expect("IST has no DST ambiguity");
    let dt_reg_close =
        ist_offset.from_local_datetime(&t_reg_close).single().expect("IST has no DST ambiguity");

    let sec_to_pre = (dt_pre_open.signed_duration_since(now_ist).num_seconds()).max(0);
    let sec_to_reg = (dt_reg_open.signed_duration_since(now_ist).num_seconds()).max(0);

    let session_phase = if now_ist < dt_pre_open {
        "overnight".to_string()
    } else if now_ist >= dt_pre_open && now_ist < dt_reg_open {
        "pre_market".to_string()
    } else if now_ist >= dt_reg_open && now_ist < dt_reg_close {
        "regular_open".to_string()
    } else {
        "market_closed".to_string()
    };

    MarketSessionHours {
        server_time_utc: now_utc.to_rfc3339(),
        current_time_ist: now_ist.format("%Y-%m-%d %H:%M:%S IST").to_string(),
        pre_market_open_time: "09:00:00 IST".into(),
        regular_open_time: "09:15:00 IST".into(),
        regular_close_time: "15:30:00 IST".into(),
        seconds_to_pre_market: sec_to_pre,
        seconds_to_regular_open: sec_to_reg,
        session_phase,
    }
}

/// Generates gap prediction from GIFT Nifty change and macroeconomic factors.
pub fn evaluate_gap_prediction(gift: &GiftNiftyCue, macro_cue: &GlobalMacroCue) -> GapPrediction {
    let mut key_drivers = Vec::new();
    let sign_str = if gift.change >= 0.0 { "+" } else { "" };
    key_drivers.push(format!(
        "GIFT Nifty indicating {sign_str}{:.1} pts ({sign_str}{:.2}%) overnight move",
        gift.change, gift.change_pct
    ));

    let yield_sign = if macro_cue.us_10y_change_bps <= 0.0 { "easing" } else { "firming" };
    key_drivers.push(format!(
        "US 10-Yr Yield at {:.2}% ({yield_sign} by {:.1} bps)",
        macro_cue.us_10y_yield, macro_cue.us_10y_change_bps
    ));

    key_drivers.push(format!(
        "Brent crude trading at ${:.2}/bbl ({:+.2}%)",
        macro_cue.brent_crude, macro_cue.brent_crude_change_pct
    ));

    key_drivers.push(format!(
        "US Dollar Index (DXY) at {:.2} ({:+.2}%)",
        macro_cue.dxy_index, macro_cue.dxy_change_pct
    ));

    if gift.change_pct > 0.25 {
        let min_pts = (gift.change * 0.70).round();
        let max_pts = (gift.change * 1.25).round();
        let prob = (82.0 + (gift.change_pct * 15.0)).clamp(75.0, 95.0);
        let summary = format!(
            "Bullish opening gap expected (+{:.0} to +{:.0} pts) driven by strong GIFT Nifty cues and benign global bond yields.",
            min_pts, max_pts
        );
        GapPrediction {
            sentiment: "gap_up".into(),
            expected_points_min: min_pts,
            expected_points_max: max_pts,
            probability_pct: (prob * 10.0).round() / 10.0,
            summary_headline: summary,
            key_drivers,
        }
    } else if gift.change_pct < -0.25 {
        let min_pts = (gift.change * 1.25).round();
        let max_pts = (gift.change * 0.70).round();
        let prob = (82.0 + ((-gift.change_pct) * 15.0)).clamp(75.0, 95.0);
        let summary = format!(
            "Bearish opening gap expected ({:.0} to {:.0} pts) tracking negative offshore cues and market risk-off tone.",
            min_pts, max_pts
        );
        GapPrediction {
            sentiment: "gap_down".into(),
            expected_points_min: min_pts,
            expected_points_max: max_pts,
            probability_pct: (prob * 10.0).round() / 10.0,
            summary_headline: summary,
            key_drivers,
        }
    } else {
        GapPrediction {
            sentiment: "flat".into(),
            expected_points_min: -25.0,
            expected_points_max: 25.0,
            probability_pct: 72.5,
            summary_headline: "Range-bound / flat opening anticipated with muted GIFT Nifty premium and balanced macro cues.".into(),
            key_drivers,
        }
    }
}

/// Assembles the complete pre-market intelligence snapshot.
pub fn build_premarket_cues(now_utc: DateTime<Utc>) -> PreMarketCuesView {
    // Current indicative GIFT Nifty reference level
    let gift_nifty = GiftNiftyCue {
        level: 24_185.0,
        change: 85.0,
        change_pct: 0.35,
        prev_close: 24_100.0,
        spot_reference: 24_140.0,
        spread_basis_bps: 18.6,
        status: "Trading / Active".into(),
    };

    // Global macro snapshot (FRED & benchmark series)
    let macro_cue = GlobalMacroCue {
        us_10y_yield: 4.41,
        us_10y_change_bps: -3.0,
        brent_crude: 74.20,
        brent_crude_change_pct: -0.60,
        dxy_index: 104.10,
        dxy_change_pct: -0.15,
        sp500_futures_change_pct: 0.22,
        nikkei_change_pct: 0.45,
    };

    let gap_prediction = evaluate_gap_prediction(&gift_nifty, &macro_cue);
    let market_hours = compute_market_hours(now_utc);

    PreMarketCuesView {
        gift_nifty,
        global_macro: macro_cue,
        gap_prediction,
        market_hours,
        as_of: now_utc.to_rfc3339(),
        disclaimer: "Illustrative sample pre-market cues, not a live GIFT Nifty or global feed. Connect a real data source before trading on these.".into(),
    }
}

/// Handler for `GET /api/v1/macro/premarket-cues`.
#[utoipa::path(
    get,
    path = "/api/v1/macro/premarket-cues",
    tag = "macro",
    responses(
        (status = 200, description = "9:00 AM Pre-Market Intelligence snapshot with GIFT Nifty and macro cues", body = PreMarketCuesView)
    )
)]
pub(crate) async fn get_premarket_cues() -> Response {
    let cues = build_premarket_cues(Utc::now());
    to_json(200, &cues)
}
