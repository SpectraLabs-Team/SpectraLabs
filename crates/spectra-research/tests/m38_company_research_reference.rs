//! M38 Company Research reference tests: statement tie-outs, ratios with formulas, the D-2 health
//! scorecard (docs/models/m37-company-research-plan.md section 5, signed off 15 Nov 2026), and
//! valuation history percentiles. Expected values are worked by hand in the comments.

use spectra_data::fundamentals::{FundamentalRecord, PointInTimeFundamentalsStore};
use spectra_research::company_profile::*;
use spectra_research::company_research::*;

const DAY: i64 = 86_400_000_000_000;

fn fact(
    symbol: &str,
    period: &str,
    quarter: u8,
    metric: &str,
    value: f64,
    known_at: i64,
    revision: u32,
) -> FundamentalRecord {
    let fiscal_year = period[..4].parse().unwrap();
    FundamentalRecord {
        symbol: symbol.into(),
        period: period.into(),
        fiscal_year,
        fiscal_quarter: quarter,
        metric: metric.into(),
        value,
        currency: "USD".into(),
        publication_ts_ns: known_at,
        restatement_index: revision,
        filing_ref: format!("{symbol}-{period}-{revision}"),
    }
}

/// The M37 reference statement (tests/m37_company_research_reference.rs), as M34 facts.
fn reference_facts(symbol: &str, period: &str, known_at: i64) -> Vec<FundamentalRecord> {
    let q = u8::from(!period.ends_with("FY")); // Q1, or 0 for a full year
    [
        ("revenue", 50_000_000.0),
        ("gross_profit", 25_000_000.0),
        ("operating_expenses", 10_000_000.0),
        ("operating_income", 15_000_000.0),
        ("interest_expense", 1_000_000.0),
        ("net_income", 11_000_000.0),
        ("eps_diluted", 2.2), // 11M / 2.2 = 5M diluted shares
        ("cash_and_equivalents", 15_000_000.0),
        ("current_assets", 30_000_000.0),
        ("inventory", 5_000_000.0),
        ("total_assets", 80_000_000.0),
        ("current_liabilities", 20_000_000.0),
        ("long_term_debt", 20_000_000.0),
        ("total_liabilities", 30_000_000.0),
        ("stockholders_equity", 50_000_000.0),
        ("operating_cash_flow", 14_000_000.0),
        ("capital_expenditures", 4_000_000.0),
    ]
    .iter()
    .map(|(m, v)| fact(symbol, period, q, m, *v, known_at, 0))
    .collect()
}

fn statement(facts: Vec<FundamentalRecord>, period: &str) -> StatementAsOf {
    let mut store = PointInTimeFundamentalsStore::new();
    store.ingest(facts);
    statement_as_of(&store, "REF", period, i64::MAX).unwrap()
}

fn replace(mut facts: Vec<FundamentalRecord>, metric: &str, value: f64) -> Vec<FundamentalRecord> {
    facts.iter_mut().filter(|f| f.metric == metric).for_each(|f| f.value = value);
    facts
}

fn without(facts: Vec<FundamentalRecord>, metric: &str) -> Vec<FundamentalRecord> {
    facts.into_iter().filter(|f| f.metric != metric).collect()
}

// ---------------------------------------------------------------------------------------------
// Tie-out checks
// ---------------------------------------------------------------------------------------------

#[test]
fn reference_statement_ties_out() {
    let s = statement(reference_facts("REF", "2024-Q1", 10), "2024-Q1");
    let checks = tie_out_checks(&s, DEFAULT_TIE_OUT_TOLERANCE);
    let keys: Vec<_> = checks.iter().map(|c| c.key).collect();
    assert_eq!(keys, ["balance_sheet", "operating_income", "current_assets", "current_liabilities"]);
    for c in &checks {
        assert_eq!(c.status, CheckStatus::Pass, "{c:?}");
        assert_eq!(c.difference, Some(0.0), "{c:?}");
    }
    // 80M = 30M + 50M; 15M = 25M - 10M.
    assert_eq!((checks[0].total, checks[0].from_lines), (Some(80_000_000.0), Some(80_000_000.0)));
    assert_eq!((checks[1].total, checks[1].from_lines), (Some(15_000_000.0), Some(15_000_000.0)));
}

#[test]
fn broken_balance_sheet_fails_with_the_difference() {
    // Total assets 80,000,250 against 30M + 50M: off by 250.
    let s =
        statement(replace(reference_facts("REF", "2024-Q1", 10), "total_assets", 80_000_250.0), "2024-Q1");
    let bs = &tie_out_checks(&s, DEFAULT_TIE_OUT_TOLERANCE)[0];
    assert_eq!(bs.status, CheckStatus::Fail);
    assert_eq!(bs.difference, Some(250.0));
    // The same check with the M37 engine agrees.
    let m37 = s.items.verify_tie_out(DEFAULT_TIE_OUT_TOLERANCE);
    assert!(!m37.is_balanced);
    assert_eq!(m37.assets_minus_liabilities_and_equity, 250.0);
}

#[test]
fn tolerance_is_strict_by_default() {
    // One unit off fails at the default 0.5; a quarter unit passes.
    let one_off =
        statement(replace(reference_facts("REF", "2024-Q1", 10), "total_assets", 80_000_001.0), "2024-Q1");
    assert_eq!(tie_out_checks(&one_off, DEFAULT_TIE_OUT_TOLERANCE)[0].status, CheckStatus::Fail);
    let rounding =
        statement(replace(reference_facts("REF", "2024-Q1", 10), "total_assets", 80_000_000.25), "2024-Q1");
    assert_eq!(tie_out_checks(&rounding, DEFAULT_TIE_OUT_TOLERANCE)[0].status, CheckStatus::Pass);
}

#[test]
fn broken_operating_income_and_subtotals_fail() {
    // Operating income 16M against 25M - 10M = 15M: off by 1M.
    let s = statement(
        replace(reference_facts("REF", "2024-Q1", 10), "operating_income", 16_000_000.0),
        "2024-Q1",
    );
    let oi = &tie_out_checks(&s, DEFAULT_TIE_OUT_TOLERANCE)[1];
    assert_eq!((oi.status, oi.difference), (CheckStatus::Fail, Some(1_000_000.0)));

    // Current assets 90M above total assets 80M: exceeds by 10M.
    let s =
        statement(replace(reference_facts("REF", "2024-Q1", 10), "current_assets", 90_000_000.0), "2024-Q1");
    let ca = &tie_out_checks(&s, DEFAULT_TIE_OUT_TOLERANCE)[2];
    assert_eq!((ca.status, ca.difference), (CheckStatus::Fail, Some(10_000_000.0)));

    // Current liabilities 35M above total liabilities 30M: exceeds by 5M.
    let s = statement(
        replace(reference_facts("REF", "2024-Q1", 10), "current_liabilities", 35_000_000.0),
        "2024-Q1",
    );
    let cl = &tie_out_checks(&s, DEFAULT_TIE_OUT_TOLERANCE)[3];
    assert_eq!((cl.status, cl.difference), (CheckStatus::Fail, Some(5_000_000.0)));
}

#[test]
fn a_missing_line_is_not_checked_rather_than_read_as_zero() {
    // Without total liabilities, 80M = 0 + 50M would fail; it must be "not checked" instead.
    let s = statement(without(reference_facts("REF", "2024-Q1", 10), "total_liabilities"), "2024-Q1");
    let checks = tie_out_checks(&s, DEFAULT_TIE_OUT_TOLERANCE);
    assert_eq!(checks[0].status, CheckStatus::NotChecked);
    assert_eq!(checks[0].missing, vec!["total_liabilities"]);
    assert_eq!((checks[0].difference, checks[0].from_lines), (None, None));
    assert_eq!(checks[3].status, CheckStatus::NotChecked);
}

// ---------------------------------------------------------------------------------------------
// Ratios with formulas
// ---------------------------------------------------------------------------------------------

#[test]
fn ratio_lines_match_the_m37_reference_values() {
    let s = statement(reference_facts("REF", "2024-Q1", 10), "2024-Q1");
    let lines = ratio_lines(&s, Some(44.0));
    let value = |k: &str| lines.iter().find(|l| l.key == k).unwrap().value;
    // Same expectations as test_m37_accounting_tie_out_and_ratios.
    assert!((value("pe_ratio").unwrap() - 20.0).abs() < 1e-9);
    assert_eq!(value("gross_margin"), Some(0.50));
    assert_eq!(value("operating_margin"), Some(0.30));
    assert_eq!(value("net_margin"), Some(0.22));
    assert_eq!(value("quick_ratio"), Some(1.25));
    assert_eq!(value("current_ratio"), Some(1.50));
    assert_eq!(value("interest_coverage"), Some(15.0));
    assert_eq!(lines.len(), 16);
    for l in &lines {
        assert!(!l.formula.is_empty() && !l.inputs.is_empty(), "{} has its formula and inputs", l.key);
    }
    let pe = lines.iter().find(|l| l.key == "pe_ratio").unwrap();
    assert_eq!(pe.formula, "Share Price / (Net Income / Diluted Shares)");
    assert_eq!(pe.inputs[0], ("share_price", Some(44.0)));
}

#[test]
fn a_missing_input_gives_a_missing_ratio_never_zero() {
    let s = statement(without(reference_facts("REF", "2024-Q1", 10), "inventory"), "2024-Q1");
    let lines = ratio_lines(&s, None);
    let get = |k: &str| lines.iter().find(|l| l.key == k).unwrap();
    // compute_ratios alone would give (30M - 0) / 20M = 1.5.
    assert_eq!(get("quick_ratio").value, None);
    assert_eq!(get("quick_ratio").inputs[1], ("inventory", None));
    // No price: every valuation multiple is missing.
    for m in VALUATION_MULTIPLES {
        assert_eq!(get(m).value, None, "{m}");
    }
    assert_eq!(get("current_ratio").value, Some(1.5));
}

// ---------------------------------------------------------------------------------------------
// D-2 health scorecard
// ---------------------------------------------------------------------------------------------

const D2_RULES: [&str; 6] = [
    "Positive Net Income",
    "Positive Operating Cash Flow",
    "Cash Flow exceeds Net Income",
    "Prudent leverage (Debt/Equity < 1.5)",
    "Adequate working capital (Current Ratio >= 1.0)",
    "Gross margin expansion YoY",
];

fn outcomes(card: &FinancialHealthScorecard) -> Vec<RuleOutcome> {
    card.checks.iter().map(|c| c.outcome).collect()
}

use RuleOutcome::{Fail, NotEvaluated, Pass};

#[test]
fn scorecard_has_exactly_the_six_d2_rules_in_order() {
    let s = statement(reference_facts("REF", "2024-Q1", 10), "2024-Q1");
    let card = evaluate_health_scorecard_as_of(&s, None);
    let names: Vec<_> = card.checks.iter().map(|c| c.name.as_str()).collect();
    assert_eq!(names, D2_RULES);
    assert_eq!(card.max_score, 6);
    for c in &card.checks {
        let text = format!("{} {} {}", c.name, c.description, c.rule).to_lowercase();
        let words: Vec<&str> = text.split(|ch: char| !ch.is_alphanumeric()).collect();
        for word in ["buy", "sell", "hold", "recommend", "recommendation"] {
            assert!(!words.contains(&word), "{text:?} contains {word:?}");
        }
    }
}

#[test]
fn reference_statement_rule_results_and_values() {
    // NI 11M > 0; CFO 14M > 0; CFO 14M > NI 11M (by 3M); D/E 20/50 = 0.4 < 1.5; CR 30/20 = 1.5 >= 1.
    let s = statement(reference_facts("REF", "2024-Q1", 10), "2024-Q1");
    let card = evaluate_health_scorecard_as_of(&s, None);
    assert_eq!(outcomes(&card), [Pass, Pass, Pass, Pass, Pass, NotEvaluated]);
    let values: Vec<_> = card.checks.iter().map(|c| c.value).collect();
    assert_eq!(values, [Some(11e6), Some(14e6), Some(3e6), Some(0.4), Some(1.5), Some(0.5)]);
    assert_eq!((card.score, card.evaluated, card.max_score), (5, 5, 6));
    assert_eq!(
        card.checks[2].inputs,
        vec![("operating_cash_flow".into(), 14e6), ("net_income".into(), 11e6)]
    );
}

#[test]
fn each_rule_fails_on_its_own_breach() {
    let base = || reference_facts("REF", "2024-Q1", 10);
    // Rule 1 (and 3 passes: CFO 14M > -1M).
    let card =
        evaluate_health_scorecard_as_of(&statement(replace(base(), "net_income", -1e6), "2024-Q1"), None);
    assert_eq!(outcomes(&card)[..5], [Fail, Pass, Pass, Pass, Pass]);
    // Rule 1 boundary: zero net income is not positive.
    let card =
        evaluate_health_scorecard_as_of(&statement(replace(base(), "net_income", 0.0), "2024-Q1"), None);
    assert_eq!(card.checks[0].outcome, Fail);
    // Rules 2 and 3.
    let card = evaluate_health_scorecard_as_of(
        &statement(replace(base(), "operating_cash_flow", -2e6), "2024-Q1"),
        None,
    );
    assert_eq!(outcomes(&card)[..5], [Pass, Fail, Fail, Pass, Pass]);
    // Rule 3 boundary: CFO equal to NI does not exceed it.
    let card = evaluate_health_scorecard_as_of(
        &statement(replace(base(), "operating_cash_flow", 11e6), "2024-Q1"),
        None,
    );
    assert_eq!(card.checks[2].outcome, Fail);
    // Rule 4 boundary: D/E exactly 1.5 (75M / 50M) fails; just under passes.
    let card =
        evaluate_health_scorecard_as_of(&statement(replace(base(), "long_term_debt", 75e6), "2024-Q1"), None);
    assert_eq!((card.checks[3].outcome, card.checks[3].value), (Fail, Some(1.5)));
    let card = evaluate_health_scorecard_as_of(
        &statement(replace(base(), "long_term_debt", 74_999_999.0), "2024-Q1"),
        None,
    );
    assert_eq!(card.checks[3].outcome, Pass);
    // Rule 4: negative equity fails with no D/E value.
    let card = evaluate_health_scorecard_as_of(
        &statement(replace(base(), "stockholders_equity", -5e6), "2024-Q1"),
        None,
    );
    assert_eq!((card.checks[3].outcome, card.checks[3].value), (Fail, None));
    // Rule 5 boundary: current ratio exactly 1.0 (20M / 20M) passes; below fails.
    let card =
        evaluate_health_scorecard_as_of(&statement(replace(base(), "current_assets", 20e6), "2024-Q1"), None);
    assert_eq!((card.checks[4].outcome, card.checks[4].value), (Pass, Some(1.0)));
    let card = evaluate_health_scorecard_as_of(
        &statement(replace(base(), "current_assets", 19_999_999.0), "2024-Q1"),
        None,
    );
    assert_eq!(card.checks[4].outcome, Fail);
}

#[test]
fn rule_6_compares_with_the_same_period_a_year_earlier() {
    assert_eq!(prior_year_period("2024-Q1").as_deref(), Some("2023-Q1"));
    assert_eq!(prior_year_period("2024-FY").as_deref(), Some("2023-FY"));
    assert_eq!(prior_year_period("FY"), None);

    let now = statement(reference_facts("REF", "2024-Q1", 10), "2024-Q1"); // GM 25/50 = 50%
    let prior =
        |gp: f64| statement(replace(reference_facts("REF", "2023-Q1", 5), "gross_profit", gp), "2023-Q1");

    // Prior GM 40% -> 50% now: expansion, pass.
    let card = evaluate_health_scorecard_as_of(&now, Some(&prior(20e6)));
    assert_eq!((card.checks[5].outcome, card.checks[5].value), (Pass, Some(0.5)));
    assert!(card.checks[5].inputs.contains(&("prior_gross_profit".into(), 20e6)));
    assert_eq!((card.score, card.evaluated), (6, 6));
    // Prior GM 60%: contraction, fail.
    assert_eq!(evaluate_health_scorecard_as_of(&now, Some(&prior(30e6))).checks[5].outcome, Fail);
    // Equal margins (50% both years) are not expansion: fail. (The pre-D-2 code passed this.)
    assert_eq!(evaluate_health_scorecard_as_of(&now, Some(&prior(25e6))).checks[5].outcome, Fail);
    // No prior-year statement: not evaluated, never a pass or a fail.
    let card = evaluate_health_scorecard_as_of(&now, None);
    assert_eq!((card.checks[5].outcome, card.checks[5].passed), (NotEvaluated, false));
}

#[test]
fn a_missing_input_leaves_its_rule_not_evaluated() {
    // Without operating cash flow, rules 2 and 3 cannot run; read as zero they would fail.
    let s = statement(without(reference_facts("REF", "2024-Q1", 10), "operating_cash_flow"), "2024-Q1");
    let card = evaluate_health_scorecard_as_of(&s, None);
    assert_eq!(outcomes(&card), [Pass, NotEvaluated, NotEvaluated, Pass, Pass, NotEvaluated]);
    assert_eq!((card.score, card.evaluated, card.max_score), (3, 3, 6));
}

#[test]
fn full_statement_scorecard_agrees_with_the_point_in_time_one() {
    let s = statement(reference_facts("REF", "2024-Q1", 10), "2024-Q1");
    let p = statement(replace(reference_facts("REF", "2023-Q1", 5), "gross_profit", 20e6), "2023-Q1");
    assert_eq!(
        evaluate_health_scorecard(&s.items, Some(&p.items)),
        evaluate_health_scorecard_as_of(&s, Some(&p))
    );
}

// ---------------------------------------------------------------------------------------------
// Valuation history
// ---------------------------------------------------------------------------------------------

/// Midday UTC on the 15th of each month from Jan 2020, `n` months.
fn monthly(n: i64) -> Vec<i64> {
    // 2020-01-15T12:00:00Z
    let start = 1_579_089_600 * 1_000_000_000;
    (0..n).map(|i| start + i * 30 * DAY + (i / 2) * DAY).collect()
}

#[test]
fn pe_history_percentile_matches_the_hand_calculation() {
    // One FY2019 statement known before the first close: EPS 2.2. Ten monthly closes give P/E
    // 12, 15, 18, 22, 25, 30, 35, 40, 45, 50 (the M37 reference series); the latest is 50.
    let mut store = PointInTimeFundamentalsStore::new();
    let ts = monthly(10);
    store.ingest(reference_facts("REF", "2019-FY", ts[0] - DAY));
    let pes = [12.0, 15.0, 18.0, 22.0, 25.0, 30.0, 35.0, 40.0, 45.0, 50.0];
    let closes: Vec<(i64, f64)> = ts.iter().zip(pes).map(|(t, pe)| (*t, pe * 2.2)).collect();

    let h = valuation_history(&store, "REF", &closes, "pe_ratio", ts[9], VALUATION_WINDOW_YEARS).unwrap();
    assert_eq!(h.points.len(), 10);
    for (p, pe) in h.points.iter().zip(pes) {
        assert!((p.value - pe).abs() < 1e-9, "{} vs {pe}", p.value);
    }
    // Latest 50 is the highest: 10 / 10 = 100th percentile.
    assert_eq!(h.percentile, Some(100.0));

    // Re-price the latest close to P/E 25.
    let mut repriced = closes.clone();
    repriced[9].1 = 25.0 * 2.2;
    let h = valuation_history(&store, "REF", &repriced, "pe_ratio", ts[9], VALUATION_WINDOW_YEARS).unwrap();
    // Points: 12 15 18 22 25 30 35 40 45 25 -> six are <= 25: 60th percentile.
    assert!((h.current.unwrap() - 25.0).abs() < 1e-9);
    let values: Vec<f64> = h.points.iter().map(|p| p.value).collect();
    assert_eq!(h.percentile, multiple_percentile(&values, h.current.unwrap()));
    assert_eq!(h.percentile, Some(60.0));
}

#[test]
fn history_keeps_one_point_per_month_and_only_the_window() {
    let mut store = PointInTimeFundamentalsStore::new();
    let ts = monthly(80); // about 6.6 years
    store.ingest(reference_facts("REF", "2019-FY", ts[0] - DAY));
    let mut closes: Vec<(i64, f64)> = ts.iter().map(|t| (*t, 44.0)).collect();
    // A second, later close in the last month replaces that month's first.
    closes.push((ts[79] + DAY, 66.0));
    let as_of = ts[79] + DAY;
    let h = valuation_history(&store, "REF", &closes, "pe_ratio", as_of, 5).unwrap();
    // Five years back from the last close keeps 60 or 61 months, never the first 19.
    assert!((60..=61).contains(&h.points.len()), "{}", h.points.len());
    assert!(h.points.first().unwrap().ts_ns > as_of - 5 * 366 * DAY);
    assert!((h.current.unwrap() - 30.0).abs() < 1e-9, "66 / 2.2 = 30");
}

#[test]
fn history_uses_only_statements_known_at_each_close() {
    // FY2019 (EPS 2.2) known from the start; FY2020 with net income doubled (EPS 4.4) known from
    // the fourth close. A constant price of 44 gives P/E 20, then 10.
    let mut store = PointInTimeFundamentalsStore::new();
    let ts = monthly(6);
    store.ingest(reference_facts("REF", "2019-FY", ts[0] - DAY));
    let fy20 = replace(
        replace(reference_facts("REF", "2020-FY", ts[3] - DAY), "net_income", 22e6),
        "eps_diluted",
        4.4,
    );
    store.ingest(fy20);
    let closes: Vec<(i64, f64)> = ts.iter().map(|t| (*t, 44.0)).collect();
    let h = valuation_history(&store, "REF", &closes, "pe_ratio", ts[5], 5).unwrap();
    let got: Vec<(String, f64)> =
        h.points.iter().map(|p| (p.period.clone(), (p.value * 1e6).round() / 1e6)).collect();
    let want: Vec<(String, f64)> = ["2019-FY", "2019-FY", "2019-FY", "2020-FY", "2020-FY", "2020-FY"]
        .iter()
        .zip([20.0, 20.0, 20.0, 10.0, 10.0, 10.0])
        .map(|(p, v)| ((*p).to_string(), v))
        .collect();
    assert_eq!(got, want);
    // Latest 10 among 20,20,20,10,10,10: three <= 10 -> 50th percentile.
    assert_eq!(h.percentile, Some(50.0));
}

#[test]
fn history_ignores_quarterly_statements_and_unknown_multiples() {
    let mut store = PointInTimeFundamentalsStore::new();
    let ts = monthly(3);
    store.ingest(reference_facts("REF", "2020-Q1", ts[0] - DAY));
    let closes: Vec<(i64, f64)> = ts.iter().map(|t| (*t, 44.0)).collect();
    let h = valuation_history(&store, "REF", &closes, "pe_ratio", ts[2], 5).unwrap();
    assert!(h.points.is_empty());
    assert_eq!((h.current, h.percentile), (None, None));
    assert!(valuation_history(&store, "REF", &closes, "gross_margin", ts[2], 5).is_none());
}

// ---------------------------------------------------------------------------------------------
// Restatements and data age
// ---------------------------------------------------------------------------------------------

#[test]
fn restatements_list_the_original_and_restated_values_with_their_dates() {
    let mut store = PointInTimeFundamentalsStore::new();
    let mut facts = reference_facts("REF", "2024-Q1", 10 * DAY);
    facts.push(fact("REF", "2024-Q1", 1, "revenue", 52_000_000.0, 40 * DAY, 1));
    store.ingest(facts);
    assert!(restatements(&store, "REF", "2024-Q1", 39 * DAY).is_empty(), "not known yet");
    let r = restatements(&store, "REF", "2024-Q1", 40 * DAY);
    assert_eq!(
        r,
        vec![(
            "revenue".to_string(),
            vec![
                Revision { value: 50_000_000.0, known_at_ns: 10 * DAY, revision: 0 },
                Revision { value: 52_000_000.0, known_at_ns: 40 * DAY, revision: 1 },
            ],
        )]
    );
}

#[test]
fn data_age_is_in_whole_days() {
    assert_eq!(data_age_days(0, STALE_AFTER_DAYS * DAY), STALE_AFTER_DAYS);
    assert_eq!(data_age_days(0, DAY - 1), 0);
}
