'use client';

import { Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { InfoTip } from '@/components/ui/MetricInfo';
import type { CreditSpreadAnalysis } from '@/lib/creditSpreadRisk';
import { cn } from '@/lib/utils';
import { SpreadChartTooltip } from './CreditSpreadChartsSection';
import { fmtBps, fmtPct, fmtUsd } from './risk/InstitutionalRiskShared';

interface ShockChartPoint {
  label: string;
  linearM: number;
  convexityM: number;
}

interface CreditSpreadStressPanelProps {
  analysis: CreditSpreadAnalysis;
  sectors: string[];
  igShock: number;
  onIgShockChange: (v: number) => void;
  hyShock: number;
  onHyShockChange: (v: number) => void;
  shockSector: string;
  onShockSectorChange: (v: string) => void;
  whatIfSpreadBps: number;
  onWhatIfSpreadBpsChange: (v: number) => void;
  shockChartData: ShockChartPoint[];
  onRunCustomStress: () => void;
}

export function CreditSpreadStressPanel({
  analysis,
  sectors,
  igShock,
  onIgShockChange,
  hyShock,
  onHyShockChange,
  shockSector,
  onShockSectorChange,
  whatIfSpreadBps,
  onWhatIfSpreadBpsChange,
  shockChartData,
  onRunCustomStress,
}: CreditSpreadStressPanelProps) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Custom Rating-Tiered Spread Shock</h3>
            <p className="text-[11px] text-ink/55">Apply asymmetric IG vs HY spread widening/tightening in basis points.</p>
          </div>
          <button
            type="button"
            onClick={onRunCustomStress}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
          >
            <Flame className="h-3.5 w-3.5" />
            Run Custom Spread Shock
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-ink/70">
            IG Spread Shock (bps)
            <input
              type="number"
              step="10"
              value={igShock}
              onChange={(e) => onIgShockChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
            />
          </label>
          <label className="text-xs text-ink/70">
            HY Spread Shock (bps)
            <input
              type="number"
              step="10"
              value={hyShock}
              onChange={(e) => onHyShockChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-950"
            />
          </label>
          <label className="text-xs text-ink/70">
            Target Sector
            <select
              value={shockSector}
              onChange={(e) => onShockSectorChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-950"
            >
              <option value="ALL">Entire Bond Book</option>
              {sectors.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
          <div className="mb-3 rounded-xl border border-ink/[0.08] bg-zinc-50/70 p-3 dark:border-ink/15 dark:bg-zinc-800/40">
            <label className="block text-[11px] text-ink/75">
              <span className="flex justify-between font-medium">
                <span>Live What-If Parallel Spread Shock</span>
                <span className="font-mono text-ink">
                  {whatIfSpreadBps >= 0 ? `+${whatIfSpreadBps}` : whatIfSpreadBps} bps
                </span>
              </span>
              <input
                type="range"
                min={-100}
                max={300}
                step={10}
                value={whatIfSpreadBps}
                onChange={(e) => onWhatIfSpreadBpsChange(Number(e.target.value))}
                className="mt-1 w-full accent-emerald-700"
              />
            </label>
            {whatIfSpreadBps !== 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-xs">
                <span className="text-ink/70">Est. MtM Impact:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                    {fmtUsd(-analysis.summary.total_cs01 * whatIfSpreadBps, true)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onWhatIfSpreadBpsChange(0)}
                    className="rounded border border-ink/15 bg-white px-2 py-0.5 text-[11px] text-ink/70 hover:bg-ink/5 hover:text-ink dark:bg-zinc-900"
                  >
                    Reset Sliders
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold text-ink">Parallel Spread Shock Ladder ($M MtM Impact)</h3>
            <InfoTip metric="spread_cs01_duration" />
          </div>
          <p className="text-[11px] text-ink/55">Linear CS01 vs Convexity-Adjusted Valuation Change (Green = Gain, Red = Loss)</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shockChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                <Tooltip content={<SpreadChartTooltip />} />
                <Legend
                  wrapperStyle={{ fontSize: 11 }}
                  formatter={(value) => <span className="text-ink/75">{value}</span>}
                />
                <Bar dataKey="linearM" name="Linear CS01 Impact ($M)" fill="#64748b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="convexityM" name="Convexity-Adjusted MtM ($M · Green = Gain, Red = Loss)" fill="#10b981" radius={[4, 4, 0, 0]}>
                  {shockChartData.map((d) => (
                    <Cell key={d.label} fill={d.convexityM >= 0 ? '#10b981' : '#f43f5e'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-2.5">
          {analysis.stress_scenarios.map((s) => (
            <div key={s.scenario.id} className="rounded-xl border border-ink/[0.08] bg-white p-4 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-ink">{s.scenario.name}</h4>
                  <p className="mt-0.5 text-[11px] text-ink/55">{s.scenario.description}</p>
                </div>
                <span
                  className={cn(
                    'whitespace-nowrap shrink-0 rounded border px-2 py-0.5 font-mono text-[10px]',
                    s.mtm_impact >= 0
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
                  )}
                >
                  {fmtPct(s.pct_of_market_value, 2)} MV
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px]">
                <div>
                  <span className="block text-[10px] text-ink/45">MtM P&amp;L Impact</span>
                  <span className={cn('font-semibold', s.mtm_impact >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
                    {fmtUsd(s.mtm_impact, true)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-ink/45">Stressed Avg OAS</span>
                  <span className="font-semibold text-ink">{fmtBps(s.stressed_portfolio_oas_bps)}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-ink/45">Impacted Bonds</span>
                  <span className="font-semibold text-ink">{s.impacted_instruments}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
