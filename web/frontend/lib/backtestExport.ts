// Quantitative Backtest Output CSV Builder (Page 17 fix)
// Ensures the exported CSV and Tear Sheet contain the full quantitative output metrics
// (Returns, Sharpe, Sortino, Calmar, Max Drawdown, Tail Risk, Trade Statistics, and Monthly Matrix)
// rather than only the initial configuration parameters.

import type { Backtest, MonthlyReturn, Summary } from './backtests';
import { escapeText, formatNumber } from './csvExport';

export interface MonthlyReturnRow {
  year: number;
  months: (number | null)[];
  ytdReturn: number | null;
}

/**
 * Normalizes monthly returns input into year rows with 12 months and compounded YTD return.
 * Supports both flat MonthlyReturn[] from the API and pre-computed MonthlyReturnRow[].
 */
export function normalizeMonthlyReturns(
  monthly?: (MonthlyReturn | MonthlyReturnRow)[] | null
): MonthlyReturnRow[] {
  if (!monthly || monthly.length === 0) return [];
  if ('months' in monthly[0]) {
    return monthly as MonthlyReturnRow[];
  }
  const byYear = new Map<number, (number | null)[]>();
  for (const item of monthly as MonthlyReturn[]) {
    if (!byYear.has(item.year)) {
      byYear.set(item.year, Array(12).fill(null));
    }
    const arr = byYear.get(item.year)!;
    if (item.month >= 1 && item.month <= 12) {
      arr[item.month - 1] = item.return;
    }
  }
  const rows: MonthlyReturnRow[] = [];
  for (const [year, months] of Array.from(byYear.entries()).sort((a, b) => a[0] - b[0])) {
    let compounded = 1;
    let hasAny = false;
    for (const m of months) {
      if (m != null) {
        compounded *= 1 + m;
        hasAny = true;
      }
    }
    rows.push({
      year,
      months,
      ytdReturn: hasAny ? compounded - 1 : null,
    });
  }
  return rows;
}

/**
 * Builds a comprehensive, formula-safe CSV export containing both the complete
 * backtest output performance metrics and the configuration parameters.
 */
export function buildBacktestOutputCsv(
  b: Backtest,
  summary: Summary,
  monthly?: (MonthlyReturn | MonthlyReturnRow)[] | null
): string {
  const rows: (string | number | boolean | null | undefined)[][] = [];

  const add = (...cols: (string | number | boolean | null | undefined)[]) => {
    rows.push(cols);
  };

  // Document Header
  add('# SPECTRA LABS QUANTITATIVE BACKTEST OUTPUT & COMPLIANCE REPORT');
  add('# Run ID', b.run_id || b.id);
  add('# Strategy', summary.run.strategy || b.request.strategy_version_id || 'Quantitative Strategy');
  add('# Engine Version', summary.run.engine_version || '0.1.0');
  add('# Dataset Hash', summary.run.dataset_sha256);
  add('# Result Hash', summary.run.result_sha256);
  add('# Bar Count', summary.run.bar_count);
  add('# Created At', b.created_at);
  add('# Finished At', b.finished_at || '');
  add('');

  // Section 1: Executive Summary Performance Metrics (Output)
  add('Category', 'Metric', 'Value', 'Unit / Details');
  add(
    'Performance Output',
    'Initial Capital',
    summary.run.config?.cash != null ? summary.run.config.cash : '100000',
    summary.run.currency || 'USD'
  );
  add('Performance Output', 'Final Equity', summary.activity?.final_equity ?? '', summary.run.currency || 'USD');
  add('Performance Output', 'Realized PnL', summary.activity?.realized_pnl ?? '', summary.run.currency || 'USD');
  add(
    'Performance Output',
    'Total Return',
    summary.metrics?.total_return != null ? `${(summary.metrics.total_return * 100).toFixed(2)}%` : '',
    'Cumulative'
  );
  add(
    'Performance Output',
    'Annualized Return (CAGR)',
    summary.performance?.cagr != null
      ? `${(summary.performance.cagr * 100).toFixed(2)}%`
      : summary.metrics?.annualized_return != null
      ? `${(summary.metrics.annualized_return * 100).toFixed(2)}%`
      : '',
    'Compound Annual Growth'
  );
  add(
    'Performance Output',
    'Annualized Volatility (σ)',
    summary.metrics?.annualized_volatility != null ? `${(summary.metrics.annualized_volatility * 100).toFixed(2)}%` : '',
    'Annualized Standard Deviation'
  );
  add('Performance Output', 'Sharpe Ratio', summary.metrics?.sharpe != null ? summary.metrics.sharpe.toFixed(3) : '', 'Risk-Free 0%');
  add('Performance Output', 'Sortino Ratio', summary.performance?.sortino != null ? summary.performance.sortino.toFixed(3) : '', 'Downside-Adjusted');
  add('Performance Output', 'Calmar Ratio', summary.performance?.calmar != null ? summary.performance.calmar.toFixed(3) : '', 'Return / Max DD');
  add('Performance Output', 'Omega Ratio', summary.performance?.omega != null ? summary.performance.omega.toFixed(3) : '', 'Threshold-Adjusted');
  add(
    'Performance Output',
    'Downside Deviation',
    summary.performance?.downside_deviation != null ? `${(summary.performance.downside_deviation * 100).toFixed(2)}%` : '',
    'Downside Risk'
  );
  add('Performance Output', 'Skewness', summary.performance?.skewness != null ? summary.performance.skewness.toFixed(3) : '', 'Return Asymmetry');
  add(
    'Performance Output',
    'Excess Kurtosis',
    summary.performance?.excess_kurtosis != null ? summary.performance.excess_kurtosis.toFixed(3) : '',
    'Tail Thickness'
  );

  // Section 2: Drawdown & Tail Risk Output
  add(
    'Drawdown & Tail Risk',
    'Max Drawdown',
    summary.metrics?.max_drawdown != null ? `${(summary.metrics.max_drawdown * 100).toFixed(2)}%` : '',
    'Peak-to-Trough'
  );
  add(
    'Drawdown & Tail Risk',
    'Average Drawdown',
    summary.performance?.average_drawdown != null ? `${(summary.performance.average_drawdown * 100).toFixed(2)}%` : '',
    'Average Episode'
  );
  add('Drawdown & Tail Risk', 'Drawdown Episodes', summary.performance?.drawdown_episodes ?? 0, 'Total Count');
  add('Drawdown & Tail Risk', 'Longest Underwater Duration', summary.drawdown?.longest_underwater_periods ?? 0, 'Bars Underwater');
  add('Drawdown & Tail Risk', 'Ulcer Index', summary.drawdown?.ulcer_index != null ? summary.drawdown.ulcer_index.toFixed(3) : '', 'Stress Index');
  add('Drawdown & Tail Risk', 'Value at Risk (VaR 95%)', summary.tail?.var != null ? `${(summary.tail.var * 100).toFixed(2)}%` : '', '1-Day 95% Confidence');
  add(
    'Drawdown & Tail Risk',
    'Expected Shortfall (CVaR 95%)',
    summary.tail?.expected_shortfall != null ? `${(summary.tail.expected_shortfall * 100).toFixed(2)}%` : '',
    'Tail Loss Average'
  );
  add('Drawdown & Tail Risk', 'Worst Return Period', summary.tail?.worst_return != null ? `${(summary.tail.worst_return * 100).toFixed(2)}%` : '', 'Single Bar Worst');

  // Section 3: Trade Execution & Activity Output
  add('Execution Output', 'Total Orders Placed', summary.activity?.order_count ?? 0, 'Orders Submitted');
  add('Execution Output', 'Total Fills Executed', summary.activity?.fill_count ?? 0, 'Fills');
  add(
    'Execution Output',
    'Fill Ratio',
    summary.activity?.order_count ? `${((summary.activity.fill_count / summary.activity.order_count) * 100).toFixed(1)}%` : '100.0%',
    'Execution Rate'
  );
  add('Execution Output', 'Total Closed Trades', summary.trades?.count ?? 0, 'Trades');
  add('Execution Output', 'Winning Trades', summary.trades?.wins ?? 0, 'Wins');
  add('Execution Output', 'Losing Trades', summary.trades?.losses ?? 0, 'Losses');
  add(
    'Execution Output',
    'Win Rate',
    summary.trades?.count ? `${((summary.trades.wins / summary.trades.count) * 100).toFixed(1)}%` : '',
    'Wins / Closed Trades'
  );
  add('Execution Output', 'Total Brokerage Fees & Commissions', summary.activity?.total_fees ?? '$0.00', 'Transaction Costs');
  add('Execution Output', 'Financing & Borrow Costs', summary.activity?.financing ?? '$0.00', 'Carry Fees');
  add(
    'Execution Output',
    'Annualized Turnover',
    summary.activity?.turnover_annualized != null ? `${(summary.activity.turnover_annualized * 100).toFixed(1)}%` : '',
    'Portfolio Turnover'
  );
  add('Execution Output', 'Residual Open Positions', summary.activity?.open_positions ?? 0, 'End Positions');
  add('');

  // Section 4: Multi-Strategy Breakdown (if present)
  if (summary.strategies?.list && summary.strategies.list.length > 0) {
    add('# MULTI-STRATEGY ALLOCATION & ATTRIBUTION BREAKDOWN');
    add('Strategy Name', 'Book Index', 'Weight', 'Allocation', 'Final Equity', 'Total Return', 'Contribution', 'Sharpe', 'Max Drawdown', 'Fills', 'Fees', 'Financing');
    for (const s of summary.strategies.list) {
      add(
        s.strategy,
        s.index + 1,
        s.weight != null ? `${(s.weight * 100).toFixed(1)}%` : '',
        s.allocation,
        s.final_equity,
        s.total_return != null ? `${(s.total_return * 100).toFixed(2)}%` : '',
        s.contribution != null ? `${(s.contribution * 100).toFixed(2)}%` : '',
        s.sharpe != null ? s.sharpe.toFixed(2) : '',
        s.max_drawdown != null ? `${(s.max_drawdown * 100).toFixed(2)}%` : '',
        s.fill_count ?? 0,
        s.total_fees ?? 0,
        s.financing ?? 0
      );
    }
    add('');
  }

  // Section 5: Monthly Compounded Returns Matrix (if available)
  const normalizedMonthly = normalizeMonthlyReturns(monthly);
  if (normalizedMonthly.length > 0) {
    add('# MONTHLY COMPOUNDED RETURNS MATRIX (%)');
    add('Year', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'YTD');
    for (const m of normalizedMonthly) {
      const monthCols = m.months.map((val) => (val != null ? `${(val * 100).toFixed(2)}%` : '—'));
      const ytd = m.ytdReturn != null ? `${(m.ytdReturn * 100).toFixed(2)}%` : '—';
      add(m.year, ...monthCols, ytd);
    }
    add('');
  }

  // Section 6: Input Configuration Audit
  add('# INPUT CONFIGURATION AUDIT');
  if (summary.run.config) {
    for (const [k, v] of Object.entries(summary.run.config)) {
      add('Configuration Parameter', k, typeof v === 'object' ? JSON.stringify(v) : String(v), 'Input Setting');
    }
  }

  // Convert to formatted CSV string with formula safety
  const lines = rows.map((row) =>
    row
      .map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (typeof cell === 'number') return formatNumber(cell);
        if (typeof cell === 'boolean') return cell ? 'true' : 'false';
        return escapeText(String(cell));
      })
      .join(',')
  );

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/**
 * Client helper to trigger an immediate browser download of the full backtest output CSV.
 */
export function downloadBacktestOutputCsv(
  b: Backtest,
  summary: Summary,
  monthly?: (MonthlyReturn | MonthlyReturnRow)[] | null
): void {
  const csvContent = buildBacktestOutputCsv(b, summary, monthly);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `backtest-${(b.run_id || b.id).slice(0, 8)}-complete-results.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
