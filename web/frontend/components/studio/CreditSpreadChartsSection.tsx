'use client';

import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { InfoTip } from '@/components/ui/MetricInfo';
import type { CreditSpreadAnalysis } from '@/lib/creditSpreadRisk';
import { ObservedVsModelBadge, RiskKpiCard, fmtBps, fmtPct, fmtUsd } from './risk/InstitutionalRiskShared';

interface SpreadTooltipPayloadEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
}

export function SpreadChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: SpreadTooltipPayloadEntry[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-ink/[0.08] bg-white px-3 py-2 text-xs text-ink shadow-md dark:border-ink/15 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="mb-1 font-semibold text-emerald-900 dark:text-emerald-300">{String(label ?? '')}</div>
      <div className="space-y-0.5 font-mono">
        {payload.map((entry, idx) => (
          <div key={`${String(entry.name)}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-ink/75 dark:text-zinc-300">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color ?? '#059669' }} />
              {String(entry.name ?? '')}
            </span>
            <span className="font-semibold tabular-nums text-ink dark:text-zinc-100">
              {typeof entry.value === 'number' ? entry.value.toFixed(2) : String(entry.value ?? '')}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface CreditSpreadChartsSectionProps {
  analysis: CreditSpreadAnalysis;
  onSelectSector: (sector: string) => void;
}

export function CreditSpreadChartsSection({ analysis, onSelectSector }: CreditSpreadChartsSectionProps) {
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-ink">Rating-Based OAS &amp; CS01 Comparison</h3>
              <p className="text-[11px] text-ink/55">Weighted OAS (bps) vs CS01 ($/bp) across credit tiers</p>
            </div>
            <ObservedVsModelBadge kind="sample" />
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analysis.by_rating} margin={{ top: 12, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                <XAxis dataKey="key" stroke="#94a3b8" fontSize={11} />
                <YAxis yAxisId="left" width={68} stroke="#94a3b8" fontSize={11} unit=" bps" />
                <YAxis yAxisId="right" orientation="right" width={48} stroke="#38bdf8" fontSize={11} />
                <Tooltip content={<SpreadChartTooltip />} cursor={{ fill: 'rgba(148,163,184,0.12)' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="left" dataKey="weighted_oas_bps" name="Weighted OAS (bps)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="total_cs01" name="CS01 ($/bp)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-ink">Sector-Level Spread Risk Contribution</h3>
                <InfoTip metric="spread_oas_ratings" />
              </div>
              <p className="text-[11px] text-ink/55">CS01 share (%) and Spread VaR ($)</p>
            </div>
            <ObservedVsModelBadge kind="model" />
          </div>
          <div className="mt-4 space-y-3">
            {analysis.by_sector.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => onSelectSector(s.key)}
                title={`Filter positions by ${s.key}`}
                className="block w-full space-y-1 rounded-lg p-1 text-left transition hover:bg-ink/[0.03]"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">{s.key}</span>
                  <span className="font-mono text-ink/75">
                    CS01 {fmtUsd(s.total_cs01)} ({fmtPct(s.cs01_share, 1)})
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                  <div
                    className="h-full rounded-full bg-sky-500"
                    style={{ width: `${Math.min(100, s.cs01_share * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-ink/50">
                  <span>Avg OAS: {fmtBps(s.weighted_oas_bps)} · Dur: {s.weighted_spread_duration.toFixed(2)}y</span>
                  <span>Spread VaR: {fmtUsd(s.spread_var, true)}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {analysis.historical && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <RiskKpiCard
              label="Observation Window"
              value={`${analysis.historical.observation_days} Days`}
              subtext={`Widening days: ${fmtPct(analysis.historical.widening_days_share, 1)}`}
              badge="sample"
            />
            <RiskKpiCard
              label="Daily Spread Volatility"
              value={fmtBps(analysis.historical.std_daily_change_bps, 2)}
              subtext={`Mean Δs: ${fmtBps(analysis.historical.mean_daily_change_bps, 2)}`}
              badge="observed"
            />
            <RiskKpiCard
              label="95th / 99th Daily Widening"
              value={`${fmtBps(analysis.historical.p95_widening_bps, 1)} / ${fmtBps(analysis.historical.p99_widening_bps, 1)}`}
              tone="warning"
              badge="observed"
            />
            <RiskKpiCard
              label="5th Pct Daily Tightening"
              value={fmtBps(analysis.historical.p05_tightening_bps, 1)}
              tone="profit"
              badge="observed"
            />
          </div>

          <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
            <h3 className="text-sm font-semibold text-ink">
              Portfolio Weighted OAS History &amp; Daily Change (bps)
            </h3>
            <p className="text-[11px] text-ink/55">
              Units: Basis points (bps) over {analysis.historical.observation_days} trading days
            </p>
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={analysis.historical.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                  <XAxis dataKey="day_index" stroke="#94a3b8" fontSize={11} minTickGap={24} />
                  <YAxis yAxisId="left" stroke="#38bdf8" fontSize={11} unit=" bps" />
                  <YAxis yAxisId="right" orientation="right" stroke="#f59e0b" fontSize={11} unit=" bps" />
                  <Tooltip content={<SpreadChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="portfolio_weighted_oas_bps"
                    name="Weighted OAS (bps)"
                    stroke="#38bdf8"
                    fill="#38bdf8"
                    fillOpacity={0.14}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="daily_change_bps"
                    name="Daily ΔOAS (bps)"
                    stroke="#f59e0b"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
