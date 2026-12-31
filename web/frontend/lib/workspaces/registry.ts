import type { StudioTab } from '@/components/studio/StudioShell';

/**
 * Workspace guide registry: one entry per Studio workspace, shown as the "How to use" panel at the
 * top of that workspace and used by the guided tour and tests. Typed as Record<StudioTab, …>, so a
 * new workspace cannot be added without a guide.
 *
 * `lessons` links only to real Learning Center lessons (test-workspaces.mjs checks every link).
 */
export interface LessonLink {
  title: string;
  href: string;
}

export interface WorkspaceGuide {
  /** Plain-language purpose: what the workspace is for. */
  purpose: string;
  /** Steps in the order a person normally does them. */
  steps: string[];
  /** What the person provides. */
  inputs: string[];
  /** Buttons and options, and what each one does. */
  controls: string[];
  /** What the workspace shows or produces. */
  outputs: string[];
  /** Common mistakes and what to check. */
  pitfalls: string[];
  /** Lessons that explain the concepts used here. */
  lessons: LessonLink[];
  /** Admin-only workspaces are hidden for other users. */
  adminOnly?: boolean;
}

export const WORKSPACES: Record<StudioTab, WorkspaceGuide> = {
  overview: {
    purpose: 'Your daily command center: 9:00 AM Pre-Market Readiness Checklist, Global Macro Cues, live risk limits, kill switches, and recent backtests.',
    steps: [
      'Complete the 5-step 9:00 AM Open Checklist (Corporate Actions, Risk Limits, RBI/FED Calendar, GIFT Nifty Cues, Gateway Health) before trading.',
      'Inspect Global Macro cues or open the Interactive Macro Shock Simulator to stress-test portfolio sensitivity.',
      'Check Live Risk Limits and Active Kill Switches before reviewing recent backtest runs and pre-trade verdicts.',
      'Customize or reset the dashboard widget layout at any time using the layout controls.',
    ],
    inputs: ['Checklist completion ticks and optional macro shock scenario selections.'],
    controls: ['9:00 AM Checklist (All Done / Reset), Macro Sensitivity Matrix launcher, and Customize / Share Layout controls.'],
    outputs: ['Pre-market gap cues, portfolio beta exposure, exposure/leverage/drawdown gauges, kill switch state, and recent runs.'],
    pitfalls: ['Figures come from the last saved state. Refresh after a backtest or paper trade completes if a number looks stale.'],
    lessons: [{ title: 'Interpreting simulation output', href: '/learn/simulations/interpreting-simulation-output' }],
  },
  alpha: {
    purpose: 'Evaluate alpha signals using Information Coefficients, multi-horizon decay curves, and quantile spreads before strategy implementation.',
    steps: [
      'Select a built-in signal generator (momentum, mean reversion, SMA crossover, sentiment) or load a saved signal from your Signal Library.',
      'Configure holding horizons, quantile buckets, and gate thresholds (minimum mean IC, t-statistic, and max half-life).',
      'Run the signal evaluation and review the Spearman rank correlation, half-life decay curve, and quantile returns.',
      'Save signals to the Signal Library or export versioned PDF, JSON, and CSV reports.',
    ],
    inputs: ['Universe tickers, optional dataset version ID, horizon/quantile settings, and gate thresholds.'],
    controls: ['Signal selector, Signal Library loader/saver, Run Signal Test, and PDF/JSON/CSV report export buttons.'],
    outputs: ['Spearman rank IC summary (mean, stdev, t-stat), decay half-life curve, quantile spread returns, gate decision, and versioned reports.'],
    pitfalls: [
      'Testing many signals against the same dataset inflates false discovery rates (p-hacking). Check the tests run counter.',
      'Signals with high IC but rapid decay (short half-life) incur high turnover and execution costs that eat alpha.',
    ],
    lessons: [
      { title: 'Overfitting and validation', href: '/learn/simulations/overfitting-and-validation' },
      { title: 'Why simulations are useful', href: '/learn/simulations/why-simulations-are-useful' },
    ],
  },
  risk: {
    purpose: 'Stress-test a strategy with Monte Carlo simulation and historical scenarios, and fit volatility and regime models to its returns.',
    steps: [
      'Choose the return series to test, or a saved backtest run.',
      'Set the number of simulated paths and the confidence level.',
      'Run the Monte Carlo simulation, then the stress scenarios.',
      'Compare the tail measures (VaR and expected shortfall) with your loss limits.',
    ],
    inputs: ['A return series from a finished backtest or an uploaded dataset.', 'Number of paths, horizon, confidence level and random seed.'],
    controls: ['Simulation settings: start the simulation as a background job.', 'Seed: fixes the random numbers so a result can be reproduced.', 'Regime and GARCH panels: fit the models on the same series.'],
    outputs: ['Value at Risk and expected shortfall, the distribution of outcomes, scenario losses and model parameters.'],
    pitfalls: ['A fixed seed reproduces the same result; change it to see how much the answer depends on luck.', 'Tail estimates from short histories are unreliable. Check the number of observations first.'],
    lessons: [
      { title: 'Monte Carlo risk simulation', href: '/learn/simulations/monte-carlo-risk-simulation' },
      { title: 'Value at risk', href: '/learn/metrics/value-at-risk' },
      { title: 'Market regimes', href: '/learn/metrics/market-regimes' },
    ],
  },
  'risk-center': {
    purpose: 'Set pre-trade risk limits and kill switches, and watch current exposure against them.',
    steps: [
      'Set a limit for each measure: gross and net exposure, leverage, drawdown, daily loss and VaR.',
      'Check the utilization gauges. Amber means at least 80% of a limit is used; red means it is breached.',
      'Turn on a kill switch if you want new orders blocked for the workspace.',
    ],
    inputs: ['Limit values for each measure.', 'Kill switch on or off.'],
    controls: ['Limit fields: set the value each measure must stay within.', 'Kill switch: blocks new orders for the workspace until it is turned off.'],
    outputs: ['Current value, limit and utilization for each measure, and the pre-trade decision for each order.'],
    pitfalls: ['A limit only applies to orders placed after it is saved.', 'A kill switch stops new orders, not open positions. Close positions separately if needed.'],
    lessons: [
      { title: 'Risk management', href: '/learn/engine/risk-management' },
      { title: 'Leverage', href: '/learn/metrics/leverage' },
    ],
  },
  'credit-risk': {
    purpose: 'Quantify borrower default risk (PD), LGD, EAD, 12-month & lifetime ECL, Vasicek Unexpected Loss, concentration HHI, and rating migration.',
    steps: [
      'Load the illustrative institutional credit book or add custom facilities with PD, LGD, and EAD.',
      'Inspect rating distribution, borrower/sector/geography concentration HHI, and multi-year Markov rating migration.',
      'Run built-in or custom stress shocks to measure ECL and Credit VaR sensitivity.',
    ],
    inputs: ['Facility EAD (or drawn + CCF × undrawn), 12-month PD, LGD, maturity, rating, and IFRS 9 stage.'],
    controls: ['Credit VaR confidence selector (99% / 99.9% / 99.95%), migration horizon (1Y / 3Y / 5Y), and custom stress shock sliders.'],
    outputs: ['12M & Lifetime ECL, Vasicek Unexpected Loss, Credit VaR, HHI concentration, and facility-level drill-down.'],
    pitfalls: ['Facilities missing required PD, LGD, or EAD inputs are excluded from totals rather than populated with arbitrary defaults.'],
    lessons: [
      { title: 'Risk management', href: '/learn/engine/risk-management' },
    ],
  },
  'counterparty-risk': {
    purpose: 'Simulate Counterparty Credit Risk (CCR): Replacement Cost, EE(t), EPE, PFE, ENE, ISDA netting, CSA collateral, and Wrong-Way Risk.',
    steps: [
      'Load the illustrative OTC derivatives book or inspect netting sets and CSA parameters.',
      'Analyze the 5Y Exposure Profile (PFE 95%/99%, EE, Effective EE, ENE) and netting/collateral waterfall.',
      'Stress test volatility surges, collateral haircuts, MPOR delays, and Wrong-Way correlation shocks.',
    ],
    inputs: ['OTC trades with notional, current MtM, diffusion volatility, maturity, netting set ID, and CSA terms.'],
    controls: ['PFE confidence (95% / 99% / 99.5%), profile horizon (2Y / 5Y / 10Y), gross EE overlay, and custom CCR shock parameters.'],
    outputs: ['Net Replacement Cost, Peak PFE, Aggregate EPE/ENE, Netting Benefit %, WWR-adjusted EPE, and counterparty HHI.'],
    pitfalls: ['Trades missing notional, MtM, volatility, or maturity are excluded rather than fabricated.'],
    lessons: [
      { title: 'Risk management', href: '/learn/engine/risk-management' },
    ],
  },
  'credit-spread-risk': {
    purpose: 'Measure Credit Spread Risk: OAS monitoring, Spread Duration, CS01, historical spread VaR/CVaR, rating/sector spread comparisons, and MtM stress tests.',
    steps: [
      'Load the illustrative corporate bond book or supply fixed-income OAS and Spread Duration inputs.',
      'Inspect rating and sector CS01 contributions, historical OAS dynamics, and 10D Spread VaR/CVaR.',
      'Test parallel and rating-tiered widening/tightening scenarios and review the unified non-double-counting risk overview.',
    ],
    inputs: ['Instrument market value, current OAS (bps), spread duration (or maturity proxy), convexity, and historical OAS series.'],
    controls: ['Spread VaR confidence (95% / 99%), holding horizon (1D / 10D / 21D), and custom IG/HY spread shock controls.'],
    outputs: ['Aggregate CS01, weighted OAS, Spread VaR/CVaR, convexity-adjusted shock ladder, and unified portfolio reconciliation.'],
    pitfalls: ['Instruments missing market value, OAS, or duration are excluded rather than filled with arbitrary defaults.'],
    lessons: [
      { title: 'Risk management', href: '/learn/engine/risk-management' },
    ],
  },
  paper: {
    purpose: 'Execute paper trades via Spectra Paper Trading or an Alpaca paper account with interactive charting, 25 technical indicators, and backtest-to-paper drift analysis.',
    steps: [
      'Trade immediately in the Spectra Paper Trading book, or link your Alpaca Paper API keys for broker-synced execution.',
      'Pick a symbol from your watchlist or search bar, switch between Spectra Engine and TradingView Pro charts, and add technical indicators or symbol comparisons.',
      'Place market, limit, or stop orders using the shrinkable Order Ticket and confirm before submission.',
      'Track open positions, P&L attribution, and Backtest-to-Paper Gap reports (or deliver daily gap digests via email).',
    ],
    inputs: ['Symbol, side, order type, quantity, and optional Alpaca paper API keys (stored encrypted).'],
    controls: ['Chart engine toggle (Spectra Engine / TradingView Pro), 25-indicator picker, Order Ticket, Close Position, and Gap Comparison / Digest controls.'],
    outputs: ['Account equity, cash, buying power, real-time crypto/equity quotes, P&L attribution, and backtest-to-paper gap drift reports.'],
    pitfalls: ['Only paper accounts are supported here. Keys from a live account are rejected.', 'Market orders fill at the next available price, which can differ from the last displayed quote.'],
    lessons: [
      { title: 'Connecting Alpaca', href: '/learn/paper-trading/connecting-alpaca' },
      { title: 'Placing orders', href: '/learn/paper-trading/placing-orders' },
      { title: 'Account balances', href: '/learn/paper-trading/account-balances' },
    ],
  },
  portfolio: {
    purpose: 'Combine strategies or assets into a portfolio, auto-analyze annualized volatility, project dividends & cash flows, and run rebalancing backtests.',
    steps: [
      'Add assets or strategies to your portfolio and set target weights (or equal-weight them).',
      'Review auto-analyzed annualized volatility, combined drawdown, concentration (HHI), dividend calendar, and cash-flow projections.',
      'Under Saved Portfolios & Backtests, save target weights, run a rebalancing backtest on a dataset version, and export its report.',
    ],
    inputs: ['Assets or strategies, target weights, dataset version, rebalance schedule, and cost parameters.'],
    controls: [
      'Weights & Auto-Analyze Volatility: computes portfolio risk metrics from active holdings.',
      'Rebalance rule: monthly, quarterly, or drift-threshold rebalancing.',
      'Report PDF & Cash-Flow Simulator: stores versioned run reports and projects future cash flows.',
    ],
    outputs: [
      'Combined performance, annualized volatility, concentration (HHI), dividend calendar, and cash-flow projections.',
      'For backtests: rebalance weights, equity curve, turnover, costs, and versioned reports.',
    ],
    pitfalls: [
      'Weights that look balanced can still be concentrated in one position. Check the HHI figure.',
      'A holding with no bars in the dataset version stops the run. Days without bars are skipped, not filled.',
    ],
    lessons: [
      { title: 'Portfolio management', href: '/learn/engine/portfolio-management' },
      { title: 'Concentration (HHI)', href: '/learn/metrics/concentration-hhi' },
    ],
  },
  data: {
    purpose: 'Ingest market data via CSV or live providers, preview ingested price charts and Parquet/CAS storage paths, and inspect commodities term structure & SEC fundamentals.',
    steps: [
      'Upload a CSV file or configure a data provider in Market Feeds & Connectors.',
      'Inspect the ingested data preview chart, quality report, and institutional Parquet/CAS storage location.',
      'Explore Commodities dropdowns & term-structure curves or load SEC EDGAR company statements.',
    ],
    inputs: ['A CSV file of OHLCV bars, or provider API credentials and ticker symbols.'],
    controls: ['Upload wizard, Data Provider sync, Ingested Chart Preview, Quality Report, and Commodities Term-Structure selector.'],
    outputs: ['Audited dataset versions with chart previews, quality diagnostics, and deterministic storage references.'],
    pitfalls: ['Check the time zone and bar interval. A daily file loaded as hourly bars gives wrong results.', 'Fix data gaps flagged in the quality report before running simulations.'],
    lessons: [{ title: 'Market data processing', href: '/learn/engine/market-data-processing' }],
  },
  strategies: {
    purpose: 'Author strategies in native Python or the Spectra DSL, start from curated quant templates, and manage immutable strategy versions.',
    steps: [
      'Write rules directly in Python or DSL, or load a curated template from Common Strategies.',
      'Configure strategy parameters and validate syntax in the editor.',
      'Save a version (identical code and parameters reuse the existing version) and run it in Backtests.',
    ],
    inputs: ['Python or DSL strategy code and tunable parameters.'],
    controls: ['Language toggle (Python / DSL), Common Strategies modal, Save Version, Version Diff, and Parameter Sets.'],
    outputs: ['Numbered immutable strategy versions, line-by-line diffs, and reusable parameter sets.'],
    pitfalls: ['Presets are stored against a saved version. Save a version first, then add a preset.', 'Changing a parameter creates a new version; historical backtest results stay tied to their exact version.'],
    lessons: [
      { title: 'Moving average crossover', href: '/learn/strategies/moving-average-crossover' },
      { title: 'Momentum', href: '/learn/strategies/momentum' },
    ],
  },
  backtests: {
    purpose: 'Replay strategies over audited historical data with realistic transaction costs, compare runs side-by-side, and export full output CSVs & Executive Tear Sheets.',
    steps: [
      'Pick an audited dataset version and a built-in or saved Python/DSL strategy.',
      'Configure transaction costs, risk limits, and periods per year, then queue the run.',
      'Inspect the equity curve, drawdown, P&L attribution, and monthly returns matrix.',
      'Download complete_results.csv (full performance outputs + config) or export the Executive Tear Sheet PDF.',
    ],
    inputs: ['An audited dataset version, a strategy version with parameters, and cost/risk settings.'],
    controls: ['Queue Run, Compare Runs, Export Output CSV (complete_results.csv), Executive Tear Sheet PDF, and ⓘ metric tooltips.'],
    outputs: ['Total/annualized return, Sharpe, Sortino, Calmar, drawdown, tail risk (VaR/CVaR), monthly matrix, P&L attribution, and full CSV/PDF exports.'],
    pitfalls: ['Set periods per year to match your bar frequency; annualized metrics depend on it.', 'Validate strong backtests out-of-sample in the Optimization Lab before deploying.'],
    lessons: [
      { title: 'Interpreting simulation output', href: '/learn/simulations/interpreting-simulation-output' },
      { title: 'Transaction costs', href: '/learn/metrics/transaction-costs' },
      { title: 'Simulation assumptions', href: '/learn/simulations/simulation-assumptions' },
    ],
  },
  optimization: {
    purpose: 'Validate strategies across Parameter Sweeps, Walk-Forward windows, Overfitting (PSR/DSR), and the sealed Holdout Vault.',
    steps: [
      'Parameter Sweeps: define parameter ranges and run multi-dimensional grid sweeps.',
      'Walk-Forward: fit on rolling/anchored in-sample windows and test on unseen out-of-sample windows.',
      'Overfitting (PSR/DSR): compute Probabilistic & Deflated Sharpe Ratios across trial counts.',
      'Holdout Vault: seal an untouched out-of-sample dataset with a strict evaluation budget.',
    ],
    inputs: ['A strategy, parameter ranges, train/test window lengths, and a sealed or versioned dataset.'],
    controls: ['Sub-tabs (Parameter Sweeps, Walk-Forward, Overfitting, Holdout Vault), Run buttons, and Holdout Vault Seal form.'],
    outputs: ['Walk-forward efficiency (WFE), in-sample vs out-of-sample Sharpe timelines, PSR/DSR/PBO stats, and Holdout audit logs.'],
    pitfalls: ['The best in-sample parameters are usually the most overfitted. Judge them on out-of-sample results.', 'Each Holdout Vault unlock permanently consumes one evaluation from your budget.'],
    lessons: [
      { title: 'Walk-forward analysis', href: '/learn/simulations/walk-forward-analysis' },
      { title: 'Overfitting and validation', href: '/learn/simulations/overfitting-and-validation' },
      { title: 'Deflated Sharpe ratio', href: '/learn/metrics/deflated-sharpe-ratio' },
    ],
  },
  benchmark: {
    purpose: 'Measure engine throughput across CPU, multi-core Parallel, and CUDA GPU (Paid / Institutional Tier).',
    steps: ['Choose the benchmark workload.', 'Run the sweep across 10k to 1M paths.', 'Compare CPU vs Parallel throughput; upgrade to Paid Tier for dedicated CUDA GPU nodes.'],
    inputs: ['The simulation workload and path count.'],
    controls: ['Run Benchmark Sweep, Abort, and Upgrade for CUDA GPU link.'],
    outputs: ['Throughput (paths/sec), multi-core speedup, and backend availability status.'],
    pitfalls: ['Run on an idle machine for clean timings. CUDA GPU acceleration requires a Paid / Institutional subscription.'],
    lessons: [{ title: 'What is a trading engine', href: '/learn/engine/what-is-a-trading-engine' }],
  },
  registry: {
    purpose: 'The experiment registry: an immutable, tamper-evident audit log of every experiment, its lineage, notes, and reproducible outputs.',
    steps: ['Search or filter experiments in the registry.', 'Open a run to inspect its dataset version, strategy version, parameters, and notes.', 'Verify lineage or reproduce the exact run.'],
    inputs: ['A search term, filter, or experiment note.'],
    controls: ['Experiment selector, Lineage inspector, and Notes editor.'],
    outputs: ['Full immutable experiment records with verified lineage and audit trail.'],
    pitfalls: ['A record cannot be edited after it is written. Launch a new run to test a modified configuration.'],
    lessons: [{ title: 'Simulation assumptions', href: '/learn/simulations/simulation-assumptions' }],
  },
  screener: {
    purpose: 'Filter stocks and watchlists by technical indicators, fundamentals, and customizable ranking factors.',
    steps: [
      'Define technical filters such as price bounds, average volume, SMA position, and RSI levels.',
      'Configure fundamental criteria including minimum market cap, P/E ratio, and net profit margins.',
      'Set composite ranking weights to sort candidates by your preferred balance of factors.',
      'Run the screen against historical data and export formula-safe CSV results or add candidates to your watchlist.',
    ],
    inputs: ['Technical thresholds, fundamental filter ranges, ranking factor weights, and market universe selection.'],
    controls: ['Run Screen: evaluates active filters against universe.', 'Save Version: stores an immutable screen definition.', 'Export CSV: downloads formula-safe results.', 'Toggle Watchlist: saves tickers directly into your shared watchlist.'],
    outputs: ['Ranked candidate table with price, volume, RSI, P/E, net margin, composite score, and dataset citations.'],
    pitfalls: ['Missing fundamental data (e.g. for crypto assets or unfiled periods) renders as a dash (-) and is excluded from fundamental criteria.', 'Stale fundamental data older than 24 hours displays a warning banner.'],
    lessons: [
      { title: 'Technical Indicators: SMA', href: '/learn/indicators/sma' },
      { title: 'Trading Fundamentals: Liquidity', href: '/learn/fundamentals/liquidity' },
    ],
  },
  intelligence: {
    purpose: 'Track live-polling financial news, market sentiment, Top Mentioned Movers, SEC EDGAR / NSE corporate filings, and price/volume windows.',
    steps: [
      'Filter Live Market Pulse by market (All, US, India, Others Macro & FX), sentiment, or live ticker search.',
      'Use Top Mentioned Movers in the sidebar to + Watch tickers or drill into Company Deep-Dive.',
      'Inspect Company Deep-Dive for ticker news, 1-day price/volume windows, and on-demand US SEC EDGAR filings.',
    ],
    inputs: ['Market filter, sentiment pill, live ticker/company search, or quick-select chip.'],
    controls: ['Live 60s: toggles auto-refresh.', 'Sentiment pills: filter Good / Neutral / Bad.', 'Fetch Filings: loads SEC EDGAR or NSE announcements on demand.'],
    outputs: ['Deduplicated articles (10/page), sentiment breakdown, Top Mentioned Movers, and price/volume windows.'],
    pitfalls: ['News mention count and sentiment reflect media attention only and never guarantee future price direction.'],
    lessons: [{ title: 'Trading Fundamentals: Liquidity', href: '/learn/fundamentals/liquidity' }],
  },
  research: {
    purpose: "Look up one company's statements, tie-out checks, ratios with their formulas, peers, valuation history and health scorecard, as known on a date.",
    steps: [
      'Load the company from SEC EDGAR in Data, then open its ticker here.',
      'Pick an as-of date to see what was known then; leave it empty for today.',
      'Check the tie-out results before reading the ratios.',
      'Add peer tickers to compare the same ratios, and pick a multiple to see its 3-year history.',
    ],
    inputs: ['Ticker, optional as-of date, peer tickers, valuation multiple.'],
    controls: ['Open company: loads the profile.', 'Compare: builds the peer table.', 'Multiple: switches the valuation history chart.'],
    outputs: ['Statements with restatements, tie-out checks with differences, ratios with formulas and inputs, a peer table, a valuation percentile, and pass or fail per scorecard rule.'],
    pitfalls: [
      'A missing figure shows a dash and leaves the ratios or rules that need it blank or not evaluated.',
      'Valuation multiples use the latest full-year statement and need prices for the ticker in your latest dataset.',
      'The scorecard states which published rules pass; it is not a buy or sell call.',
    ],
    lessons: [{ title: 'Trading Fundamentals: Liquidity', href: '/learn/fundamentals/liquidity' }],
  },
  enterprise: {
    purpose: 'Operate MathVest side-by-side with institutional Buy-Side, Sell-Side, and Bank/Treasury workflows (RBAC, Maker-Checker, Model Cards, FIX staging, Custody Recon, Basel Pack).',
    steps: [
      'Review enterprise RBAC roles, Maker-Checker strategy promotion gates, and tamper-evident SIEM CEF exports.',
      'Validate SR 11-7 Model Cards and run automated EOD batch VaR/CVaR breach checks.',
      'Stage FIX 4.2/4.4/5.0 orders, enforce pre-trade mandates, split multi-sleeve allocations, and run read-only custody/Basel packs.',
    ],
    inputs: ['Strategy approval metadata, EOD book positions, FIX order fields, mandate limits, and custody statements.'],
    controls: ['Phase 1–4 tabs, FIX version selector, mandate thresholds, and custody feed format selector.'],
    outputs: ['Maker-Checker SHA-256 attestations, CEF audit records, FIX wire messages, sleeve splits, and Basel Traffic-Light results.'],
    pitfalls: ['Maker-Checker requires distinct requester and approver identities; SR 11-7 requires distinct model owner and validator.'],
    lessons: [
      { title: 'Risk management', href: '/learn/engine/risk-management' },
    ],
  },
  settings: {
    purpose: 'Configure paper trading capital & leverage, broker API keys, market data connectivity, Team Workspace permissions, API tokens, and audit logs.',
    steps: [
      'Adjust your Paper Trading starting capital and gross leverage limit.',
      'Link encrypted Alpaca Paper API keys or configure data providers to enable live broker feeds.',
      'Manage Team Workspace members and roles (Viewer, Editor, Owner) or issue scoped API tokens.',
      'Review the append-only Workspace Activity log and Engine connection health.',
    ],
    inputs: ['Paper capital/leverage settings, Alpaca paper Key ID & Secret Key, member invites, and API token scopes.'],
    controls: ['Paper ledger Save/Reset, Re-check Broker Probe, Configure Providers link, Team Members & API Token managers.'],
    outputs: ['Live broker & market data connectivity status, team role matrix, API token list, and workspace audit trail.'],
    pitfalls: ['API keys and secrets are encrypted and never displayed again after saving. Replace them if lost.'],
    lessons: [{ title: 'Connecting Alpaca', href: '/learn/paper-trading/connecting-alpaca' }],
  },
};

/** Tabs a given role may see: admin-only workspaces are hidden from everyone else. */
export function workspacesFor(role: 'admin' | 'user' | undefined): StudioTab[] {
  return (Object.keys(WORKSPACES) as StudioTab[]).filter((t) => !WORKSPACES[t].adminOnly || role === 'admin');
}
