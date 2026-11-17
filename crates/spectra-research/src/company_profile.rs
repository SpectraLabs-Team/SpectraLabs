//! Company Research profile (M38): statement tie-out checks, ratios with their formulas and
//! inputs, and a multiple's valuation history with its percentile.
//!
//! Built on the M37 engine in [`crate::company_research`] and the M34 point-in-time store. Every
//! value is the one known at the requested time; a missing input gives a missing result, never a
//! zero.

use spectra_data::fundamentals::PointInTimeFundamentalsStore;

use crate::company_research::{compute_ratios, multiple_percentile, statement_as_of, StatementAsOf};

/// Default tie-out tolerance, in the statement's currency units. Decision 2: the owner sets it and
/// it starts strict, so only a rounding difference below one unit is accepted.
pub const DEFAULT_TIE_OUT_TOLERANCE: f64 = 0.5;

/// Lines [`statement_as_of`] derives from other lines. A tie-out against them is true by
/// construction, so none is run.
pub const DERIVED_FIELDS: [&str; 3] = ["cost_of_goods_sold", "free_cash_flow", "diluted_shares_outstanding"];

/// Result of one tie-out check.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckStatus {
    Pass,
    Fail,
    /// A line the check needs was missing.
    NotChecked,
}

/// One check that statement lines reconcile to their total.
#[derive(Debug, Clone, PartialEq)]
pub struct TieOutCheck {
    pub key: &'static str,
    pub name: &'static str,
    /// The identity checked, e.g. `Total Assets = Total Liabilities + Stockholders' Equity`.
    pub formula: &'static str,
    /// The reported total (left side), when known.
    pub total: Option<f64>,
    /// The total rebuilt from its lines (right side), when every line is known.
    pub from_lines: Option<f64>,
    /// `total - from_lines` for an equality; for a "within" check, how far the line exceeds the
    /// total (0 when it does not).
    pub difference: Option<f64>,
    pub status: CheckStatus,
    /// Lines the check needed that were missing.
    pub missing: Vec<&'static str>,
}

enum Identity {
    /// `total = sum(sign * line)`.
    Equals(&'static str, &'static [(f64, &'static str)]),
    /// `part <= total`.
    Within(&'static str, &'static str),
}

const TIE_OUTS: [(&str, &str, &str, Identity); 4] = [
    (
        "balance_sheet",
        "Balance sheet",
        "Total Assets = Total Liabilities + Stockholders' Equity",
        Identity::Equals("total_assets", &[(1.0, "total_liabilities"), (1.0, "stockholders_equity")]),
    ),
    (
        "operating_income",
        "Operating income",
        "Operating Income = Gross Profit - Operating Expenses",
        Identity::Equals("operating_income", &[(1.0, "gross_profit"), (-1.0, "operating_expenses")]),
    ),
    (
        "current_assets",
        "Current assets within total assets",
        "Current Assets <= Total Assets",
        Identity::Within("current_assets", "total_assets"),
    ),
    (
        "current_liabilities",
        "Current liabilities within total liabilities",
        "Current Liabilities <= Total Liabilities",
        Identity::Within("current_liabilities", "total_liabilities"),
    ),
];

/// Checks that the statement's lines reconcile to their totals, within `tolerance`.
pub fn tie_out_checks(stmt: &StatementAsOf, tolerance: f64) -> Vec<TieOutCheck> {
    TIE_OUTS
        .iter()
        .map(|(key, name, formula, identity)| {
            let (total_field, parts): (&'static str, Vec<(f64, &'static str)>) = match identity {
                Identity::Equals(total, lines) => (total, lines.to_vec()),
                Identity::Within(part, total) => (total, vec![(1.0, *part)]),
            };
            let missing: Vec<&'static str> = std::iter::once(total_field)
                .chain(parts.iter().map(|(_, f)| *f))
                .filter(|f| stmt.get(f).is_none())
                .collect();
            let total = stmt.get(total_field);
            let from_lines: Option<f64> = parts.iter().map(|(sign, f)| stmt.get(f).map(|v| sign * v)).sum();
            let difference = match (identity, total, from_lines) {
                (Identity::Equals(..), Some(t), Some(l)) => Some(t - l),
                (Identity::Within(..), Some(t), Some(l)) => Some((l - t).max(0.0)),
                _ => None,
            };
            let status = match difference {
                Some(d) if d.abs() <= tolerance => CheckStatus::Pass,
                Some(_) => CheckStatus::Fail,
                None => CheckStatus::NotChecked,
            };
            TieOutCheck { key, name, formula, total, from_lines, difference, status, missing }
        })
        .collect()
}

/// A ratio with its formula, its inputs and its value.
#[derive(Debug, Clone, PartialEq)]
pub struct RatioLine {
    pub key: &'static str,
    pub label: &'static str,
    /// `valuation`, `profitability`, `leverage` or `liquidity`.
    pub group: &'static str,
    pub formula: &'static str,
    /// The inputs by name (statement fields, plus `share_price`), `None` when missing.
    pub inputs: Vec<(&'static str, Option<f64>)>,
    /// `None` when an input is missing or the ratio is undefined (e.g. a zero denominator).
    pub value: Option<f64>,
}

/// `(key, label, group, formula, inputs)` of each ratio, in display order. Formulas are those of
/// `docs/models/m37-company-research-plan.md` section 2, as [`compute_ratios`] computes them.
const RATIOS: [(&str, &str, &str, &str, &[&str]); 16] = [
    (
        "pe_ratio",
        "P/E",
        "valuation",
        "Share Price / (Net Income / Diluted Shares)",
        &["share_price", "net_income", "diluted_shares_outstanding"],
    ),
    (
        "pb_ratio",
        "P/B",
        "valuation",
        "Share Price / (Stockholders' Equity / Diluted Shares)",
        &["share_price", "stockholders_equity", "diluted_shares_outstanding"],
    ),
    (
        "ps_ratio",
        "P/S",
        "valuation",
        "(Share Price x Diluted Shares) / Revenue",
        &["share_price", "diluted_shares_outstanding", "revenue"],
    ),
    (
        "ev_to_ebitda",
        "EV/EBITDA",
        "valuation",
        "(Market Cap + Total Debt - Cash) / Operating Income (EBITDA proxy)",
        &[
            "share_price",
            "diluted_shares_outstanding",
            "total_debt",
            "cash_and_equivalents",
            "operating_income",
        ],
    ),
    (
        "price_to_fcf",
        "P/FCF",
        "valuation",
        "(Share Price x Diluted Shares) / Free Cash Flow",
        &["share_price", "diluted_shares_outstanding", "free_cash_flow"],
    ),
    ("gross_margin", "Gross Margin", "profitability", "Gross Profit / Revenue", &["gross_profit", "revenue"]),
    (
        "operating_margin",
        "Operating Margin",
        "profitability",
        "Operating Income / Revenue",
        &["operating_income", "revenue"],
    ),
    ("net_margin", "Net Margin", "profitability", "Net Income / Revenue", &["net_income", "revenue"]),
    (
        "return_on_equity",
        "Return on Equity",
        "profitability",
        "Net Income / Stockholders' Equity",
        &["net_income", "stockholders_equity"],
    ),
    (
        "return_on_assets",
        "Return on Assets",
        "profitability",
        "Net Income / Total Assets",
        &["net_income", "total_assets"],
    ),
    (
        "debt_to_equity",
        "Debt to Equity",
        "leverage",
        "Total Debt / Stockholders' Equity",
        &["total_debt", "stockholders_equity"],
    ),
    (
        "debt_to_assets",
        "Debt to Assets",
        "leverage",
        "Total Debt / Total Assets",
        &["total_debt", "total_assets"],
    ),
    (
        "interest_coverage",
        "Interest Coverage",
        "leverage",
        "Operating Income / Interest Expense",
        &["operating_income", "interest_expense"],
    ),
    (
        "current_ratio",
        "Current Ratio",
        "liquidity",
        "Current Assets / Current Liabilities",
        &["current_assets", "current_liabilities"],
    ),
    (
        "quick_ratio",
        "Quick Ratio",
        "liquidity",
        "(Current Assets - Inventory) / Current Liabilities",
        &["current_assets", "inventory", "current_liabilities"],
    ),
    (
        "cash_ratio",
        "Cash Ratio",
        "liquidity",
        "Cash & Equivalents / Current Liabilities",
        &["cash_and_equivalents", "current_liabilities"],
    ),
];

/// Keys of the price-based multiples, which [`valuation_history`] accepts.
pub const VALUATION_MULTIPLES: [&str; 5] =
    ["pe_ratio", "pb_ratio", "ps_ratio", "ev_to_ebitda", "price_to_fcf"];

/// Every ratio of `stmt` with its formula and inputs. `share_price` is the price known at the
/// statement's as-of time, if any; without it the valuation multiples are missing.
pub fn ratio_lines(stmt: &StatementAsOf, share_price: Option<f64>) -> Vec<RatioLine> {
    // Ratios that do not read the price come out the same at any price; the multiples are only
    // read from `priced`, which exists only when the price is known.
    let unpriced = compute_ratios(&stmt.items, 0.0);
    let priced = share_price.map(|p| compute_ratios(&stmt.items, p));
    RATIOS
        .iter()
        .map(|&(key, label, group, formula, fields)| {
            let inputs: Vec<(&'static str, Option<f64>)> = fields
                .iter()
                .map(|&f| (f, if f == "share_price" { share_price } else { stmt.get(f) }))
                .collect();
            let ratios = if fields.contains(&"share_price") { priced.as_ref() } else { Some(&unpriced) };
            // compute_ratios reads a missing line as 0; only report a value when every input is known.
            let known = inputs.iter().all(|(_, v)| v.is_some());
            let value = ratios.filter(|_| known).and_then(|r| ratio_value(r, key));
            RatioLine { key, label, group, formula, inputs, value }
        })
        .collect()
}

fn ratio_value(r: &crate::company_research::CompanyRatios, key: &str) -> Option<f64> {
    match key {
        "pe_ratio" => r.pe_ratio,
        "pb_ratio" => r.pb_ratio,
        "ps_ratio" => r.ps_ratio,
        "ev_to_ebitda" => r.ev_to_ebitda,
        "price_to_fcf" => r.price_to_fcf,
        "gross_margin" => r.gross_margin,
        "operating_margin" => r.operating_margin,
        "net_margin" => r.net_margin,
        "return_on_equity" => r.return_on_equity,
        "return_on_assets" => r.return_on_assets,
        "debt_to_equity" => r.debt_to_equity,
        "debt_to_assets" => r.debt_to_assets,
        "interest_coverage" => r.interest_coverage,
        "current_ratio" => r.current_ratio,
        "quick_ratio" => r.quick_ratio,
        "cash_ratio" => r.cash_ratio,
        _ => None,
    }
}

/// The latest full-year period (`fiscal_quarter == 0`) of `symbol` known at `as_of_ts_ns`.
/// Price multiples use full-year statements, so a quarter's flows are never read as a year's.
pub fn latest_annual_period(
    store: &PointInTimeFundamentalsStore,
    symbol: &str,
    as_of_ts_ns: i64,
) -> Option<String> {
    store
        .records()
        .iter()
        .filter(|r| {
            r.symbol.eq_ignore_ascii_case(symbol)
                && r.fiscal_quarter == 0
                && r.publication_ts_ns <= as_of_ts_ns
        })
        .max_by_key(|r| r.fiscal_year)
        .map(|r| r.period.clone())
}

/// Decision 4: five years of history (owner to confirm).
pub const VALUATION_WINDOW_YEARS: i64 = 5;

const NS_PER_DAY: i64 = 86_400_000_000_000;

/// One point of a valuation history: the multiple at a month's last close.
#[derive(Debug, Clone, PartialEq)]
pub struct ValuationPoint {
    pub ts_ns: i64,
    pub price: f64,
    /// The full-year period whose statement priced this point.
    pub period: String,
    pub value: f64,
}

/// A multiple over the window, with the percentile of the latest point among all points.
#[derive(Debug, Clone, PartialEq)]
pub struct ValuationHistory {
    pub multiple: &'static str,
    pub window_years: i64,
    pub points: Vec<ValuationPoint>,
    /// The latest point's value.
    pub current: Option<f64>,
    /// `100 * count(points <= current) / points` ([`multiple_percentile`]), over every point in the
    /// window including the current one.
    pub percentile: Option<f64>,
}

/// `multiple` (one of [`VALUATION_MULTIPLES`]) of `symbol` at the last close of each calendar month
/// in the `window_years` before `as_of_ts_ns`. Each point uses only a price and the latest
/// full-year statement known at that close. Months with no close, no statement, or an undefined
/// multiple (e.g. negative earnings for P/E) have no point.
///
/// `closes` are `(known_at_ns, close)` in any order.
pub fn valuation_history(
    store: &PointInTimeFundamentalsStore,
    symbol: &str,
    closes: &[(i64, f64)],
    multiple: &str,
    as_of_ts_ns: i64,
    window_years: i64,
) -> Option<ValuationHistory> {
    let multiple = *VALUATION_MULTIPLES.iter().find(|m| **m == multiple)?;
    let start = as_of_ts_ns.saturating_sub(window_years * 365 * NS_PER_DAY + (window_years / 4) * NS_PER_DAY);
    let mut in_window: Vec<(i64, f64)> =
        closes.iter().copied().filter(|(t, p)| *t > start && *t <= as_of_ts_ns && p.is_finite()).collect();
    in_window.sort_by_key(|(t, _)| *t);
    // The last close of each calendar month.
    let mut month_ends: Vec<(i64, f64)> = Vec::new();
    for (t, p) in in_window {
        match month_ends.last_mut() {
            Some(last) if month_of(last.0) == month_of(t) => *last = (t, p),
            _ => month_ends.push((t, p)),
        }
    }
    let mut points = Vec::new();
    let mut cached: Option<(String, i64, StatementAsOf)> = None;
    for (t, price) in month_ends {
        let Some(period) = latest_annual_period(store, symbol, t) else { continue };
        // A statement changes only when a new revision is known; reuse it until then.
        let reuse = cached
            .as_ref()
            .is_some_and(|(p, known, _)| *p == period && !revised_between(store, symbol, &period, *known, t));
        if !reuse {
            let Some(stmt) = statement_as_of(store, symbol, &period, t) else { continue };
            cached = Some((period.clone(), t, stmt));
        }
        let Some((_, _, stmt)) = cached.as_ref() else { continue };
        let line = ratio_lines(stmt, Some(price)).into_iter().find(|r| r.key == multiple);
        if let Some(value) = line.and_then(|r| r.value) {
            points.push(ValuationPoint { ts_ns: t, price, period: period.clone(), value });
        }
    }
    let current = points.last().map(|p| p.value);
    let values: Vec<f64> = points.iter().map(|p| p.value).collect();
    let percentile = current.and_then(|c| multiple_percentile(&values, c));
    Some(ValuationHistory { multiple, window_years, points, current, percentile })
}

fn revised_between(
    store: &PointInTimeFundamentalsStore,
    symbol: &str,
    period: &str,
    after: i64,
    until: i64,
) -> bool {
    store.records().iter().any(|r| {
        r.symbol.eq_ignore_ascii_case(symbol)
            && r.period == period
            && r.publication_ts_ns > after
            && r.publication_ts_ns <= until
    })
}

/// `(year, month)` of a UTC timestamp (days-to-civil, H. Hinnant).
fn month_of(ts_ns: i64) -> (i64, u32) {
    let z = ts_ns.div_euclid(NS_PER_DAY) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    (yoe + era * 400 + i64::from(month <= 2), month)
}

/// Decision on data age (owner to confirm): statements whose newest value was published more
/// than this many days before the as-of time are flagged stale. A quarterly filer publishes about
/// every 90 days; 10-K deadlines can stretch the gap past 120.
pub const STALE_AFTER_DAYS: i64 = 135;

/// Whole days between a statement's known-at time and the as-of time.
pub fn data_age_days(known_at_ns: i64, as_of_ns: i64) -> i64 {
    (as_of_ns - known_at_ns).div_euclid(NS_PER_DAY)
}

/// One published revision of a value.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Revision {
    pub value: f64,
    /// When this revision became public.
    pub known_at_ns: i64,
    /// 0 for the first filing, then one per restatement.
    pub revision: u32,
}

/// Restatements of `symbol` for `period` known at `as_of_ts_ns`: each metric with more than one
/// revision, every revision in publication order.
pub fn restatements(
    store: &PointInTimeFundamentalsStore,
    symbol: &str,
    period: &str,
    as_of_ts_ns: i64,
) -> Vec<(String, Vec<Revision>)> {
    let mut by_metric: Vec<(String, Vec<Revision>)> = Vec::new();
    for r in store.records().iter().filter(|r| {
        r.symbol.eq_ignore_ascii_case(symbol)
            && r.period.eq_ignore_ascii_case(period)
            && r.publication_ts_ns <= as_of_ts_ns
    }) {
        let entry =
            Revision { value: r.value, known_at_ns: r.publication_ts_ns, revision: r.restatement_index };
        match by_metric.iter_mut().find(|(m, _)| *m == r.metric) {
            Some((_, revs)) => revs.push(entry),
            None => by_metric.push((r.metric.clone(), vec![entry])),
        }
    }
    by_metric.retain(|(_, revs)| revs.len() > 1);
    for (_, revs) in &mut by_metric {
        revs.sort_by_key(|r| (r.known_at_ns, r.revision));
    }
    by_metric.sort_by(|a, b| a.0.cmp(&b.0));
    by_metric
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn month_of_matches_the_calendar() {
        // 2024-02-29T12:00Z, 2024-03-01T00:00Z, 1970-01-01, 1969-12-31.
        assert_eq!(month_of(1_709_208_000 * 1_000_000_000), (2024, 2));
        assert_eq!(month_of(1_709_251_200 * 1_000_000_000), (2024, 3));
        assert_eq!(month_of(0), (1970, 1));
        assert_eq!(month_of(-1), (1969, 12));
    }
}
