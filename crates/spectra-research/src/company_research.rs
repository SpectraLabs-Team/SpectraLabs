//! Company Research & Financial Ratios Engine (M37).
//!
//! Computes valuation, profitability, leverage, and liquidity ratios from
//! balance sheet, income statement, and cash flow statement line items.
//! Provides statement tie-out validation, historical multiple percentiles,
//! and objective rule-based financial health scorecards without buy/sell advice.

/// Fundamental financial statement items for a reporting period.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct FinancialStatementItems {
    pub period: String,
    pub fiscal_year: u16,
    // Income Statement
    pub revenue: f64,
    pub cost_of_goods_sold: f64,
    pub gross_profit: f64,
    pub operating_expenses: f64,
    pub operating_income: f64,
    pub interest_expense: f64,
    pub net_income: f64,
    pub diluted_shares_outstanding: f64,
    // Balance Sheet
    pub cash_and_equivalents: f64,
    pub current_assets: f64,
    pub inventory: f64,
    pub total_assets: f64,
    pub current_liabilities: f64,
    pub total_debt: f64,
    pub total_liabilities: f64,
    pub stockholders_equity: f64,
    // Cash Flow
    pub operating_cash_flow: f64,
    pub capital_expenditures: f64,
    pub free_cash_flow: f64,
}

/// Balance sheet tie-out validation result.
#[derive(Debug, Clone, PartialEq)]
pub struct StatementTieOut {
    pub is_balanced: bool,
    pub assets_minus_liabilities_and_equity: f64,
    pub tolerance: f64,
}

impl FinancialStatementItems {
    /// A line by its [`STATEMENT_FIELDS`] name; `None` for an unknown name.
    pub fn field(&self, field: &str) -> Option<f64> {
        Some(match field {
            "revenue" => self.revenue,
            "cost_of_goods_sold" => self.cost_of_goods_sold,
            "gross_profit" => self.gross_profit,
            "operating_expenses" => self.operating_expenses,
            "operating_income" => self.operating_income,
            "interest_expense" => self.interest_expense,
            "net_income" => self.net_income,
            "diluted_shares_outstanding" => self.diluted_shares_outstanding,
            "cash_and_equivalents" => self.cash_and_equivalents,
            "current_assets" => self.current_assets,
            "inventory" => self.inventory,
            "total_assets" => self.total_assets,
            "current_liabilities" => self.current_liabilities,
            "total_debt" => self.total_debt,
            "total_liabilities" => self.total_liabilities,
            "stockholders_equity" => self.stockholders_equity,
            "operating_cash_flow" => self.operating_cash_flow,
            "capital_expenditures" => self.capital_expenditures,
            "free_cash_flow" => self.free_cash_flow,
            _ => return None,
        })
    }

    /// Validates accounting balance sheet identity: Assets == Liabilities + Equity.
    pub fn verify_tie_out(&self, tolerance: f64) -> StatementTieOut {
        let diff = (self.total_assets - (self.total_liabilities + self.stockholders_equity)).abs();
        StatementTieOut {
            is_balanced: diff <= tolerance,
            assets_minus_liabilities_and_equity: diff,
            tolerance,
        }
    }
}

/// Key financial ratios computed for a company.
#[derive(Debug, Clone, PartialEq)]
pub struct CompanyRatios {
    // Valuation Ratios
    pub pe_ratio: Option<f64>,
    pub pb_ratio: Option<f64>,
    pub ps_ratio: Option<f64>,
    pub ev_to_ebitda: Option<f64>,
    pub price_to_fcf: Option<f64>,
    // Profitability Ratios
    pub gross_margin: Option<f64>,
    pub operating_margin: Option<f64>,
    pub net_margin: Option<f64>,
    pub return_on_equity: Option<f64>,
    pub return_on_assets: Option<f64>,
    // Leverage & Solvency Ratios
    pub debt_to_equity: Option<f64>,
    pub debt_to_assets: Option<f64>,
    pub interest_coverage: Option<f64>,
    // Liquidity Ratios
    pub current_ratio: Option<f64>,
    pub quick_ratio: Option<f64>,
    pub cash_ratio: Option<f64>,
}

/// Computes financial ratios given financial statement items and market quote.
pub fn compute_ratios(stmt: &FinancialStatementItems, share_price: f64) -> CompanyRatios {
    let mcap = stmt.diluted_shares_outstanding * share_price;
    let eps = if stmt.diluted_shares_outstanding > 0.0 {
        stmt.net_income / stmt.diluted_shares_outstanding
    } else {
        0.0
    };

    let pe_ratio = if eps > 0.0 { Some(share_price / eps) } else { None };

    let book_value_per_share = if stmt.diluted_shares_outstanding > 0.0 {
        stmt.stockholders_equity / stmt.diluted_shares_outstanding
    } else {
        0.0
    };
    let pb_ratio = if book_value_per_share > 0.0 { Some(share_price / book_value_per_share) } else { None };

    let ps_ratio = if stmt.revenue > 0.0 { Some(mcap / stmt.revenue) } else { None };

    // EV = Market Cap + Total Debt - Cash
    let enterprise_value = mcap + stmt.total_debt - stmt.cash_and_equivalents;
    // EBITDA approx = Operating Income + D&A (or operating income baseline)
    let ev_to_ebitda =
        if stmt.operating_income > 0.0 { Some(enterprise_value / stmt.operating_income) } else { None };

    let price_to_fcf = if stmt.free_cash_flow > 0.0 { Some(mcap / stmt.free_cash_flow) } else { None };

    // Profitability
    let gross_margin = if stmt.revenue > 0.0 { Some(stmt.gross_profit / stmt.revenue) } else { None };
    let operating_margin = if stmt.revenue > 0.0 { Some(stmt.operating_income / stmt.revenue) } else { None };
    let net_margin = if stmt.revenue > 0.0 { Some(stmt.net_income / stmt.revenue) } else { None };
    let return_on_equity =
        if stmt.stockholders_equity > 0.0 { Some(stmt.net_income / stmt.stockholders_equity) } else { None };
    let return_on_assets =
        if stmt.total_assets > 0.0 { Some(stmt.net_income / stmt.total_assets) } else { None };

    // Leverage
    let debt_to_equity =
        if stmt.stockholders_equity > 0.0 { Some(stmt.total_debt / stmt.stockholders_equity) } else { None };
    let debt_to_assets =
        if stmt.total_assets > 0.0 { Some(stmt.total_debt / stmt.total_assets) } else { None };
    let interest_coverage =
        if stmt.interest_expense > 0.0 { Some(stmt.operating_income / stmt.interest_expense) } else { None };

    // Liquidity
    let current_ratio = if stmt.current_liabilities > 0.0 {
        Some(stmt.current_assets / stmt.current_liabilities)
    } else {
        None
    };
    let quick_ratio = if stmt.current_liabilities > 0.0 {
        Some((stmt.current_assets - stmt.inventory) / stmt.current_liabilities)
    } else {
        None
    };
    let cash_ratio = if stmt.current_liabilities > 0.0 {
        Some(stmt.cash_and_equivalents / stmt.current_liabilities)
    } else {
        None
    };

    CompanyRatios {
        pe_ratio,
        pb_ratio,
        ps_ratio,
        ev_to_ebitda,
        price_to_fcf,
        gross_margin,
        operating_margin,
        net_margin,
        return_on_equity,
        return_on_assets,
        debt_to_equity,
        debt_to_assets,
        interest_coverage,
        current_ratio,
        quick_ratio,
        cash_ratio,
    }
}

/// Calculate the exact empirical percentile of a current multiple among historical observations.
///
/// Formula: `100.0 * (count of values <= current) / total_count`.
pub fn multiple_percentile(history: &[f64], current: f64) -> Option<f64> {
    if history.is_empty() {
        return None;
    }
    let count = history.iter().filter(|&&v| v <= current).count();
    Some(100.0 * count as f64 / history.len() as f64)
}

/// Outcome of one scorecard rule.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuleOutcome {
    Pass,
    Fail,
    /// An input was missing (or, for rule 6, there was no prior-year statement): neither a pass nor
    /// a fail.
    NotEvaluated,
}

/// One scorecard rule and its result.
#[derive(Debug, Clone, PartialEq)]
pub struct HealthScoreCheck {
    pub name: String,
    pub description: String,
    /// The test, e.g. `Debt / Equity < 1.5`.
    pub rule: String,
    pub outcome: RuleOutcome,
    /// `outcome == Pass`.
    pub passed: bool,
    /// The value the rule tested (net income, D/E, current ratio, ...), or `None` when it could not
    /// be computed.
    pub value: Option<f64>,
    /// The statement lines the rule read, by field name (`prior_` for the prior-year statement).
    pub inputs: Vec<(String, f64)>,
}

/// Objective Financial Health Scorecard (no buy/sell advice; factual scoring only).
#[derive(Debug, Clone, PartialEq)]
pub struct FinancialHealthScorecard {
    /// Rules passed.
    pub score: u32,
    /// Rules on the scorecard: always the six D-2 rules.
    pub max_score: u32,
    /// Rules that could be evaluated (passed or failed).
    pub evaluated: u32,
    pub checks: Vec<HealthScoreCheck>,
}

/// Prudent leverage threshold of rule 4: Debt / Equity below this passes.
pub const MAX_DEBT_TO_EQUITY: f64 = 1.5;
/// Working capital threshold of rule 5: a current ratio at or above this passes.
pub const MIN_CURRENT_RATIO: f64 = 1.0;

/// Evaluates the six D-2 scorecard rules (`docs/models/m37-company-research-plan.md` section 5,
/// signed off 15 Nov 2026) on a full statement. Rule 6 needs the prior-year statement; without one
/// it is not evaluated.
pub fn evaluate_health_scorecard(
    current: &FinancialStatementItems,
    prior: Option<&FinancialStatementItems>,
) -> FinancialHealthScorecard {
    let prior_lines = prior.map(|p| move |f: &str| p.field(f));
    scorecard(&|f| current.field(f), prior_lines.as_ref().map(|g| g as Lines<'_>))
}

/// As [`evaluate_health_scorecard`], on point-in-time statements: a rule with a missing input is
/// not evaluated, never failed on a zero.
pub fn evaluate_health_scorecard_as_of(
    current: &StatementAsOf,
    prior: Option<&StatementAsOf>,
) -> FinancialHealthScorecard {
    let prior_lines = prior.map(|p| move |f: &str| p.get(f));
    scorecard(&|f| current.get(f), prior_lines.as_ref().map(|g| g as Lines<'_>))
}

type Lines<'a> = &'a dyn Fn(&str) -> Option<f64>;
/// A rule's test on its inputs, in order: whether it passed, and the value it tested.
type RuleTest<'a> = &'a dyn Fn(&[f64]) -> (bool, Option<f64>);

fn scorecard(cur: Lines<'_>, prior: Option<Lines<'_>>) -> FinancialHealthScorecard {
    let check = |name: &str, description: &str, rule: &str, fields: &[&str], test: RuleTest<'_>| {
        let values: Option<Vec<f64>> = fields.iter().map(|f| cur(f)).collect();
        let inputs = fields.iter().filter_map(|f| cur(f).map(|v| ((*f).to_string(), v))).collect();
        let (outcome, value) = match values {
            Some(v) => {
                let (pass, value) = test(&v);
                (if pass { RuleOutcome::Pass } else { RuleOutcome::Fail }, value)
            }
            None => (RuleOutcome::NotEvaluated, None),
        };
        HealthScoreCheck {
            name: name.into(),
            description: description.into(),
            rule: rule.into(),
            outcome,
            passed: outcome == RuleOutcome::Pass,
            value,
            inputs,
        }
    };

    let mut checks = vec![
        // 1. Positive Net Income
        check(
            "Positive Net Income",
            "Net income for the period is above zero",
            "Net Income > 0",
            &["net_income"],
            &|v| (v[0] > 0.0, Some(v[0])),
        ),
        // 2. Positive Operating Cash Flow
        check(
            "Positive Operating Cash Flow",
            "Operating cash flow for the period is above zero",
            "Operating Cash Flow > 0",
            &["operating_cash_flow"],
            &|v| (v[0] > 0.0, Some(v[0])),
        ),
        // 3. Cash Flow exceeds Net Income (high accrual quality)
        check(
            "Cash Flow exceeds Net Income",
            "Operating cash flow is higher than net income (high accrual quality)",
            "Operating Cash Flow > Net Income",
            &["operating_cash_flow", "net_income"],
            &|v| (v[0] > v[1], Some(v[0] - v[1])),
        ),
        // 4. Prudent leverage (Debt/Equity < 1.5). D/E is not meaningful at zero or negative
        // equity, which fails the rule.
        check(
            "Prudent leverage (Debt/Equity < 1.5)",
            "Total debt is less than 1.5 times shareholders' equity",
            "Total Debt / Shareholders' Equity < 1.5",
            &["total_debt", "stockholders_equity"],
            &|v| {
                let de = (v[1] > 0.0).then(|| v[0] / v[1]);
                (de.is_some_and(|d| d < MAX_DEBT_TO_EQUITY), de)
            },
        ),
        // 5. Adequate working capital (Current Ratio >= 1.0). No current liabilities fails, as before.
        check(
            "Adequate working capital (Current Ratio >= 1.0)",
            "Current assets are at least equal to current liabilities",
            "Current Assets / Current Liabilities >= 1.0",
            &["current_assets", "current_liabilities"],
            &|v| {
                let cr = (v[1] > 0.0).then(|| v[0] / v[1]);
                (cr.is_some_and(|c| c >= MIN_CURRENT_RATIO), cr)
            },
        ),
    ];

    // 6. Gross margin expansion YoY: this period's gross margin above the prior year's.
    let margin = |lines: Lines<'_>| -> Option<Option<f64>> {
        let (gp, rev) = (lines("gross_profit")?, lines("revenue")?);
        Some((rev > 0.0).then(|| gp / rev))
    };
    let (name, description, rule) = (
        "Gross margin expansion YoY",
        "Gross margin is higher than in the same period a year earlier",
        "Gross Margin > prior-year Gross Margin",
    );
    let mut inputs: Vec<(String, f64)> =
        ["gross_profit", "revenue"].iter().filter_map(|f| cur(f).map(|v| ((*f).to_string(), v))).collect();
    let (outcome, value) = match (margin(cur), prior) {
        (Some(now), Some(prior)) => {
            inputs.extend(
                ["gross_profit", "revenue"]
                    .iter()
                    .filter_map(|f| prior(f).map(|v| (format!("prior_{f}"), v))),
            );
            match margin(prior) {
                // Zero or negative revenue in either year fails, as before.
                Some(then) => {
                    let pass = matches!((now, then), (Some(n), Some(t)) if n > t);
                    (if pass { RuleOutcome::Pass } else { RuleOutcome::Fail }, now)
                }
                None => (RuleOutcome::NotEvaluated, now),
            }
        }
        (now, _) => (RuleOutcome::NotEvaluated, now.flatten()),
    };
    checks.push(HealthScoreCheck {
        name: name.into(),
        description: description.into(),
        rule: rule.into(),
        outcome,
        passed: outcome == RuleOutcome::Pass,
        value,
        inputs,
    });

    let count = |o: RuleOutcome| checks.iter().filter(|c| c.outcome == o).count() as u32;
    let score = count(RuleOutcome::Pass);
    let evaluated = score + count(RuleOutcome::Fail);
    FinancialHealthScorecard { score, max_score: checks.len() as u32, evaluated, checks }
}

/// The same period one fiscal year earlier: `2024-Q1` -> `2023-Q1`, `2024-FY` -> `2023-FY`.
pub fn prior_year_period(period: &str) -> Option<String> {
    let (year, rest) = period.split_once('-')?;
    let year: u16 = year.parse().ok()?;
    Some(format!("{}-{rest}", year.checked_sub(1)?))
}

/// Statement line items, by field name, in the order of [`FinancialStatementItems`].
pub const STATEMENT_FIELDS: [&str; 19] = [
    "revenue",
    "cost_of_goods_sold",
    "gross_profit",
    "operating_expenses",
    "operating_income",
    "interest_expense",
    "net_income",
    "diluted_shares_outstanding",
    "cash_and_equivalents",
    "current_assets",
    "inventory",
    "total_assets",
    "current_liabilities",
    "total_debt",
    "total_liabilities",
    "stockholders_equity",
    "operating_cash_flow",
    "capital_expenditures",
    "free_cash_flow",
];

/// A statement built from point-in-time fundamentals (M34): only values known at `as_of`.
#[derive(Debug, Clone, PartialEq)]
pub struct StatementAsOf {
    pub items: FinancialStatementItems,
    /// Fields of [`STATEMENT_FIELDS`] that had a value; every other field is 0 in `items` and
    /// must be read as missing, not as zero.
    pub found: Vec<&'static str>,
    /// The latest known-at time (ns) among the values used.
    pub known_at_ns: i64,
}

impl StatementAsOf {
    /// The value of a field, or `None` if it was missing.
    pub fn get(&self, field: &str) -> Option<f64> {
        if !self.found.contains(&field) {
            return None;
        }
        self.items.field(field)
    }
}

/// The most recent period of `symbol` with any value known at `as_of_ts_ns`: the highest fiscal
/// year, and within it the full year after the fourth quarter.
pub fn latest_period(
    store: &spectra_data::fundamentals::PointInTimeFundamentalsStore,
    symbol: &str,
    as_of_ts_ns: i64,
) -> Option<String> {
    store
        .records()
        .iter()
        .filter(|r| r.symbol.eq_ignore_ascii_case(symbol) && r.publication_ts_ns <= as_of_ts_ns)
        .max_by_key(|r| (r.fiscal_year, if r.fiscal_quarter == 0 { 5 } else { r.fiscal_quarter }))
        .map(|r| r.period.clone())
}

/// The statement of `symbol` for `period` as known at `as_of_ts_ns`, from the latest revision of
/// each value published by then. `None` if nothing for that period was known yet.
///
/// Loaded metrics map to fields by name; three fields are derived when their inputs are known:
/// `cost_of_goods_sold = revenue - gross_profit`, `free_cash_flow = operating_cash_flow -
/// capital_expenditures`, `diluted_shares_outstanding = net_income / eps_diluted`. `total_debt` is
/// long-term debt. Operating expenses, interest expense and inventory are loaded from the store.
pub fn statement_as_of(
    store: &spectra_data::fundamentals::PointInTimeFundamentalsStore,
    symbol: &str,
    period: &str,
    as_of_ts_ns: i64,
) -> Option<StatementAsOf> {
    let mut known_at_ns = None;
    let mut value = |metric: &str| {
        let r = store.query_point_in_time(symbol, period, metric, as_of_ts_ns)?;
        known_at_ns = Some(known_at_ns.map_or(r.publication_ts_ns, |t: i64| t.max(r.publication_ts_ns)));
        Some(r.value)
    };
    let mut items =
        FinancialStatementItems { period: period.to_string(), ..FinancialStatementItems::default() };
    let mut found = Vec::new();
    let loaded: [(&'static str, &str, &mut f64); 15] = [
        ("revenue", "revenue", &mut items.revenue),
        ("gross_profit", "gross_profit", &mut items.gross_profit),
        ("operating_expenses", "operating_expenses", &mut items.operating_expenses),
        ("operating_income", "operating_income", &mut items.operating_income),
        ("interest_expense", "interest_expense", &mut items.interest_expense),
        ("net_income", "net_income", &mut items.net_income),
        ("cash_and_equivalents", "cash_and_equivalents", &mut items.cash_and_equivalents),
        ("current_assets", "current_assets", &mut items.current_assets),
        ("inventory", "inventory", &mut items.inventory),
        ("total_assets", "total_assets", &mut items.total_assets),
        ("current_liabilities", "current_liabilities", &mut items.current_liabilities),
        ("total_debt", "long_term_debt", &mut items.total_debt),
        ("total_liabilities", "total_liabilities", &mut items.total_liabilities),
        ("stockholders_equity", "stockholders_equity", &mut items.stockholders_equity),
        ("operating_cash_flow", "operating_cash_flow", &mut items.operating_cash_flow),
    ];
    for (field, metric, slot) in loaded {
        if let Some(v) = value(metric) {
            *slot = v;
            found.push(field);
        }
    }
    if let Some(capex) = value("capital_expenditures") {
        items.capital_expenditures = capex;
        found.push("capital_expenditures");
    }
    let eps = value("eps_diluted");
    let known_at_ns = known_at_ns?;
    if found.contains(&"revenue") && found.contains(&"gross_profit") {
        items.cost_of_goods_sold = items.revenue - items.gross_profit;
        found.push("cost_of_goods_sold");
    }
    if found.contains(&"operating_cash_flow") && found.contains(&"capital_expenditures") {
        items.free_cash_flow = items.operating_cash_flow - items.capital_expenditures;
        found.push("free_cash_flow");
    }
    if let Some(eps) = eps.filter(|e| *e != 0.0 && found.contains(&"net_income")) {
        items.diluted_shares_outstanding = items.net_income / eps;
        found.push("diluted_shares_outstanding");
    }
    items.fiscal_year = store
        .records()
        .iter()
        .find(|r| r.symbol.eq_ignore_ascii_case(symbol) && r.period.eq_ignore_ascii_case(period))
        .map_or(items.fiscal_year, |r| r.fiscal_year);
    found.sort_by_key(|f| STATEMENT_FIELDS.iter().position(|s| s == f));
    Some(StatementAsOf { items, found, known_at_ns })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_statement() -> FinancialStatementItems {
        FinancialStatementItems {
            period: "2024-FY".into(),
            fiscal_year: 2024,
            revenue: 100_000_000.0,
            cost_of_goods_sold: 60_000_000.0,
            gross_profit: 40_000_000.0,
            operating_expenses: 15_000_000.0,
            operating_income: 25_000_000.0,
            interest_expense: 2_000_000.0,
            net_income: 18_000_000.0,
            diluted_shares_outstanding: 10_000_000.0,
            cash_and_equivalents: 20_000_000.0,
            current_assets: 50_000_000.0,
            inventory: 10_000_000.0,
            total_assets: 150_000_000.0,
            current_liabilities: 30_000_000.0,
            total_debt: 40_000_000.0,
            total_liabilities: 60_000_000.0,
            stockholders_equity: 90_000_000.0, // 60M liabilities + 90M equity = 150M total assets
            operating_cash_flow: 22_000_000.0,
            capital_expenditures: 5_000_000.0,
            free_cash_flow: 17_000_000.0,
        }
    }

    #[test]
    fn test_statement_tie_out() {
        let stmt = sample_statement();
        let tie_out = stmt.verify_tie_out(1.0);
        assert!(tie_out.is_balanced);
        assert_eq!(tie_out.assets_minus_liabilities_and_equity, 0.0);
    }

    #[test]
    fn test_ratio_engine_calculations() {
        let stmt = sample_statement();
        let share_price = 36.0; // Market cap = 360M
        let r = compute_ratios(&stmt, share_price);

        // EPS = 18M / 10M = 1.8 -> PE = 36 / 1.8 = 20.0
        assert_eq!(r.pe_ratio, Some(20.0));
        // Gross margin = 40M / 100M = 40%
        assert_eq!(r.gross_margin, Some(0.40));
        // Net margin = 18M / 100M = 18%
        assert_eq!(r.net_margin, Some(0.18));
        // Current ratio = 50M / 30M = 1.6666...
        assert!((r.current_ratio.unwrap() - (50.0 / 30.0)).abs() < 1e-10);
        // Debt to equity = 40M / 90M = 0.4444...
        assert!((r.debt_to_equity.unwrap() - (40.0 / 90.0)).abs() < 1e-10);
    }

    #[test]
    fn test_multiple_percentile() {
        let history = vec![10.0, 15.0, 20.0, 25.0, 30.0];
        // 20.0 is the 3rd out of 5 values (<= 20.0: 10, 15, 20) -> 3/5 = 60.0%
        assert_eq!(multiple_percentile(&history, 20.0), Some(60.0));
        assert_eq!(multiple_percentile(&history, 5.0), Some(0.0));
        assert_eq!(multiple_percentile(&history, 35.0), Some(100.0));
    }

    #[test]
    fn test_health_scorecard_rules() {
        let stmt = sample_statement();
        let card = evaluate_health_scorecard(&stmt, None);
        // Rules 1-5 pass; rule 6 needs the prior year, so it is listed but not evaluated.
        assert_eq!((card.score, card.evaluated, card.max_score), (5, 5, 6));
        for check in &card.checks[..5] {
            assert!(check.passed);
        }
        assert_eq!(card.checks[5].outcome, RuleOutcome::NotEvaluated);
    }

    fn fact(
        metric: &str,
        period: &str,
        quarter: u8,
        value: f64,
        known_at: i64,
        revision: u32,
    ) -> spectra_data::FundamentalRecord {
        spectra_data::FundamentalRecord {
            symbol: "EXA".into(),
            period: period.into(),
            fiscal_year: 2024,
            fiscal_quarter: quarter,
            metric: metric.into(),
            value,
            currency: "USD".into(),
            publication_ts_ns: known_at,
            restatement_index: revision,
            filing_ref: format!("F-{known_at}-{revision}"),
        }
    }

    #[test]
    fn statement_as_of_sees_only_values_known_then() {
        let mut store = spectra_data::PointInTimeFundamentalsStore::new();
        store.ingest(vec![
            fact("revenue", "2024-Q1", 1, 100.0, 10, 0),
            fact("gross_profit", "2024-Q1", 1, 40.0, 10, 0),
            fact("net_income", "2024-Q1", 1, 12.0, 10, 0),
            fact("eps_diluted", "2024-Q1", 1, 0.5, 10, 0),
            fact("operating_cash_flow", "2024-Q1", 1, 30.0, 10, 0),
            fact("capital_expenditures", "2024-Q1", 1, 8.0, 10, 0),
            fact("revenue", "2024-Q1", 1, 110.0, 20, 1),
        ]);
        assert!(statement_as_of(&store, "EXA", "2024-Q1", 9).is_none(), "nothing known before the filing");

        let first = statement_as_of(&store, "exa", "2024-Q1", 10).unwrap();
        assert_eq!((first.items.revenue, first.known_at_ns, first.items.fiscal_year), (100.0, 10, 2024));
        // Derived: 100 - 40 = 60, 30 - 8 = 22, 12 / 0.5 = 24 shares.
        assert_eq!(first.get("cost_of_goods_sold"), Some(60.0));
        assert_eq!(first.get("free_cash_flow"), Some(22.0));
        assert_eq!(first.get("diluted_shares_outstanding"), Some(24.0));
        // Not loaded from EDGAR: missing, never a zero.
        assert_eq!((first.get("inventory"), first.get("interest_expense")), (None, None));
        assert_eq!(first.found.first(), Some(&"revenue"), "fields come in statement order");

        let restated = statement_as_of(&store, "EXA", "2024-Q1", 20).unwrap();
        assert_eq!((restated.items.revenue, restated.get("cost_of_goods_sold")), (110.0, Some(70.0)));
        assert_eq!(restated.known_at_ns, 20);
    }

    #[test]
    fn latest_period_prefers_the_newest_known_period() {
        let mut store = spectra_data::PointInTimeFundamentalsStore::new();
        store.ingest(vec![
            fact("revenue", "2024-Q4", 4, 1.0, 10, 0),
            fact("revenue", "2024-FY", 0, 4.0, 30, 0),
        ]);
        assert_eq!(latest_period(&store, "EXA", 5), None);
        assert_eq!(latest_period(&store, "EXA", 10).as_deref(), Some("2024-Q4"));
        assert_eq!(latest_period(&store, "EXA", 30).as_deref(), Some("2024-FY"));
    }

    #[test]
    fn statement_loads_operating_expenses_interest_expense_and_inventory_for_m37_ratios() {
        let mut store = spectra_data::PointInTimeFundamentalsStore::new();
        store.ingest(vec![
            fact("revenue", "2024-Q1", 1, 100_000_000.0, 10, 0),
            fact("operating_expenses", "2024-Q1", 1, 15_000_000.0, 10, 0),
            fact("operating_income", "2024-Q1", 1, 25_000_000.0, 10, 0),
            fact("interest_expense", "2024-Q1", 1, 2_500_000.0, 10, 0),
            fact("current_assets", "2024-Q1", 1, 50_000_000.0, 10, 0),
            fact("inventory", "2024-Q1", 1, 10_000_000.0, 10, 0),
            fact("current_liabilities", "2024-Q1", 1, 20_000_000.0, 10, 0),
            fact("net_income", "2024-Q1", 1, 18_000_000.0, 10, 0),
        ]);

        let stmt = statement_as_of(&store, "EXA", "2024-Q1", 10).unwrap();
        assert_eq!(stmt.get("operating_expenses"), Some(15_000_000.0));
        assert_eq!(stmt.get("interest_expense"), Some(2_500_000.0));
        assert_eq!(stmt.get("inventory"), Some(10_000_000.0));

        let ratios = compute_ratios(&stmt.items, 100.0);
        // Interest coverage = operating_income (25M) / interest_expense (2.5M) = 10.0
        assert_eq!(ratios.interest_coverage, Some(10.0));
        // Quick ratio = (current_assets (50M) - inventory (10M)) / current_liabilities (20M) = 40M / 20M = 2.0
        assert_eq!(ratios.quick_ratio, Some(2.0));
    }
}
