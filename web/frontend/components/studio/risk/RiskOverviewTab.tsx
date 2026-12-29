'use client';

import type { ReactNode } from 'react';
import { AlertTriangle, Mail } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import { RiskSourceNote } from '../RiskSourceNote';
import { cn, formatCurrency } from '@/lib/utils';
import type {
  EquitySnapshotView,
  PortfolioPositionView,
  RiskAlertView,
  RiskMetricsSummary,
} from '@/lib/riskCenter';

interface RiskOverviewTabProps {
  alerts: RiskAlertView[];
  dispatchingAlerts: boolean;
  dispatchResult: string | null;
  onDispatchAlerts: () => void;
  metrics: RiskMetricsSummary | null;
  effectiveMetrics: RiskMetricsSummary | null;
  usingActivePortfolio: boolean;
  maxGrossExposureFallback: number;
  grossExposureLimitNode: ReactNode;
  exposureHistory: EquitySnapshotView[];
  positions: PortfolioPositionView[];
}

export function RiskOverviewTab({
  alerts,
  dispatchingAlerts,
  dispatchResult,
  onDispatchAlerts,
  metrics,
  effectiveMetrics,
  usingActivePortfolio,
  grossExposureLimitNode,
  exposureHistory,
  positions,
}: RiskOverviewTabProps) {
  return (
    <div className="space-y-6">
      {/* Active Alerts Banner (Task 11 / M8) */}
      {alerts.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 dark:border-amber-500/20 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>Active Risk Warnings & Threshold Alerts ({alerts.length})</span>
            </div>
            <button
              type="button"
              onClick={onDispatchAlerts}
              disabled={dispatchingAlerts}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-surface/80 px-2.5 py-1 text-xs font-medium text-amber-700 shadow-xs hover:bg-surface disabled:opacity-50 dark:text-amber-300"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>{dispatchResult ? dispatchResult : dispatchingAlerts ? 'Delivering...' : 'Deliver via Email'}</span>
            </button>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {alerts.map((a, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between rounded-lg bg-surface/80 p-3 text-xs border border-ink/5 shadow-xs"
              >
                <div>
                  <span className="font-semibold text-ink uppercase tracking-wider">{a.metric}</span>
                  <p className="text-ink/70 mt-0.5">{a.message}</p>
                </div>
                <span
                  className={cn(
                    'ml-2 shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase',
                    a.severity === 'breach'
                      ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                      : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                  )}
                >
                  {a.utilization_pct.toFixed(0)}% limit
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <RiskSourceNote
        grossExposure={metrics?.gross_exposure}
        usingActivePortfolio={usingActivePortfolio}
      />

      {/* Metric Gauges Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Gross Exposure Gauge */}
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
            <span><MetricLabel metric="gross_exposure_utilization">Gross Exposure</MetricLabel></span>
            <span className="font-mono text-ink/90">
              {effectiveMetrics?.gross_exposure_utilization_pct?.toFixed(1) ?? '0.0'}%
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-ink">
              {formatCurrency(effectiveMetrics?.gross_exposure ?? 0)}
            </span>
            <InfoTip metric="gross_exposure" label="Gross exposure" className="self-center" />
            <span className="text-xs font-mono text-ink/60">
              / {grossExposureLimitNode}
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className={cn(
                'h-full transition-all',
                (effectiveMetrics?.gross_exposure_utilization_pct ?? 0) > 90
                  ? 'bg-rose-500'
                  : (effectiveMetrics?.gross_exposure_utilization_pct ?? 0) > 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.gross_exposure_utilization_pct ?? 0))}%` }}
            />
          </div>
        </div>

        {/* Net Exposure Gauge */}
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
            <span><MetricLabel metric="net_exposure_utilization">Net Exposure</MetricLabel></span>
            <span className="font-mono text-ink/90">
              {effectiveMetrics?.net_exposure_utilization_pct?.toFixed(1) ?? '0.0'}%
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-ink">
              {formatCurrency(effectiveMetrics?.net_exposure ?? 0)}
            </span>
            <InfoTip metric="net_exposure" label="Net exposure" className="self-center" />
            <span className="text-xs font-mono text-ink/60">
              / {formatCurrency(effectiveMetrics?.net_exposure_limit ?? 500_000)}
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className={cn(
                'h-full transition-all',
                (effectiveMetrics?.net_exposure_utilization_pct ?? 0) > 90
                  ? 'bg-rose-500'
                  : (effectiveMetrics?.net_exposure_utilization_pct ?? 0) > 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.net_exposure_utilization_pct ?? 0))}%` }}
            />
          </div>
        </div>

        {/* Leverage Gauge */}
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
            <span><MetricLabel metric="leverage_utilization">Leverage</MetricLabel></span>
            <span className="font-mono text-ink/90">
              {effectiveMetrics?.leverage_utilization_pct?.toFixed(1) ?? '0.0'}%
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-ink">
              {effectiveMetrics?.leverage?.toFixed(2) ?? '0.00'}x
            </span>
            <span className="text-xs font-mono text-ink/60">
              / {effectiveMetrics?.leverage_limit?.toFixed(2) ?? '3.00'}x max
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className={cn(
                'h-full transition-all',
                (effectiveMetrics?.leverage_utilization_pct ?? 0) > 90
                  ? 'bg-rose-500'
                  : (effectiveMetrics?.leverage_utilization_pct ?? 0) > 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.leverage_utilization_pct ?? 0))}%` }}
            />
          </div>
        </div>

        {/* Drawdown Gauge */}
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
            <span><MetricLabel metric="drawdown_utilization">Drawdown</MetricLabel></span>
            <span className="font-mono text-ink/90">
              {effectiveMetrics?.drawdown_utilization_pct?.toFixed(1) ?? '0.0'}%
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-ink">
              {((effectiveMetrics?.drawdown_pct ?? 0) * 100).toFixed(2)}%
            </span>
            <span className="text-xs font-mono text-ink/60">
              / {((effectiveMetrics?.drawdown_limit_pct ?? 0.15) * 100).toFixed(1)}% limit
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className={cn(
                'h-full transition-all',
                (effectiveMetrics?.drawdown_utilization_pct ?? 0) > 90
                  ? 'bg-rose-500'
                  : (effectiveMetrics?.drawdown_utilization_pct ?? 0) > 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.drawdown_utilization_pct ?? 0))}%` }}
            />
          </div>
        </div>

        {/* Daily Loss Gauge */}
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
            <span><MetricLabel metric="daily_loss_utilization">Daily Loss</MetricLabel></span>
            <span className="font-mono text-ink/90">
              {effectiveMetrics?.daily_loss_utilization_pct?.toFixed(1) ?? '0.0'}%
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-ink">
              {formatCurrency(effectiveMetrics?.daily_loss ?? 0)}
            </span>
            <span className="text-xs font-mono text-ink/60">
              / {formatCurrency(effectiveMetrics?.daily_loss_limit ?? 25_000)}
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className={cn(
                'h-full transition-all',
                (effectiveMetrics?.daily_loss_utilization_pct ?? 0) > 90
                  ? 'bg-rose-500'
                  : (effectiveMetrics?.daily_loss_utilization_pct ?? 0) > 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.daily_loss_utilization_pct ?? 0))}%` }}
            />
          </div>
        </div>

        {/* VaR Gauge */}
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
            <span><MetricLabel metric="var_utilization">Value at Risk (99% 1-Day)</MetricLabel></span>
            <span className="font-mono text-ink/90">
              {effectiveMetrics?.var_utilization_pct?.toFixed(1) ?? '0.0'}%
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-ink">
              {((effectiveMetrics?.var_pct ?? 0) * 100).toFixed(2)}%
            </span>
            <span className="text-xs font-mono text-ink/60">
              / {((effectiveMetrics?.var_limit_pct ?? 0.05) * 100).toFixed(1)}% limit
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className={cn(
                'h-full transition-all',
                (effectiveMetrics?.var_utilization_pct ?? 0) > 90
                  ? 'bg-rose-500'
                  : (effectiveMetrics?.var_utilization_pct ?? 0) > 70
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.var_utilization_pct ?? 0))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Exposure & Equity History Chart (Task 10) */}
      <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-ink">Portfolio Exposure & Equity History</h3>
            <p className="text-xs text-ink/60">Time series of recorded portfolio equity & cash levels</p>
          </div>
          <span className="text-xs font-mono text-ink/50">{exposureHistory.length} snapshots</span>
        </div>
        <div className="mt-4 h-64 w-full">
          {exposureHistory.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={exposureHistory.map((s) => ({
                  time: new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  equity: s.equity,
                  cash: s.cash,
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(value: unknown) => formatCurrency(Number(value))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="equity" stroke="#10b981" strokeWidth={2} dot={false} name="Equity" />
                <Line type="monotone" dataKey="cash" stroke="#6366f1" strokeWidth={1.5} dot={false} strokeDasharray="4 4" name="Cash" />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center text-xs text-ink/60">
              <span className="font-medium text-ink/80">No equity history snapshots recorded yet.</span>
              <span>Place paper orders or run a portfolio valuation to populate exposure history.</span>
            </div>
          )}
        </div>
      </div>

      {/* Active Positions Table (Task 1) */}
      {positions.length > 0 && (
        <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-ink">Active Server Portfolio Positions</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-ink/10 bg-ink/[0.02] text-ink/60">
                <tr>
                  <th className="px-3 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 font-medium">Quantity</th>
                  <th className="px-3 py-2 font-medium">Mark Price</th>
                  <th className="px-3 py-2 font-medium"><MetricLabel metric="market_value">Market Value</MetricLabel></th>
                  <th className="px-3 py-2 font-medium">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10 font-mono">
                {positions.map((p) => (
                  <tr key={p.symbol} className="hover:bg-ink/[0.02]">
                    <td className="px-3 py-2 font-bold text-ink">{p.symbol}</td>
                    <td className="px-3 py-2 text-ink">{p.qty.toFixed(4)}</td>
                    <td className="px-3 py-2 text-ink">${p.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="px-3 py-2 text-ink font-semibold">${(p.qty * p.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-ink/60 font-sans">{new Date(p.updated_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
