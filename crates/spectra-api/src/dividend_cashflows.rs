//! Portfolio dividend calendar and automated cash-flow projections (M42).
//!
//! Provides:
//! 1. Dividend Calendar: mapping portfolio holdings to corporate action dividends,
//!    computing gross dividend, 10% Indian TDS withholding (Section 194/194K), net payout,
//!    and upcoming cash inflows.
//! 2. Automated Cash-Flow Projections: multi-period forward simulations comparing
//!    dividend re-investment (DRIP) against cash holding, tracking cash balances, portfolio equity,
//!    and cash drag (in basis points) versus a fully-invested benchmark.

use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::response::Response;
use axum::Extension;
use chrono::{DateTime, Datelike, Utc};
use serde::{Deserialize, Serialize};
use spectra_db::corporate_actions::{self, CorporateActionRow};
use spectra_db::portfolios::{self, PortfolioWithHoldings};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::jobs_api::{context, db_error, to_json};
use crate::portfolios_api::{ensure_can_edit, NOT_FOUND};
use crate::{error_response, AppState, Identity};

/// Default TDS rate under Section 194 / 194K of the Indian Income Tax Act (10%).
pub const DEFAULT_TDS_RATE: f64 = 0.10;
/// Default initial capital for portfolio simulations (₹10,00,000 / 10 Lakh).
pub const DEFAULT_PORTFOLIO_CAPITAL: f64 = 1_000_000.0;
/// Default estimated annual dividend yield if no corporate actions exist (2.0%).
pub const DEFAULT_ANNUAL_DIVIDEND_YIELD: f64 = 0.02;
/// Default benchmark annual return (10.0% p.a.).
pub const DEFAULT_BENCHMARK_ANNUAL_RETURN: f64 = 0.10;

/// Query parameters for `GET /api/v1/portfolios/{id}/dividends`.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct PortfolioDividendsQuery {
    /// Optional corporate action set ID filter.
    pub set_id: Option<Uuid>,
    /// Optional from-date (ISO 8601 or YYYY-MM-DD). Defaults to start of current year.
    pub from: Option<String>,
    /// Optional to-date (ISO 8601 or YYYY-MM-DD).
    pub to: Option<String>,
    /// Portfolio capital for estimating rupee payouts. Defaults to 1,000,000.0 (₹10 Lakh).
    pub portfolio_capital: Option<f64>,
    /// TDS withholding rate. Defaults to 0.10 (10% under Section 194 / 194K).
    pub tds_rate: Option<f64>,
}

/// A single dividend event in the portfolio calendar.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct DividendCalendarEvent {
    pub id: Uuid,
    pub symbol: String,
    pub ex_date: DateTime<Utc>,
    /// Formatted date `YYYY-MM-DD`.
    pub ex_date_str: String,
    /// Dividend per share in currency (₹).
    pub dividend_per_share: f64,
    /// Target portfolio weight (fraction, e.g. 0.25).
    pub portfolio_weight: f64,
    /// Capital allocated to this holding (`portfolio_capital * portfolio_weight`).
    pub allocated_capital: f64,
    /// Estimated shares held (derived from allocated capital / estimated share price).
    pub estimated_shares: f64,
    /// Estimated gross dividend payout (`estimated_shares * dividend_per_share`).
    pub gross_payout: f64,
    /// Indian TDS withheld (e.g. 10% under Sec 194).
    pub tds_withheld: f64,
    /// Net cash payout received (`gross_payout - tds_withheld`).
    pub net_payout: f64,
}

/// Portfolio dividend calendar view response.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct PortfolioDividendCalendarView {
    pub portfolio_id: Uuid,
    pub portfolio_name: String,
    pub portfolio_capital: f64,
    pub tds_rate: f64,
    /// Upcoming and historical dividend events for portfolio symbols.
    pub events: Vec<DividendCalendarEvent>,
    /// Total expected gross dividends over the calendar range.
    pub total_gross_dividends: f64,
    /// Total estimated TDS withheld.
    pub total_tds_withheld: f64,
    /// Total net cash payout receivable.
    pub total_net_dividends: f64,
    /// Expected net inflow in the next 30 days.
    pub next_30_days_inflow: f64,
    /// Expected net inflow in the next 90 days.
    pub next_90_days_inflow: f64,
    /// Annualized dividend yield percentage (e.g. 2.45%).
    pub estimated_annual_yield_pct: f64,
}

/// Request body for `POST /api/v1/portfolios/{id}/simulate-cashflows`.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SimulateCashflowsBody {
    /// Initial capital (₹), defaults to 1,000,000.0.
    #[serde(default)]
    pub initial_capital: Option<f64>,
    /// Simulation duration in months (e.g. 12, 24, 36). Defaults to 12.
    #[serde(default)]
    pub simulation_months: Option<u32>,
    /// Whether dividends are automatically reinvested into basket holdings. Defaults to true.
    #[serde(default)]
    pub reinvest_dividends: Option<bool>,
    /// Transaction fee on dividend reinvestment in basis points (e.g. 5 bps = 0.0005). Defaults to 5.0.
    #[serde(default)]
    pub reinvest_fee_bps: Option<f64>,
    /// Expected annual dividend growth rate (e.g. 0.05 for 5% p.a.). Defaults to 0.0.
    #[serde(default)]
    pub annual_dividend_growth_rate: Option<f64>,
    /// TDS withholding rate. Defaults to 0.10 (10%).
    #[serde(default)]
    pub tds_rate: Option<f64>,
    /// Benchmark portfolio annual return rate (e.g. 0.12 for 12% p.a.). Defaults to 0.10.
    #[serde(default)]
    pub benchmark_annual_return: Option<f64>,
    /// Estimated annual dividend yield of basket (e.g. 0.025 for 2.5% p.a.). If omitted, computed from corporate actions or default 0.02.
    #[serde(default)]
    pub estimated_annual_yield: Option<f64>,
    /// Optional corporate action set ID to use for baseline yield.
    #[serde(default)]
    pub set_id: Option<Uuid>,
}

/// One period (month) simulation slice.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct CashflowPeriodPoint {
    pub period: u32,
    pub month_label: String,
    pub gross_dividend: f64,
    pub tds_withheld: f64,
    pub net_dividend: f64,
    pub reinvested_cash: f64,
    pub cumulative_gross_dividends: f64,
    pub cumulative_net_dividends: f64,
    pub cash_balance: f64,
    pub portfolio_equity: f64,
    pub benchmark_equity: f64,
    /// Cash drag in basis points relative to fully invested benchmark.
    pub cash_drag_bps: f64,
}

/// Response view for cash-flow simulation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct CashflowSimulationView {
    pub portfolio_id: Uuid,
    pub portfolio_name: String,
    pub initial_capital: f64,
    pub simulation_months: u32,
    pub reinvest_dividends: bool,
    pub tds_rate: f64,
    pub benchmark_annual_return: f64,
    pub annual_dividend_yield: f64,
    pub total_gross_dividends: f64,
    pub total_tds_withheld: f64,
    pub total_net_dividends: f64,
    pub final_cash_balance: f64,
    pub final_portfolio_equity: f64,
    pub final_benchmark_equity: f64,
    /// Total cash drag in bps at simulation end.
    pub final_cash_drag_bps: f64,
    /// Extra wealth gained (or loss saved) by reinvesting vs holding cash.
    pub drip_wealth_delta: f64,
    pub periods: Vec<CashflowPeriodPoint>,
}

/// Computes the dividend calendar events and metrics for a portfolio.
pub fn build_dividend_calendar(
    portfolio: &PortfolioWithHoldings,
    actions: &[CorporateActionRow],
    capital: f64,
    tds_rate: f64,
    now: DateTime<Utc>,
) -> PortfolioDividendCalendarView {
    let mut events = Vec::new();
    let mut total_gross = 0.0;
    let mut total_tds = 0.0;
    let mut total_net = 0.0;
    let mut next_30 = 0.0;
    let mut next_90 = 0.0;

    let thirty_days_later = now + chrono::Duration::days(30);
    let ninety_days_later = now + chrono::Duration::days(90);

    for action in actions {
        if action.action_kind != "dividend" {
            continue;
        }
        let div_per_share: f64 = action.dividend_amount.parse().unwrap_or(0.0);
        if div_per_share <= 0.0 {
            continue;
        }

        // Find weight of holding
        let weight = portfolio
            .holdings
            .iter()
            .find(|h| h.symbol.eq_ignore_ascii_case(&action.symbol))
            .map_or(0.0, |h| h.weight);

        let allocated_cap = capital * weight;
        // Assume reference price of ₹100 or standard normalized share unit
        let ref_price = 100.0;
        let estimated_shares = (allocated_cap / ref_price).floor();
        let gross = (estimated_shares * div_per_share).max(0.0);
        let tds = (gross * tds_rate).max(0.0);
        let net = (gross - tds).max(0.0);

        total_gross += gross;
        total_tds += tds;
        total_net += net;

        if action.ex_date >= now && action.ex_date <= thirty_days_later {
            next_30 += net;
        }
        if action.ex_date >= now && action.ex_date <= ninety_days_later {
            next_90 += net;
        }

        events.push(DividendCalendarEvent {
            id: action.id,
            symbol: action.symbol.clone(),
            ex_date: action.ex_date,
            ex_date_str: action.ex_date.format("%Y-%m-%d").to_string(),
            dividend_per_share: (div_per_share * 100.0).round() / 100.0,
            portfolio_weight: (weight * 10000.0).round() / 10000.0,
            allocated_capital: (allocated_cap * 100.0).round() / 100.0,
            estimated_shares,
            gross_payout: (gross * 100.0).round() / 100.0,
            tds_withheld: (tds * 100.0).round() / 100.0,
            net_payout: (net * 100.0).round() / 100.0,
        });
    }

    let estimated_annual_yield_pct =
        if capital > 0.0 { ((total_gross / capital) * 100.0 * 100.0).round() / 100.0 } else { 0.0 };

    PortfolioDividendCalendarView {
        portfolio_id: portfolio.portfolio.id,
        portfolio_name: portfolio.portfolio.name.clone(),
        portfolio_capital: (capital * 100.0).round() / 100.0,
        tds_rate,
        events,
        total_gross_dividends: (total_gross * 100.0).round() / 100.0,
        total_tds_withheld: (total_tds * 100.0).round() / 100.0,
        total_net_dividends: (total_net * 100.0).round() / 100.0,
        next_30_days_inflow: (next_30 * 100.0).round() / 100.0,
        next_90_days_inflow: (next_90 * 100.0).round() / 100.0,
        estimated_annual_yield_pct,
    }
}

/// Simulates multi-period cash-flows for a basket.
pub fn run_cashflow_simulation(
    portfolio: &PortfolioWithHoldings,
    initial_cap: f64,
    months: u32,
    reinvest: bool,
    reinvest_fee_bps: f64,
    growth_rate: f64,
    tds_rate: f64,
    benchmark_annual_return: f64,
    annual_yield: f64,
    now: DateTime<Utc>,
) -> CashflowSimulationView {
    let mut periods = Vec::with_capacity(months as usize);

    let monthly_bench_r = (1.0 + benchmark_annual_return).powf(1.0 / 12.0) - 1.0;
    let monthly_yield = annual_yield / 12.0;
    let reinvest_fee_fraction = reinvest_fee_bps / 10_000.0;

    let mut holdings_equity = initial_cap;
    let mut idle_cash = 0.0;
    let mut benchmark_equity = initial_cap;
    let mut cum_gross = 0.0;
    let mut cum_net = 0.0;
    let mut total_tds = 0.0;

    // Simulation without reinvestment to calculate DRIP delta
    let mut no_reinvest_holdings = initial_cap;
    let mut no_reinvest_cash = 0.0;

    let start_year = now.year();
    let start_month = now.month();

    for m in 1..=months {
        let sim_year = start_year + ((start_month - 1 + m) / 12) as i32;
        let sim_month = ((start_month - 1 + m) % 12) + 1;
        let month_label = format!("Month {m} ({sim_year:04}-{sim_month:02})");

        // Dividend growth multiplier
        let growth_mult = (1.0 + growth_rate).powf((m - 1) as f64 / 12.0);

        // Current holdings generate gross dividend
        let gross_div = holdings_equity * monthly_yield * growth_mult;
        let tds = gross_div * tds_rate;
        let net_div = (gross_div - tds).max(0.0);

        cum_gross += gross_div;
        cum_net += net_div;
        total_tds += tds;

        // Market appreciation on underlying holdings
        holdings_equity *= 1.0 + monthly_bench_r;

        let reinvested_cash = if reinvest {
            let fee = net_div * reinvest_fee_fraction;
            let to_reinvest = (net_div - fee).max(0.0);
            holdings_equity += to_reinvest;
            to_reinvest
        } else {
            idle_cash += net_div;
            0.0
        };

        // Update no-reinvest tracking for DRIP delta
        let no_reinvest_gross = no_reinvest_holdings * monthly_yield * growth_mult;
        let no_reinvest_net = (no_reinvest_gross * (1.0 - tds_rate)).max(0.0);
        no_reinvest_holdings *= 1.0 + monthly_bench_r;
        no_reinvest_cash += no_reinvest_net;

        // Benchmark: fully invested, reinvesting full gross dividend at benchmark rate
        benchmark_equity = benchmark_equity * (1.0 + monthly_bench_r) + gross_div;

        let portfolio_equity = holdings_equity + idle_cash;

        // Cash drag in bps against initial capital
        let cash_drag_bps = if initial_cap > 0.0 {
            ((benchmark_equity - portfolio_equity) / initial_cap) * 10_000.0
        } else {
            0.0
        };

        periods.push(CashflowPeriodPoint {
            period: m,
            month_label,
            gross_dividend: (gross_div * 100.0).round() / 100.0,
            tds_withheld: (tds * 100.0).round() / 100.0,
            net_dividend: (net_div * 100.0).round() / 100.0,
            reinvested_cash: (reinvested_cash * 100.0).round() / 100.0,
            cumulative_gross_dividends: (cum_gross * 100.0).round() / 100.0,
            cumulative_net_dividends: (cum_net * 100.0).round() / 100.0,
            cash_balance: (idle_cash * 100.0).round() / 100.0,
            portfolio_equity: (portfolio_equity * 100.0).round() / 100.0,
            benchmark_equity: (benchmark_equity * 100.0).round() / 100.0,
            cash_drag_bps: (cash_drag_bps * 10.0).round() / 10.0,
        });
    }

    let final_portfolio_equity = holdings_equity + idle_cash;
    let no_reinvest_final = no_reinvest_holdings + no_reinvest_cash;
    let drip_wealth_delta = if reinvest { final_portfolio_equity - no_reinvest_final } else { 0.0 };

    let final_cash_drag_bps = if initial_cap > 0.0 {
        ((benchmark_equity - final_portfolio_equity) / initial_cap) * 10_000.0
    } else {
        0.0
    };

    CashflowSimulationView {
        portfolio_id: portfolio.portfolio.id,
        portfolio_name: portfolio.portfolio.name.clone(),
        initial_capital: (initial_cap * 100.0).round() / 100.0,
        simulation_months: months,
        reinvest_dividends: reinvest,
        tds_rate,
        benchmark_annual_return,
        annual_dividend_yield: (annual_yield * 10000.0).round() / 10000.0,
        total_gross_dividends: (cum_gross * 100.0).round() / 100.0,
        total_tds_withheld: (total_tds * 100.0).round() / 100.0,
        total_net_dividends: (cum_net * 100.0).round() / 100.0,
        final_cash_balance: (idle_cash * 100.0).round() / 100.0,
        final_portfolio_equity: (final_portfolio_equity * 100.0).round() / 100.0,
        final_benchmark_equity: (benchmark_equity * 100.0).round() / 100.0,
        final_cash_drag_bps: (final_cash_drag_bps * 10.0).round() / 10.0,
        drip_wealth_delta: (drip_wealth_delta * 100.0).round() / 100.0,
        periods,
    }
}

/// Handler for `GET /api/v1/portfolios/{id}/dividends`.
#[utoipa::path(
    get,
    path = "/api/v1/portfolios/{id}/dividends",
    tag = "portfolios",
    params(
        ("id" = Uuid, Path, description = "Portfolio ID"),
        ("set_id" = Option<Uuid>, Query, description = "Corporate action set ID filter"),
        ("from" = Option<String>, Query, description = "From date"),
        ("to" = Option<String>, Query, description = "To date"),
        ("portfolio_capital" = Option<f64>, Query, description = "Portfolio capital for calculating cash inflows"),
        ("tds_rate" = Option<f64>, Query, description = "TDS withholding rate (default 0.10)")
    ),
    responses(
        (status = 200, description = "Portfolio dividend calendar and expected inflows", body = PortfolioDividendCalendarView),
        (status = 404, description = "Portfolio not found", body = crate::openapi::ErrorDoc)
    )
)]
pub(crate) async fn get_portfolio_dividends(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    path: Result<Path<Uuid>, axum::extract::rejection::PathRejection>,
    Query(query): Query<PortfolioDividendsQuery>,
) -> Response {
    let Ok(Path(portfolio_id)) = path else {
        return error_response(404, NOT_FOUND);
    };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };

    let portfolio = match portfolios::get_portfolio(&pool, ws, portfolio_id).await {
        Ok(Some(p)) => p,
        Ok(None) => return error_response(404, NOT_FOUND),
        Err(e) => return db_error(&e),
    };

    let symbols: Vec<String> = portfolio.holdings.iter().map(|h| h.symbol.clone()).collect();
    let from_dt = query.from.as_deref().and_then(|s| {
        DateTime::parse_from_rfc3339(s).ok().map(|dt| dt.with_timezone(&Utc)).or_else(|| {
            chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(0, 0, 0))
                .map(|dt| DateTime::<Utc>::from_naive_utc_and_offset(dt, Utc))
        })
    });
    let to_dt = query.to.as_deref().and_then(|s| {
        DateTime::parse_from_rfc3339(s).ok().map(|dt| dt.with_timezone(&Utc)).or_else(|| {
            chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(23, 59, 59))
                .map(|dt| DateTime::<Utc>::from_naive_utc_and_offset(dt, Utc))
        })
    });

    let actions = match corporate_actions::list_dividends_for_symbols(
        &pool,
        ws,
        &symbols,
        query.set_id,
        from_dt,
        to_dt,
    )
    .await
    {
        Ok(a) => a,
        Err(e) => return db_error(&e),
    };

    let capital = query.portfolio_capital.unwrap_or(DEFAULT_PORTFOLIO_CAPITAL);
    let tds = query.tds_rate.unwrap_or(DEFAULT_TDS_RATE);
    let now = Utc::now();

    let calendar = build_dividend_calendar(&portfolio, &actions, capital, tds, now);
    to_json(200, &calendar)
}

/// Handler for `POST /api/v1/portfolios/{id}/simulate-cashflows`.
#[utoipa::path(
    post,
    path = "/api/v1/portfolios/{id}/simulate-cashflows",
    tag = "portfolios",
    request_body = SimulateCashflowsBody,
    responses(
        (status = 200, description = "Multi-period cash-flow forward simulation result", body = CashflowSimulationView),
        (status = 403, description = "Viewers cannot simulate portfolios (code `viewer_read_only`)", body = crate::openapi::ErrorDoc),
        (status = 404, description = "Portfolio not found", body = crate::openapi::ErrorDoc)
    )
)]
pub(crate) async fn simulate_portfolio_cashflows(
    State(st): State<AppState>,
    Extension(id): Extension<Identity>,
    path: Result<Path<Uuid>, axum::extract::rejection::PathRejection>,
    body: Bytes,
) -> Response {
    let Ok(Path(portfolio_id)) = path else {
        return error_response(404, NOT_FOUND);
    };
    let (pool, ws) = match context(&st, &id) {
        Ok(c) => c,
        Err(r) => return r,
    };
    if let Err(r) = ensure_can_edit(&pool, ws, &id).await {
        return r;
    }

    let body: SimulateCashflowsBody = match serde_json::from_slice(&body) {
        Ok(b) => b,
        Err(e) => return error_response(400, format!("Invalid JSON request: {e}")),
    };

    let portfolio = match portfolios::get_portfolio(&pool, ws, portfolio_id).await {
        Ok(Some(p)) => p,
        Ok(None) => return error_response(404, NOT_FOUND),
        Err(e) => return db_error(&e),
    };

    let initial_cap = body.initial_capital.unwrap_or(DEFAULT_PORTFOLIO_CAPITAL);
    let months = body.simulation_months.unwrap_or(12).clamp(1, 120);
    let reinvest = body.reinvest_dividends.unwrap_or(true);
    let fee_bps = body.reinvest_fee_bps.unwrap_or(5.0);
    let growth = body.annual_dividend_growth_rate.unwrap_or(0.0);
    let tds = body.tds_rate.unwrap_or(DEFAULT_TDS_RATE);
    let bench_return = body.benchmark_annual_return.unwrap_or(DEFAULT_BENCHMARK_ANNUAL_RETURN);

    // If estimated annual yield is provided, use it; otherwise compute from corporate actions or default
    let annual_yield = if let Some(y) = body.estimated_annual_yield {
        y
    } else {
        let symbols: Vec<String> = portfolio.holdings.iter().map(|h| h.symbol.clone()).collect();
        let actions =
            corporate_actions::list_dividends_for_symbols(&pool, ws, &symbols, body.set_id, None, None)
                .await
                .unwrap_or_default();
        if actions.is_empty() {
            DEFAULT_ANNUAL_DIVIDEND_YIELD
        } else {
            let cal = build_dividend_calendar(&portfolio, &actions, initial_cap, tds, Utc::now());
            if cal.estimated_annual_yield_pct > 0.0 {
                cal.estimated_annual_yield_pct / 100.0
            } else {
                DEFAULT_ANNUAL_DIVIDEND_YIELD
            }
        }
    };

    let sim = run_cashflow_simulation(
        &portfolio,
        initial_cap,
        months,
        reinvest,
        fee_bps,
        growth,
        tds,
        bench_return,
        annual_yield,
        Utc::now(),
    );

    to_json(200, &sim)
}
