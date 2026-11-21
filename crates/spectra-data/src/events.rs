//! Events, Macro Data & Economic Calendar Engine (M41).
//!
//! Provides earnings calendars with consensus/surprise metrics, economic releases
//! (CPI, GDP, unemployment, interest rates), publisher citations, and event-aware
//! query interfaces that protect backtests from look-ahead bias prior to public announcement.

/// An earnings release event for a public equity instrument.
#[derive(Debug, Clone, PartialEq)]
pub struct EarningsEvent {
    pub symbol: String,
    pub fiscal_period: String,
    /// When the earnings release became public (nanoseconds UTC).
    pub announcement_ts_ns: i64,
    pub consensus_eps: Option<f64>,
    pub actual_eps: Option<f64>,
    pub consensus_revenue: Option<f64>,
    pub actual_revenue: Option<f64>,
}

impl EarningsEvent {
    /// Calculate EPS surprise percentage: `(actual - consensus) / |consensus|`.
    pub fn eps_surprise_pct(&self) -> Option<f64> {
        if let (Some(act), Some(cons)) = (self.actual_eps, self.consensus_eps) {
            if cons.abs() > 1e-6 {
                Some((act - cons) / cons.abs())
            } else {
                Some(0.0)
            }
        } else {
            None
        }
    }

    /// True if the event was already public as of `as_of_ts_ns`.
    pub fn is_public_as_of(&self, as_of_ts_ns: i64) -> bool {
        self.announcement_ts_ns <= as_of_ts_ns
    }
}

/// A macroeconomic release (e.g. CPI, Non-Farm Payrolls, FOMC Rate Decision).
#[derive(Debug, Clone, PartialEq)]
pub struct MacroRelease {
    pub series_id: String,
    pub indicator_name: String,
    pub publisher: String,
    pub release_ts_ns: i64,
    pub period_covered: String,
    pub consensus: Option<f64>,
    pub actual: f64,
    pub prior: Option<f64>,
}

/// A time-stamped observation of a macroeconomic series (e.g. FRED DGS10, DCOILBRENTEU, DTWEXBGS).
#[derive(Debug, Clone, PartialEq)]
pub struct MacroObservation {
    pub series_id: String,
    pub date: String,
    pub value: f64,
    pub release_ts_ns: i64,
}

impl MacroObservation {
    /// True if the observation was publicly released as of `as_of_ts_ns`.
    pub fn is_public_as_of(&self, as_of_ts_ns: i64) -> bool {
        self.release_ts_ns <= as_of_ts_ns
    }
}

/// A syndicated financial headline with source attribution and publication timestamp.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewsItem {
    pub symbol: String,
    pub headline: String,
    pub source: String,
    pub published_ts_ns: i64,
    pub url: String,
}

/// Store and query manager for market events and macroeconomic series.
#[derive(Debug, Clone, Default)]
pub struct EventStore {
    earnings: Vec<EarningsEvent>,
    macro_releases: Vec<MacroRelease>,
    macro_observations: Vec<MacroObservation>,
    news: Vec<NewsItem>,
}

impl EventStore {
    pub fn new() -> Self {
        Self {
            earnings: Vec::new(),
            macro_releases: Vec::new(),
            macro_observations: Vec::new(),
            news: Vec::new(),
        }
    }

    pub fn add_earnings(&mut self, event: EarningsEvent) {
        self.earnings.push(event);
    }

    pub fn add_macro_release(&mut self, release: MacroRelease) {
        self.macro_releases.push(release);
    }

    pub fn add_macro_observation(&mut self, observation: MacroObservation) {
        self.macro_observations.push(observation);
    }

    pub fn add_news(&mut self, item: NewsItem) {
        self.news.push(item);
    }

    /// Queries earnings events known/announced as of `as_of_ts_ns`.
    /// Guarantees that unannounced earnings and surprises are hidden from the caller.
    pub fn get_announced_earnings(&self, symbol: &str, as_of_ts_ns: i64) -> Vec<&EarningsEvent> {
        self.earnings
            .iter()
            .filter(|e| e.symbol.eq_ignore_ascii_case(symbol) && e.is_public_as_of(as_of_ts_ns))
            .collect()
    }

    /// Checks whether an earnings release is scheduled within `[from_ts_ns, to_ts_ns]`.
    /// Used by risk strategies to avoid holding equity over binary earnings gaps.
    pub fn has_earnings_between(&self, symbol: &str, from_ts_ns: i64, to_ts_ns: i64) -> bool {
        self.earnings.iter().any(|e| {
            e.symbol.eq_ignore_ascii_case(symbol)
                && e.announcement_ts_ns >= from_ts_ns
                && e.announcement_ts_ns <= to_ts_ns
        })
    }

    /// Look up macroeconomic releases as of `as_of_ts_ns`.
    pub fn get_macro_series(&self, series_id: &str, as_of_ts_ns: i64) -> Vec<&MacroRelease> {
        self.macro_releases
            .iter()
            .filter(|m| m.series_id.eq_ignore_ascii_case(series_id) && m.release_ts_ns <= as_of_ts_ns)
            .collect()
    }

    /// Retrieve point-in-time public macroeconomic observations (e.g. from FRED).
    pub fn get_macro_observations(&self, series_id: &str, as_of_ts_ns: i64) -> Vec<&MacroObservation> {
        self.macro_observations
            .iter()
            .filter(|o| o.series_id.eq_ignore_ascii_case(series_id) && o.is_public_as_of(as_of_ts_ns))
            .collect()
    }

    /// Retrieve the most recent public observation for a series as of `as_of_ts_ns`.
    pub fn get_latest_macro_observation(
        &self,
        series_id: &str,
        as_of_ts_ns: i64,
    ) -> Option<&MacroObservation> {
        self.get_macro_observations(series_id, as_of_ts_ns).into_iter().max_by_key(|o| o.release_ts_ns)
    }

    /// Retrieve news items published on or before `as_of_ts_ns`.
    pub fn get_news_as_of(&self, symbol: &str, as_of_ts_ns: i64) -> Vec<&NewsItem> {
        self.news
            .iter()
            .filter(|n| n.symbol.eq_ignore_ascii_case(symbol) && n.published_ts_ns <= as_of_ts_ns)
            .collect()
    }
}

/// Computes simple univariate OLS regression beta: cov(r, m) / var(m).
/// Used by macro factor sensitivity regressions.
pub fn calculate_factor_beta(asset_returns: &[f64], factor_deltas: &[f64]) -> f64 {
    if asset_returns.len() < 2 || asset_returns.len() != factor_deltas.len() {
        return 0.0;
    }
    let n = asset_returns.len() as f64;
    let mean_y: f64 = asset_returns.iter().sum::<f64>() / n;
    let mean_x: f64 = factor_deltas.iter().sum::<f64>() / n;

    let mut cov = 0.0;
    let mut var_x = 0.0;
    for (&y, &x) in asset_returns.iter().zip(factor_deltas.iter()) {
        let dx = x - mean_x;
        let dy = y - mean_y;
        cov += dx * dy;
        var_x += dx * dx;
    }
    if var_x.abs() < 1e-12 {
        0.0
    } else {
        cov / var_x
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_earnings_lookahead_protection() {
        let mut store = EventStore::new();
        let announcement = 1_700_000_000_000_000_000i64;

        store.add_earnings(EarningsEvent {
            symbol: "AAPL".into(),
            fiscal_period: "2024-Q3".into(),
            announcement_ts_ns: announcement,
            consensus_eps: Some(1.35),
            actual_eps: Some(1.40),
            consensus_revenue: Some(89_000_000_000.0),
            actual_revenue: Some(90_000_000_000.0),
        });

        // 1 hour before announcement: must NOT see the release or the surprise!
        let before = store.get_announced_earnings("AAPL", announcement - 3_600_000_000_000);
        assert_eq!(before.len(), 0);

        // 1 hour after announcement: available with positive surprise
        let after = store.get_announced_earnings("AAPL", announcement + 3_600_000_000_000);
        assert_eq!(after.len(), 1);
        let ev = after[0];
        assert_eq!(ev.actual_eps, Some(1.40));
        let surprise = ev.eps_surprise_pct().unwrap();
        assert!((surprise - ((1.40 - 1.35) / 1.35)).abs() < 1e-6);
    }

    #[test]
    fn test_macro_calendar_publisher_attribution() {
        let mut store = EventStore::new();
        store.add_macro_release(MacroRelease {
            series_id: "CPI_YOY".into(),
            indicator_name: "Consumer Price Index (YoY)".into(),
            publisher: "US Bureau of Labor Statistics".into(),
            release_ts_ns: 1000,
            period_covered: "2024-05".into(),
            consensus: Some(3.4),
            actual: 3.3,
            prior: Some(3.4),
        });

        let releases = store.get_macro_series("CPI_YOY", 2000);
        assert_eq!(releases.len(), 1);
        assert_eq!(releases[0].publisher, "US Bureau of Labor Statistics");
        assert_eq!(releases[0].actual, 3.3);
    }

    #[test]
    fn test_event_aware_backtest_filter() {
        let mut store = EventStore::new();
        store.add_earnings(EarningsEvent {
            symbol: "TSLA".into(),
            fiscal_period: "2024-Q2".into(),
            announcement_ts_ns: 5000,
            consensus_eps: None,
            actual_eps: None,
            consensus_revenue: None,
            actual_revenue: None,
        });

        // Strategy checking for upcoming earnings risk within [4000, 6000]
        assert!(store.has_earnings_between("TSLA", 4000, 6000));
        // No earnings between [1000, 3000]
        assert!(!store.has_earnings_between("TSLA", 1000, 3000));
    }

    #[test]
    fn test_macro_observation_point_in_time_and_latest() {
        let mut store = EventStore::new();
        store.add_macro_observation(MacroObservation {
            series_id: "DGS10".into(),
            date: "2024-05-01".into(),
            value: 4.52,
            release_ts_ns: 1000,
        });
        store.add_macro_observation(MacroObservation {
            series_id: "DGS10".into(),
            date: "2024-05-02".into(),
            value: 4.58,
            release_ts_ns: 2000,
        });

        // Query before second observation released:
        let obs_1500 = store.get_macro_observations("DGS10", 1500);
        assert_eq!(obs_1500.len(), 1);
        assert_eq!(obs_1500[0].value, 4.52);

        // Query latest as of 2500:
        let latest = store.get_latest_macro_observation("DGS10", 2500).unwrap();
        assert_eq!(latest.value, 4.58);
        assert_eq!(latest.date, "2024-05-02");
    }

    #[test]
    fn test_calculate_factor_beta() {
        // Perfect positive sensitivity beta = 1.5
        let factor = vec![0.01, -0.02, 0.03, -0.01, 0.02];
        let asset: Vec<f64> = factor.iter().map(|&f| f * 1.5 + 0.001).collect();
        let beta = calculate_factor_beta(&asset, &factor);
        assert!((beta - 1.5).abs() < 1e-4);

        // Invariant returns or insufficient points yield zero beta
        assert_eq!(calculate_factor_beta(&[0.01], &[0.01]), 0.0);
        assert_eq!(calculate_factor_beta(&[0.01, 0.01], &[0.0, 0.0]), 0.0);
    }
}
