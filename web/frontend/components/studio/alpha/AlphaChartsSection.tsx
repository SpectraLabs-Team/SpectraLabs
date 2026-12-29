'use client';

import { Layers, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/lib/utils';
import { MetricLabel } from '@/components/ui/MetricInfo';

interface HorizonIcRow {
  horizon: number;
  mean_ic: number;
  ic_stdev: number;
  ic_t_stat: number;
}

interface QuantileReturnRow {
  quantile: number;
  mean_forward_return: number;
}

interface AlphaChartsSectionProps {
  horizonIcs: HorizonIcRow[];
  quantileReturns: QuantileReturnRow[];
  quantileCount: number;
  topBottomSpread: number;
  topQuantileTurnover: number;
  colors: {
    grid: string;
    axis: string;
    tick: string;
    loss: string;
    tooltip: React.CSSProperties;
  };
}

export function AlphaChartsSection({
  horizonIcs,
  quantileReturns,
  quantileCount,
  topBottomSpread,
  topQuantileTurnover,
  colors,
}: AlphaChartsSectionProps) {
  return (
    <>
      {/* Multi-Horizon Decay Section */}
      <div className="rounded-2xl border border-[#DDE5DF] bg-white p-6 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <TrendingUp className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
              Multi-Horizon Decay Curve
            </h3>
            <p className="text-xs text-ink/50">
              Predictive power decay over 1, 5, 10, and 20 trading days: IC(h) ≈ IC₀ · 2^(-h / t₁/₂)
            </p>
          </div>
        </div>

        {horizonIcs.length > 0 && (
          <div className="mt-6 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={horizonIcs} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
                <XAxis dataKey="horizon" unit="d" stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} />
                <YAxis stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={colors.tooltip}
                  formatter={(val: unknown) => [typeof val === 'number' ? val.toFixed(4) : String(val), 'Mean IC']}
                  labelFormatter={(label) => `Horizon: ${label} Days`}
                />
                <Line
                  type="monotone"
                  dataKey="mean_ic"
                  name="Observed Mean IC"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ fill: '#059669', r: 4 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Horizon IC Table */}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ink/[0.06] text-[11px] uppercase tracking-wider text-ink/50">
                <th className="py-2">Horizon</th>
                <th className="py-2">Mean IC</th>
                <th className="py-2">IC Stdev</th>
                <th className="py-2">t-Statistic</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/[0.04] font-mono">
              {horizonIcs.map((h) => (
                <tr key={h.horizon}>
                  <td className="py-2 font-semibold text-ink">{h.horizon} Day{h.horizon > 1 ? 's' : ''}</td>
                  <td className={cn('py-2', h.mean_ic >= 0 ? 'text-profit' : 'text-loss')}>
                    {h.mean_ic.toFixed(4)}
                  </td>
                  <td className="py-2 text-ink/70">{h.ic_stdev.toFixed(4)}</td>
                  <td className="py-2 text-ink/70">{h.ic_t_stat.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quantile Performance & Turnover */}
      <div className="rounded-2xl border border-[#DDE5DF] bg-white p-6 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Layers className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
              Quantile Spread &amp; Monotonicity
            </h3>
            <p className="text-xs text-ink/50">
              Forward return sorting across quantiles (Q1 lowest score to Q{quantileReturns.length || quantileCount} highest score).
            </p>
          </div>
        </div>

        {quantileReturns.length > 0 && (
          <div className="mt-6 h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={quantileReturns} margin={{ top: 18, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
                <XAxis dataKey="quantile" tickFormatter={(q) => `Q${q}`} stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} />
                <YAxis stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} tickFormatter={(v) => `${(v * 100).toFixed(1)}%`} />
                <Tooltip
                  contentStyle={colors.tooltip}
                  formatter={(v: unknown) => [
                    typeof v === 'number' ? `${(v * 10_000).toFixed(1)} bps (${(v * 100).toFixed(2)}%)` : String(v),
                    'Mean Return',
                  ]}
                  labelFormatter={(label) => `Quantile Q${label}`}
                />
                <Bar dataKey="mean_forward_return" radius={[4, 4, 0, 0]}>
                  {quantileReturns.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.mean_forward_return >= 0 ? '#059669' : colors.loss}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-ink/[0.06] bg-zinc-50 p-3 text-xs dark:bg-zinc-800/60">
            <span className="text-ink/50">
              <MetricLabel metric="quantile_spread">Top-Minus-Bottom Spread</MetricLabel>
            </span>
            <p className="num mt-1 font-mono text-base font-bold text-ink">
              {(topBottomSpread * 10_000).toFixed(1)} bps
            </p>
            <p className="mt-0.5 text-[11px] text-ink/40">
              Spread between top and bottom {(quantileReturns.length || quantileCount) === 10 ? 'decile' : 'quintile'} forward returns
            </p>
          </div>
          <div className="rounded-xl border border-ink/[0.06] bg-zinc-50 p-3 text-xs dark:bg-zinc-800/60">
            <span className="text-ink/50">
              <MetricLabel metric="top_quantile_turnover">Top Quantile Turnover</MetricLabel>
            </span>
            <p className="num mt-1 font-mono text-base font-bold text-ink">
              {(topQuantileTurnover * 100).toFixed(1)}%
            </p>
            <p className="mt-0.5 text-[11px] text-ink/40">
              Fraction of constituents replaced each consecutive rebalance date
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
