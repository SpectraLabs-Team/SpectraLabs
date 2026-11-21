//! M42: Portfolio dividend calendar and automated cash-flow projections test suite.

use chrono::{Duration, TimeZone, Utc};
use spectra_api::dividend_cashflows::{build_dividend_calendar, run_cashflow_simulation, DEFAULT_TDS_RATE};
use spectra_db::corporate_actions::CorporateActionRow;
use spectra_db::portfolios::{HoldingRow, PortfolioRow, PortfolioWithHoldings};

fn make_test_portfolio() -> PortfolioWithHoldings {
    let portfolio_id = spectra_db::new_id();
    let ws_id = spectra_db::new_id();
    PortfolioWithHoldings {
        portfolio: PortfolioRow {
            id: portfolio_id,
            workspace_id: ws_id,
            name: "Nifty Dividend Quality Basket".into(),
            method: "fixed".into(),
            created_by: None,
            created_at: Utc::now(),
        },
        holdings: vec![
            HoldingRow { symbol: "RELIANCE".into(), weight: 0.50 },
            HoldingRow { symbol: "INFY".into(), weight: 0.30 },
            HoldingRow { symbol: "TCS".into(), weight: 0.20 },
        ],
    }
}

#[test]
fn test_dividend_calendar_and_tds_withholding() {
    let portfolio = make_test_portfolio();
    let now = Utc.with_ymd_and_hms(2026, 11, 20, 0, 0, 0).unwrap();

    let actions = vec![
        CorporateActionRow {
            id: spectra_db::new_id(),
            symbol: "RELIANCE".into(),
            ex_date: now + Duration::days(10), // within 30 days
            action_kind: "dividend".into(),
            split_from: 1,
            split_to: 1,
            dividend_amount: "10.0".into(),
            created_at: now,
        },
        CorporateActionRow {
            id: spectra_db::new_id(),
            symbol: "INFY".into(),
            ex_date: now + Duration::days(45), // within 90 days
            action_kind: "dividend".into(),
            split_from: 1,
            split_to: 1,
            dividend_amount: "15.0".into(),
            created_at: now,
        },
        CorporateActionRow {
            id: spectra_db::new_id(),
            symbol: "TCS".into(),
            ex_date: now + Duration::days(120), // beyond 90 days
            action_kind: "dividend".into(),
            split_from: 1,
            split_to: 1,
            dividend_amount: "20.0".into(),
            created_at: now,
        },
    ];

    let capital = 1_000_000.0; // ₹10,00,000
    let tds_rate = 0.10; // 10% Indian TDS under Sec 194

    let cal = build_dividend_calendar(&portfolio, &actions, capital, tds_rate, now);

    assert_eq!(cal.portfolio_id, portfolio.portfolio.id);
    assert_eq!(cal.events.len(), 3);
    assert_eq!(cal.tds_rate, 0.10);

    // RELIANCE: 50% of 10L = 5,00,000. Ref price = 100 -> 5000 shares.
    // Gross = 5000 * 10 = ₹50,000.
    // TDS (10%) = ₹5,000. Net = ₹45,000.
    let rel_ev = cal.events.iter().find(|e| e.symbol == "RELIANCE").unwrap();
    assert_eq!(rel_ev.allocated_capital, 500_000.0);
    assert_eq!(rel_ev.estimated_shares, 5000.0);
    assert_eq!(rel_ev.gross_payout, 50_000.0);
    assert_eq!(rel_ev.tds_withheld, 5_000.0);
    assert_eq!(rel_ev.net_payout, 45_000.0);

    // INFY: 30% of 10L = 3,00,000. Ref price = 100 -> 3000 shares.
    // Gross = 3000 * 15 = ₹45,000.
    // TDS = ₹4,500. Net = ₹40,500.
    let infy_ev = cal.events.iter().find(|e| e.symbol == "INFY").unwrap();
    assert_eq!(infy_ev.gross_payout, 45_000.0);
    assert_eq!(infy_ev.tds_withheld, 4_500.0);
    assert_eq!(infy_ev.net_payout, 40_500.0);

    // TCS: 20% of 10L = 2,00,000. Ref price = 100 -> 2000 shares.
    // Gross = 2000 * 20 = ₹40,000.
    // TDS = ₹4,000. Net = ₹36,000.
    let tcs_ev = cal.events.iter().find(|e| e.symbol == "TCS").unwrap();
    assert_eq!(tcs_ev.gross_payout, 40_000.0);
    assert_eq!(tcs_ev.tds_withheld, 4_000.0);
    assert_eq!(tcs_ev.net_payout, 36_000.0);

    // Totals
    assert_eq!(cal.total_gross_dividends, 135_000.0);
    assert_eq!(cal.total_tds_withheld, 13_500.0);
    assert_eq!(cal.total_net_dividends, 121_500.0);

    // Inflows: 30 days includes RELIANCE (45,000)
    assert_eq!(cal.next_30_days_inflow, 45_000.0);
    // 90 days includes RELIANCE (45,000) + INFY (40,500) = 85,500
    assert_eq!(cal.next_90_days_inflow, 85_500.0);

    // Annualized yield = 1,35,000 / 10,00,000 = 13.5%
    assert_eq!(cal.estimated_annual_yield_pct, 13.5);
}

#[test]
fn test_cashflow_simulation_drip_reinvestment() {
    let portfolio = make_test_portfolio();
    let now = Utc.with_ymd_and_hms(2026, 11, 20, 0, 0, 0).unwrap();

    let initial_cap = 1_000_000.0;
    let months = 12;
    let reinvest = true;
    let fee_bps = 5.0; // 5 bps reinvest fee
    let growth = 0.05; // 5% p.a. dividend growth
    let tds = DEFAULT_TDS_RATE; // 10%
    let bench_return = 0.10; // 10% market return
    let annual_yield = 0.03; // 3% dividend yield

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
        now,
    );

    assert_eq!(sim.simulation_months, 12);
    assert_eq!(sim.periods.len(), 12);
    assert!(sim.reinvest_dividends);
    // Reinvestment means idle cash balance remains 0.0
    assert_eq!(sim.final_cash_balance, 0.0);
    // Equity grows above initial capital
    assert!(sim.final_portfolio_equity > initial_cap);
    assert!(sim.total_gross_dividends > 0.0);
    assert!(sim.total_tds_withheld > 0.0);
    assert!(sim.total_net_dividends > 0.0);

    // DRIP wealth delta must be positive: reinvesting compounding beats idle cash
    assert!(sim.drip_wealth_delta > 0.0);
}

#[test]
fn test_cashflow_simulation_cash_holding_and_cash_drag() {
    let portfolio = make_test_portfolio();
    let now = Utc.with_ymd_and_hms(2026, 11, 20, 0, 0, 0).unwrap();

    let initial_cap = 1_000_000.0;
    let months = 24;
    let reinvest = false; // Hold cash
    let fee_bps = 0.0;
    let growth = 0.0;
    let tds = 0.10;
    let bench_return = 0.12; // 12% benchmark
    let annual_yield = 0.04; // 4% dividend yield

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
        now,
    );

    assert_eq!(sim.simulation_months, 24);
    assert_eq!(sim.periods.len(), 24);
    assert!(!sim.reinvest_dividends);

    // Cash balance accumulates all net dividends
    assert!(sim.final_cash_balance > 0.0);
    assert_eq!(sim.final_cash_balance, sim.total_net_dividends);

    // Cash drag: idle cash uninvested in a rising market causes cash drag bps > 0
    assert!(sim.final_cash_drag_bps > 0.0);
    assert!(sim.final_benchmark_equity > sim.final_portfolio_equity);

    // Check month-by-month monotonicity of cumulative dividends
    let mut prev_cum = 0.0;
    for p in &sim.periods {
        assert!(p.cumulative_gross_dividends >= prev_cum);
        prev_cum = p.cumulative_gross_dividends;
    }
}
