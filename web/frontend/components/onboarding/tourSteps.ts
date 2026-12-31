import type { StudioTab } from '@/components/studio/StudioShell';

/**
 * Guided-tour steps. Each step names one or more `data-tour` targets in priority order; the tour
 * highlights the first one that is rendered and visible (desktop sidebar items are hidden on
 * phones, so those steps fall back to a later target or to a centred card). Steps with `tab`
 * switch the Studio to that tab first and wait for the target to render.
 *
 * Steps only describe and highlight. None of them clicks, submits or changes anything.
 */
export interface TourStep {
  id: string;
  title: string;
  body: string;
  targets: string[];
  tab?: StudioTab;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /** Only include this step when the given Studio tab exists (features that may be absent). */
  requiresTab?: StudioTab;
  /** Only include this step for accounts with this role (the admin console). */
  role?: 'admin';
}

export const MAIN_TOUR: TourStep[] = [
  {
    id: 'dashboard',
    tab: 'overview',
    title: 'Your dashboard',
    body: 'The Workspace Overview gathers your recent backtests, risk posture, kill switches and pre-trade decisions in one place. The sidebar on the left takes you to every workspace.',
    targets: ['nav-overview', 'studio-main'],
    side: 'right',
  },
  {
    id: 'alpha',
    tab: 'alpha',
    requiresTab: 'alpha',
    title: 'Alpha Workbench',
    body: 'Evaluate raw predictive signals with Information Coefficients (IC), horizon decay curves, and quantile spreads before implementing full strategies.',
    targets: ['nav-alpha', 'studio-main'],
    side: 'right',
  },
  {
    id: 'simulations',
    tab: 'backtests',
    requiresTab: 'backtests',
    title: 'Run trading simulations',
    body: 'Backtests replay a strategy over historical bars with realistic costs. Choose a dataset version, a strategy and its parameters, adjust costs and risk settings, then queue the run. For Monte Carlo risk simulations, open the Risk & Stress Lab.',
    targets: ['backtest-form', 'nav-backtests', 'studio-main'],
    side: 'bottom',
  },
  {
    id: 'strategies',
    tab: 'backtests',
    requiresTab: 'strategies',
    title: 'Choose or configure a strategy',
    body: 'Pick a built-in strategy (SMA crossover, z-score mean reversion, buy and hold, equal weight) and set its parameters here, or write your own rules in the Strategy Studio and run a saved version.',
    targets: ['strategy-picker', 'nav-strategies', 'backtest-form'],
    side: 'bottom',
  },
  {
    id: 'results',
    tab: 'backtests',
    requiresTab: 'backtests',
    title: 'Read simulation results',
    body: 'A finished run shows its equity and drawdown charts, monthly returns, performance, risk and trade statistics, and a benchmark comparison. Every metric has an ⓘ icon: hover or tap it for a short explanation and a link to the full lesson.',
    targets: ['backtest-results-header', 'backtest-results', 'studio-main'],
    side: 'bottom',
  },
  {
    id: 'risk',
    tab: 'risk',
    requiresTab: 'risk',
    title: 'Risk & Stress Lab',
    body: 'Stress-test a strategy with Monte Carlo simulation, historical scenarios and regime and volatility models. Each workspace starts with a How to use panel that explains its steps and controls.',
    targets: ['nav-risk', 'studio-main'],
    side: 'right',
  },
  {
    id: 'risk-center',
    tab: 'risk-center',
    requiresTab: 'risk-center',
    title: 'Risk Center & controls',
    body: 'Set pre-trade limits for exposure, leverage, drawdown, daily loss and VaR, watch their utilization, and use the kill switch to block new orders.',
    targets: ['nav-risk-center', 'studio-main'],
    side: 'right',
  },
  {
    id: 'credit-risk',
    tab: 'credit-risk',
    requiresTab: 'credit-risk',
    title: 'Credit Risk Analytics',
    body: 'Analyze borrower PD, LGD, EAD, 12-month & lifetime ECL, Vasicek Unexpected Loss, concentration HHI, and Markov rating migration.',
    targets: ['nav-credit-risk', 'studio-main'],
    side: 'right',
  },
  {
    id: 'counterparty-risk',
    tab: 'counterparty-risk',
    requiresTab: 'counterparty-risk',
    title: 'Counterparty Credit Risk',
    body: 'Simulate Replacement Cost, EE(t), EPE, PFE, ENE, ISDA netting, CSA collateral, and Wrong-Way Risk across OTC netting sets.',
    targets: ['nav-counterparty-risk', 'studio-main'],
    side: 'right',
  },
  {
    id: 'credit-spread-risk',
    tab: 'credit-spread-risk',
    requiresTab: 'credit-spread-risk',
    title: 'Credit Spread Risk',
    body: 'Monitor OAS spreads, Spread Duration, CS01, historical Spread VaR/CVaR, convexity-adjusted shock ladders, and the unified portfolio risk view.',
    targets: ['nav-credit-spread-risk', 'studio-main'],
    side: 'right',
  },
  {
    id: 'portfolio',
    tab: 'portfolio',
    requiresTab: 'portfolio',
    title: 'Portfolio Studio',
    body: 'Combine positions or strategies into one portfolio and check how their risk and concentration add up.',
    targets: ['nav-portfolio', 'studio-main'],
    side: 'right',
  },
  {
    id: 'data',
    tab: 'data',
    requiresTab: 'data',
    title: 'Data',
    body: 'Upload price files or connect a provider, check the quality report, and save dataset versions so every run records exactly which data it used.',
    targets: ['nav-data', 'studio-main'],
    side: 'right',
  },
  {
    id: 'optimization',
    tab: 'optimization',
    requiresTab: 'optimization',
    title: 'Optimization Lab',
    body: 'Walk-forward analysis tests parameters on data they were not fitted to. Read the out-of-sample results and the overfitting statistics before trusting the best parameters.',
    targets: ['nav-optimization', 'studio-main'],
    side: 'right',
  },
  {
    id: 'benchmark',
    tab: 'benchmark',
    requiresTab: 'benchmark',
    title: 'Hardware benchmarks',
    body: 'Time the engine on this machine so you know which simulation sizes are practical.',
    targets: ['nav-benchmark', 'studio-main'],
    side: 'right',
  },
  {
    id: 'registry',
    tab: 'registry',
    requiresTab: 'registry',
    title: 'Experiment registry',
    body: 'Every run, its inputs and its results, kept as a record that cannot be edited after it is written. Use it to reproduce an earlier result.',
    targets: ['nav-registry', 'studio-main'],
    side: 'right',
  },
  {
    id: 'enterprise',
    tab: 'enterprise',
    requiresTab: 'enterprise',
    title: 'Enterprise Institutional Suite',
    body: 'Manage SSO (SAML/OIDC), granular RBAC, maker-checker governance approvals, FIX gateway routing, pre-trade compliance mandates, and Basel/FRTB regulatory packs.',
    targets: ['enterprise-tabs', 'enterprise-header', 'nav-enterprise', 'studio-main'],
    side: 'right',
  },
  {
    id: 'settings',
    tab: 'settings',
    requiresTab: 'settings',
    title: 'Market data & Alpaca settings',
    body: 'Connect your Alpaca paper account and choose the market data source. Keys are stored encrypted for this workspace.',
    targets: ['nav-settings', 'studio-main'],
    side: 'right',
  },
  {
    id: 'engine',
    title: 'The trading engine',
    body: 'Everything runs on the Spectra Rust engine: an event-driven backtester with no look-ahead, an exact accounting ledger, cost models and a Monte Carlo risk engine. Its status is shown here. Pre-trade risk limits and kill switches live in the Risk Center.',
    targets: ['engine-status', 'nav-risk-center'],
    side: 'right',
  },
  {
    id: 'paper',
    tab: 'paper',
    requiresTab: 'paper',
    title: 'Practise with paper trading',
    body: 'Connect an Alpaca paper account with its API keys, then search symbols, read candlestick charts and place simulated orders. You do not need to connect anything to finish this tour, and the tour never places orders.',
    targets: ['nav-paper'],
    side: 'right',
  },
  {
    id: 'screener',
    tab: 'screener',
    requiresTab: 'screener',
    title: 'Watchlists & Stock Screener',
    body: 'Filter and rank assets by price, volume, RSI, SMA breakouts, market cap, P/E, and net margins. Save immutable screen versions, export formula-safe CSVs, and sync candidates to your watchlist.',
    targets: ['nav-screener', 'studio-main'],
    side: 'right',
  },
  {
    id: 'research',
    tab: 'research',
    requiresTab: 'research',
    title: 'Company Research',
    body: "Open a company to see its statements as they were known on a date, whether they tie out, its ratios with the formula behind each, a peer table, where a valuation multiple sits in its 3-year history, and which health-scorecard rules pass. It states facts and checks, not buy or sell calls.",
    targets: ['nav-research', 'studio-main'],
    side: 'right',
  },
  {
    id: 'intelligence',
    tab: 'intelligence',
    requiresTab: 'intelligence',
    title: 'Market Intelligence & News',
    body: 'Track trending financial news, stocks in the news, entity-resolved company sentiment, and SEC/NSE/BSE corporate events from verified market feeds.',
    targets: ['nav-intelligence', 'studio-main'],
    side: 'right',
  },
  {
    id: 'learn',
    title: 'The Learning Center',
    body: 'Lessons on trading concepts and how simulations work, plus the Metric library: every metric in the Studio, with its formula, example and limitations. Open it from here or from the Help menu, where you can also take this tour again.',
    targets: ['nav-learn', 'help-menu'],
    side: 'right',
  },
  {
    id: 'account',
    title: 'Account settings',
    body: 'Your name and initials at the top of the sidebar open your account: profile, password, two-factor sign-in, signed-in devices and account deletion. It also explains the activity data Spectra keeps about your use of the platform.',
    targets: ['account-link', 'studio-main'],
    side: 'right',
  },
  {
    id: 'admin',
    role: 'admin',
    title: 'Admin console',
    body: 'Platform admins see the Admin console: overview figures, the user directory, analytics, engine workers and the audit log. Every view of the directory, analytics and an account is recorded.',
    targets: ['admin-link'],
    side: 'bottom',
  },
];

/** Per-tab interactive spotlight tours, offered from both the tab's guide bar ("Tour this tab") and the Help menu. */
export const PAGE_TOURS: Partial<Record<StudioTab, TourStep[]>> = {
  enterprise: [
    { id: 'ent-header', title: 'Enterprise Suite Overview', body: 'Monitor honest integration readiness (SSO, FIX gateway, custody) and switch across 6 institutional control areas.', targets: ['enterprise-header', 'studio-main'], side: 'bottom' },
    { id: 'ent-tabs', title: 'Operational Sub-Tabs', body: 'Navigate between Security & Access, Portfolio & Risk, Model Governance, Trading & Execution, Treasury & Reconciliation, and Regulatory Reporting.', targets: ['enterprise-tabs', 'studio-main'], side: 'bottom' },
  ],
  intelligence: [
    { id: 'intel-pulse', title: 'Live Market Pulse', body: 'Browse deduplicated US, Indian (NSE/BSE), and Global Macro headlines with sentiment filtering and live search.', targets: ['studio-main'], side: 'top' },
    { id: 'intel-deep', title: 'Company Deep-Dive & Filings', body: 'Search any company or ticker to inspect live snapshots, price/volume event windows, and on-demand US SEC EDGAR filings.', targets: ['studio-main'], side: 'top' },
  ],
  overview: [
    { id: 'ov-risk', title: 'Live Risk Limits & Breaches', body: 'Monitor gross & net exposure, gross leverage, max drawdown, and daily loss limits at a glance.', targets: ['overview-risk'], side: 'bottom' },
    { id: 'ov-kills', title: 'Kill Switches', body: 'Emergency trading halts for this workspace. Open Risk Center Controls to arm or reset switches before routing orders.', targets: ['overview-kills'], side: 'bottom' },
    { id: 'ov-runs', title: 'Recent Backtests', body: 'Your latest queued, running, and completed strategy runs. Click any row to open its full results.', targets: ['overview-runs'], side: 'top' },
    { id: 'ov-quick', title: 'Quick Actions & Launchpads', body: 'One-click shortcuts to jump into New Backtest, Risk Center, Experiment Registry, or Data Lab.', targets: ['overview-quick'], side: 'top' },
  ],
  alpha: [
    { id: 'al-form', title: 'Evaluate Signal', body: 'Pick a Signal Generator, set Universe Symbols and optional Dataset Version ID, and run rank IC & quantile decay tests.', targets: ['alpha-form'], side: 'right' },
    { id: 'al-results', title: 'IC, Decay & Quantile Breakdown', body: 'Inspect Mean IC, t-statistics, Q5–Q1 spread, and factor decay across holding horizons.', targets: ['alpha-results'], side: 'left' },
  ],
  risk: [
    { id: 'rk-controls', title: 'Monte Carlo Simulation Controls', body: 'Configure simulation horizon, confidence level, and path count for your portfolio.', targets: ['risk-controls'], side: 'right' },
    { id: 'rk-dist', title: 'Loss Distribution & Tail Risk', body: 'Inspect the Monte Carlo loss distribution histogram alongside VaR and Expected Shortfall (CVaR).', targets: ['risk-distribution'], side: 'left' },
  ],
  'risk-center': [
    { id: 'rc-eval', title: 'Pre-Trade Risk & Controls', body: 'Switch between Live Metrics & Gauges, Pre-Trade Simulator, Limit Configuration, and Audit Trail, or trigger the Emergency Halt kill switch.', targets: ['risk-center-eval', 'studio-main'], side: 'bottom' },
  ],
  portfolio: [
    { id: 'pf-tabs', title: 'Positions, Risk & Saved Portfolios', body: 'Manage live holdings, inspect HHI concentration & volatility, or switch to Saved Portfolios & Rebalance Backtests.', targets: ['portfolio-tabs'], side: 'bottom' },
  ],
  data: [
    { id: 'dt-tabs', title: 'Datasets, Instruments & Market Feeds', body: 'Switch between versioned Datasets & Market Files, Multi-Asset Instruments & Contracts, and Market Feeds & Connectors.', targets: ['data-tabs'], side: 'bottom' },
    { id: 'dt-datasets', title: 'Datasets & Quality Reports', body: 'Upload CSV bar files, filter by name or symbol, inspect quality reports, and derive split/dividend-adjusted versions.', targets: ['data-tabs'], side: 'bottom' },
    { id: 'dt-feeds', title: 'Market Feeds & Connectors', body: 'Connect and monitor live equity, crypto, FX, and commodity feeds or sync the Indian Data Lake.', targets: ['data-tabs'], side: 'bottom' },
  ],
  strategies: [
    { id: 'st-editor', title: 'Strategy Studio (Python & DSL)', body: 'Author strategies in Python Safe AST or DSL, browse 18 curated Common Strategies, save versions, and queue backtests.', targets: ['strategies-editor'], side: 'bottom' },
  ],
  backtests: [
    { id: 'bt-form', title: 'New backtest', body: 'Pick a dataset version and a strategy, set its parameters, then costs and risk settings under Settings.', targets: ['backtest-form'], side: 'bottom' },
    { id: 'bt-strategy', title: 'Strategy and parameters', body: 'Built-in strategies or a saved Strategy Studio version. Several strategies can share one account in a multi-strategy run.', targets: ['strategy-picker'], side: 'bottom' },
    { id: 'bt-runs', title: 'Your runs', body: 'Queued, running and finished backtests. Select one to see its results; finished runs can be re-run or downloaded.', targets: ['backtest-runs'], side: 'left' },
    { id: 'bt-results', title: 'Results', body: 'Headline numbers, charts and statistics. Use the ⓘ icons to learn what each metric means and how it is calculated.', targets: ['backtest-results'], side: 'top' },
  ],
  optimization: [
    { id: 'op-sweeps', title: '1. Configure Parameter Sweeps', body: 'Pick a dataset, strategy, objective metric, and JSON parameter grid, then run a Grid Search or Random Sampling sweep.', targets: ['optimization-sweeps', 'studio-main'], side: 'right' },
    { id: 'op-heatmap', title: '2. Sensitivity Heatmap & Trials Ledger', body: 'Inspect parameter stability across the 2D heatmap. Click any cell to drill down into its child trials and compare Sharpe, Return, and Max DD.', targets: ['optimization-sweeps', 'studio-main'], side: 'bottom' },
    { id: 'op-walkforward', title: '3. Walk-Forward Validation', body: 'Switch to Walk-Forward to test rolling or anchored train/test splits and verify whether parameters generalize out-of-sample (WFE).', targets: ['optimization-sweeps', 'studio-main'], side: 'bottom' },
    { id: 'op-overfitting', title: '4. Overfitting Diagnostics (PSR / DSR / PBO)', body: 'Use Bailey & López de Prado statistics to penalize multiple testing and estimate the probability that an in-sample winner is overfit.', targets: ['optimization-sweeps', 'studio-main'], side: 'bottom' },
    { id: 'op-holdout', title: '5. Seal a Blind Holdout Vault', body: 'Lock away an untouched dataset with a strict evaluation budget for final audited out-of-sample validation before deployment.', targets: ['optimization-sweeps', 'studio-main'], side: 'top' },
  ],
  benchmark: [
    { id: 'bm-chart', title: 'Latency vs Path Count', body: 'Compare Monte Carlo execution speed across Single-thread, Parallel CPU, and Paid-Tier CUDA GPU. Use Cancel to stop a sweep at any time.', targets: ['benchmark-chart'], side: 'bottom' },
    { id: 'bm-host', title: 'Host Telemetry', body: 'Inspect real logical threads, physical cores, and host availability reported by the running engine.', targets: ['benchmark-chart'], side: 'right' },
    { id: 'bm-throughput', title: 'Throughput Gauges', body: 'View peak paths per second across single-thread CPU and all-core parallel runs.', targets: ['studio-main'], side: 'top' },
    { id: 'bm-memory', title: 'Memory Footprint', body: 'Track estimated peak loss-buffer memory per path count (24 bytes/path across kernel, collected, and sorted buffers).', targets: ['studio-main'], side: 'top' },
    { id: 'bm-detail', title: 'Backend Detail & Exports', body: 'Inspect median wall-clock time per backend and export results as JSON or CSV.', targets: ['benchmark-detail'], side: 'top' },
  ],
  registry: [
    { id: 'rg-create', title: 'Create Experiment', body: 'Group related backtest trials under a named hypothesis for reproducible comparison.', targets: ['registry-create'], side: 'right' },
    { id: 'rg-runs', title: 'Run & Compare Trials', body: 'Launch SMA crossover runs, log notes, and compare trials side-by-side.', targets: ['registry-runs'], side: 'left' },
  ],
  screener: [
    { id: 'sc-filters', title: 'Screener Filters & Watchlists', body: 'Filter equities by fundamentals & technicals, save custom screens, or manage multi-asset watchlists.', targets: ['screener-filters', 'studio-main'], side: 'right' },
  ],
  research: [
    { id: 'rs-search', title: 'Company Research & Fundamentals', body: 'Search any ticker or filter by Stocks and Indices & ETFs to inspect statements, Financial Snapshot charts, ratios, 3Y valuation history, and peers.', targets: ['research-search'], side: 'bottom' },
  ],
  settings: [
    { id: 'sg-ledger', title: 'Paper Trading Ledger', body: 'Configure starting capital and gross leverage limits for your simulated account.', targets: ['settings-ledger'], side: 'bottom' },
    { id: 'sg-broker', title: 'Brokerage, Market Data & Team Permissions', body: 'Check Alpaca paper connectivity, why market data is connected/disconnected, and workspace role permissions.', targets: ['settings-broker'], side: 'top' },
  ],
  paper: [
    { id: 'pp-connect', title: 'Connect Alpaca', body: 'Paste the Key ID and Secret Key of an Alpaca paper account. Spectra checks them with Alpaca and stores them encrypted for this workspace.', targets: ['paper-connect'], side: 'right' },
    { id: 'pp-account', title: 'Account summary', body: 'Equity, cash, buying power and unrealized P&L of your paper account. The ⓘ icons explain each figure.', targets: ['paper-account'], side: 'bottom' },
    { id: 'pp-search', title: 'Search and watchlist', body: 'Find a tradable symbol and add it to your watchlist.', targets: ['paper-search'], side: 'right' },
    { id: 'pp-chart', title: 'Candlestick chart', body: 'Each candle is one bar: open, high, low and close. Switch the timeframe above the chart.', targets: ['paper-chart'], side: 'bottom' },
    { id: 'pp-ticket', title: 'Order ticket', body: 'Choose buy or sell, market or limit, and a quantity. Every order is reviewed in a confirmation dialog before anything is sent.', targets: ['paper-ticket'], side: 'left' },
    { id: 'pp-positions', title: 'Positions and orders', body: 'Open positions with their unrealized P&L, and your orders with their status. Working orders can be cancelled.', targets: ['paper-positions'], side: 'top' },
  ],
  'credit-risk': [
    { id: 'cr-kpis', title: 'Credit Portfolio KPIs & Breach Flags', body: 'Track Total EAD, 12-Month ECL, Vasicek Unexpected Loss (99.9% IRB), and Borrower HHI—plus automatic flags if a single borrower exceeds 15% or sub-IG exceeds 20%.', targets: ['studio-main'], side: 'bottom' },
    { id: 'cr-presets', title: '1-Click Presets & CSV Import', body: 'Load Investment-Grade, High-Yield, or Concentrated Tech presets, or import/export your own facility book via CSV.', targets: ['studio-main'], side: 'bottom' },
    { id: 'cr-tabs', title: '3 Consolidated Views', body: 'Switch between Portfolio Overview (ratings & sector/geo concentration), Stress & Migration (Markov transition & macro shocks), and Facilities & Methodology.', targets: ['studio-main'], side: 'top' },
  ],
  'counterparty-risk': [
    { id: 'ccr-kpis', title: 'CCR KPIs & Breach Flags', body: 'Track Net Replacement Cost, Peak PFE, Aggregate EPE (with Wrong-Way Risk uplift), and Counterparty HHI.', targets: ['studio-main'], side: 'bottom' },
    { id: 'ccr-tabs', title: '3 Consolidated Views', body: 'Switch between Exposure & Collateral, CCR Stress Testing, and Counterparties & Methodology.', targets: ['studio-main'], side: 'top' },
  ],
  'credit-spread-risk': [
    { id: 'csr-kpis', title: 'Spread Risk KPIs', body: 'Track Fixed Income Market Value, Aggregate CS01 ($/bp), Spread VaR/CVaR, and +100 bps MtM Impact.', targets: ['studio-main'], side: 'bottom' },
    { id: 'csr-tabs', title: '3 Consolidated Views', body: 'Switch between Spreads & Dynamics, Shock Ladder & Stress, and Instruments & Methodology.', targets: ['studio-main'], side: 'top' },
  ],
};
