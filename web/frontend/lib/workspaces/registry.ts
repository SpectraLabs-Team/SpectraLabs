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
    purpose: 'A one-page summary of your workspace: recent backtests, risk posture, kill switches and pre-trade decisions.',
    steps: [
      'Read the headline figures to see what changed since you last looked.',
      'Open any panel that shows a warning, then follow its link to the workspace that controls it.',
      'Use the links in the sidebar to move to the workspace you need.',
    ],
    inputs: ['Nothing. This page only reads your workspace.'],
    controls: ['Each card links to the workspace where you can act on it.'],
    outputs: ['Exposure, leverage, drawdown and daily loss gauges; recent runs; kill switch state; the last pre-trade decisions.'],
    pitfalls: ['Figures come from the last saved state. Refresh the page after a run finishes if a number looks stale.'],
    lessons: [{ title: 'Interpreting simulation output', href: '/learn/simulations/interpreting-simulation-output' }],
  },
  alpha: {
    purpose: 'Evaluate alpha signals using Information Coefficients, multi-horizon decay curves, and quantile spreads before strategy implementation.',
    steps: [
      'Select a built-in signal generator (momentum, mean reversion, SMA crossover) or enter custom observations.',
      'Configure holding horizons and owner gate thresholds (minimum mean IC and t-statistic).',
      'Run the signal evaluation and review the Spearman rank correlation, half-life decay, and quantile turnover.',
      'Export reproducible, versioned reports through the M16 report archive.',
    ],
    inputs: ['Point-in-time price bars and signal observations, optional dataset version ID, and evaluation thresholds.'],
    controls: ['Signal selector, horizon choices, quantile count, gate threshold inputs, and export format triggers.'],
    outputs: ['Spearman rank IC summary (mean, stdev, t-stat), decay half-life curve, quantile returns, gate decision, and stored M16 reports.'],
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
  paper: {
    purpose: 'Trade on an Alpaca paper account: connect it, look at prices, and place simulated orders with the same checks as live trading.',
    steps: [
      'Connect an Alpaca paper account with its Key ID and Secret Key.',
      'Search for a symbol and open its chart.',
      'Fill in the order ticket and review the confirmation.',
      'Watch your open positions and orders until they fill or you cancel them.',
    ],
    inputs: ['Alpaca paper API keys (stored encrypted for this workspace).', 'A symbol, side, order type and quantity.'],
    controls: ['Connection form: checks the keys with Alpaca before saving them.', 'Order ticket: buy or sell, market or limit, quantity.', 'Working orders: can be cancelled from the orders list.'],
    outputs: ['Account equity, cash and buying power; positions with unrealized P&L; orders with their status.'],
    pitfalls: ['Only paper accounts are supported here. Keys from a live account are rejected.', 'Market orders fill at the next available price, which can differ from the last price you saw.'],
    lessons: [
      { title: 'Connecting Alpaca', href: '/learn/paper-trading/connecting-alpaca' },
      { title: 'Placing orders', href: '/learn/paper-trading/placing-orders' },
      { title: 'Account balances', href: '/learn/paper-trading/account-balances' },
    ],
  },
  portfolio: {
    purpose: 'Combine several strategies or positions into one portfolio and see how their risk and returns add up.',
    steps: [
      'Add the strategies or positions you want to combine.',
      'Set a weight for each, or let the workspace weight them equally.',
      'Review the combined return, drawdown and concentration.',
      'Under Saved Portfolios & Backtests, save target weights, run a rebalancing backtest on a dataset version, and export its report.',
    ],
    inputs: ['Strategies or positions, and their weights.', 'For a saved portfolio backtest: a dataset version, dates, a rebalance rule and a cost config.'],
    controls: [
      'Weights: set the share of each position; check that they add up to the portfolio you intend.',
      'Rebalance rule: monthly or quarterly, a drift threshold, or both.',
      'Report PDF: stores the run report as a new version, or reuses an identical one.',
    ],
    outputs: [
      'Combined performance, gross weights and concentration (HHI).',
      'For a backtest: weights at each rebalance, the equity curve, turnover and cost per rebalance, and stored reports.',
    ],
    pitfalls: [
      'Weights that look balanced can still be concentrated in one position. Check the HHI figure.',
      'A holding with no bars in the dataset version stops the run. Days on which a holding has no bar are skipped, not filled.',
    ],
    lessons: [
      { title: 'Portfolio management', href: '/learn/engine/portfolio-management' },
      { title: 'Concentration (HHI)', href: '/learn/metrics/concentration-hhi' },
    ],
  },
  data: {
    purpose: 'Bring price data into the workspace, check its quality, and record exactly which version each simulation used.',
    steps: [
      'Upload a CSV file or pick a provider.',
      'Map its columns and check the quality report.',
      'Save the dataset version and use it in a simulation.',
    ],
    inputs: ['A CSV file of bars (date, open, high, low, close, volume), or provider settings.'],
    controls: ['Upload wizard: maps the file\u2019s columns and previews the first rows.', 'Quality report: lists gaps, duplicates and suspicious values.'],
    outputs: ['A saved dataset version with a fingerprint, so every run can name the exact data it used.'],
    pitfalls: ['Check the time zone and the bar interval. A daily file loaded as hourly bars gives wrong results.', 'Fix gaps before you run a simulation; the quality report says where they are.'],
    lessons: [{ title: 'Market data processing', href: '/learn/engine/market-data-processing' }],
  },
  strategies: {
    purpose: 'Write and save strategy rules. Each save creates a version, so a result can always be traced to the exact code it used.',
    steps: [
      'Write the rules in the editor, or start from a built-in example.',
      'Set the parameters in the parameters panel.',
      'Save a version. Saving identical code and parameters returns the existing version.',
      'Use the saved version in a backtest.',
    ],
    inputs: ['Strategy code and its parameters.'],
    controls: ['Save version: creates a numbered version.', 'Version diff: shows the line and parameter differences between two versions.', 'Parameter sets: named sets of values for one saved version.'],
    outputs: ['A list of versions, diffs between them, and parameter sets you can reuse.'],
    pitfalls: ['Presets are stored against a saved version. Save a version first, then add a preset.', 'Changing a parameter creates a new version; the old results stay tied to the old version.'],
    lessons: [
      { title: 'Moving average crossover', href: '/learn/strategies/moving-average-crossover' },
      { title: 'Momentum', href: '/learn/strategies/momentum' },
    ],
  },
  backtests: {
    purpose: 'Replay a strategy over historical data with realistic costs, then read its results.',
    steps: [
      'Pick a dataset version and a strategy, with its parameters.',
      'Set costs, risk settings and the periods per year used to annualize results.',
      'Queue the run and wait for it to finish.',
      'Open the run to read its equity curve, drawdowns, statistics and benchmark comparison.',
    ],
    inputs: ['A dataset version.', 'A built-in strategy or a saved strategy version, with parameters.', 'Costs (commission, spread, slippage) and risk settings.'],
    controls: ['Queue run: starts the backtest as a background job.', 'Re-run and download: available on a finished run.', 'ⓘ icons: explain each metric and link to its lesson.'],
    outputs: ['Total and annualized return, Sharpe and Sortino ratios, drawdown, trade statistics, monthly returns and a benchmark comparison.'],
    pitfalls: ['Set periods per year to match your bar frequency; the annualized figures depend on it.', 'A strong in-sample result is not evidence on its own. Check the validation statistics in the Optimization Lab.'],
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
    purpose: 'The experiment registry: every run, its inputs and its results, kept as a tamper-evident record.',
    steps: ['Find the experiment you want in the list.', 'Open it to see its exact inputs, data version and results.', 'Use the same inputs to reproduce it.'],
    inputs: ['A search term or filter.'],
    controls: ['Selecting an experiment: shows its full record.'],
    outputs: ['A list of experiments and their full records.'],
    pitfalls: ['A record cannot be edited after it is written. Create a new run to change an experiment.'],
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
  research: {
    purpose: "Look up one company's statements, tie-out checks, ratios with their formulas, peers, valuation history and health scorecard, as known on a date.",
    steps: [
      'Load the company from SEC EDGAR in Data, then open its ticker here.',
      'Pick an as-of date to see what was known then; leave it empty for today.',
      'Check the tie-out results before reading the ratios.',
      'Add peer tickers to compare the same ratios, and pick a multiple to see its five-year history.',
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
  settings: {
    purpose: 'Connect market data sources and your Alpaca paper account, and set the defaults used across the workspace.',
    steps: ['Choose the market data source.', 'Add or replace your Alpaca paper keys.', 'Check the connection status before you trade.'],
    inputs: ['Data source settings.', 'Alpaca paper Key ID and Secret Key.'],
    controls: ['Settings fields: store the data source and broker keys for this workspace.', 'Connection status: shows whether the saved keys work.'],
    outputs: ['Connection status for each source and the active defaults.'],
    pitfalls: ['Keys are stored encrypted and are never shown again after saving. Replace them if you lose them.'],
    lessons: [{ title: 'Connecting Alpaca', href: '/learn/paper-trading/connecting-alpaca' }],
  },
};

/** Tabs a given role may see: admin-only workspaces are hidden from everyone else. */
export function workspacesFor(role: 'admin' | 'user' | undefined): StudioTab[] {
  return (Object.keys(WORKSPACES) as StudioTab[]).filter((t) => !WORKSPACES[t].adminOnly || role === 'admin');
}
