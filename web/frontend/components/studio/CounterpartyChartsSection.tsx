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
import type { CounterpartyRiskAnalysis } from '@/lib/counterpartyRisk';
import { fmtPct, hhiLabel, ObservedVsModelBadge } from './risk/InstitutionalRiskShared';

interface ProfileChartPoint {
  label: string;
  pfePrimM: number;
  pfe95M: number;
  eeM: number;
  effEeM: number;
  grossEeM: number;
  eneM: number;
}

interface WaterfallChartPoint {
  stage: string;
  valueM: number;
}

interface CounterpartyChartsSectionProps {
  analysis: CounterpartyRiskAnalysis;
  horizonYears: number;
  mporDays: 5 | 10 | 20;
  showGrossOverlay: boolean;
  onToggleGrossOverlay: (val: boolean) => void;
  profileChartData: ProfileChartPoint[];
  waterfallData: WaterfallChartPoint[];
}

interface TooltipPayloadEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
}

function CcrChartTooltip({
  active,
  payload,
  label,
  isCurrency = true,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string | number;
  isCurrency?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-ink/[0.08] bg-white px-3 py-2 text-xs text-ink shadow-md dark:border-ink/15 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="mb-1 font-semibold text-emerald-900 dark:text-emerald-300">{String(label ?? '')}</div>
      <div className="space-y-0.5 font-mono">
        {payload.map((entry, idx) => {
          const n = Number(entry.value ?? 0);
          const formatted = isCurrency ? `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}M` : `${n.toFixed(2)}M`;
          return (
            <div key={`${String(entry.name)}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-ink/75 dark:text-zinc-300">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color ?? '#059669' }} />
                {String(entry.name ?? '')}
              </span>
              <span className="font-semibold tabular-nums text-ink dark:text-zinc-100">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CounterpartyChartsSection({
  analysis,
  horizonYears,
  mporDays,
  showGrossOverlay,
  onToggleGrossOverlay,
  profileChartData,
  waterfallData,
}: CounterpartyChartsSectionProps) {
  return (
    <>
      <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Simulated Counterparty Exposure Profile (Spot to {horizonYears}Y)
            </h3>
            <p className="text-[11px] text-ink/55">
              Units: USD Millions ($M) · Monte Carlo paths per netting set with ISDA netting &amp; CSA margining ({mporDays}D MPOR). Negative ENE(t) shows average bilateral liability.
            </p>
          </div>
          <ObservedVsModelBadge kind="model" />
          <label className="inline-flex items-center gap-2 text-xs text-ink/70">
            <input
              type="checkbox"
              checked={showGrossOverlay}
              onChange={(e) => onToggleGrossOverlay(e.target.checked)}
              className="rounded border-ink/20"
            />
            Overlay Gross Unnetted EE
          </label>
        </div>
        <div className="mt-4 h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={profileChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
              <Tooltip content={<CcrChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area
                type="monotone"
                dataKey="pfePrimM"
                name={`PFE (${(analysis.summary.pfe_confidence * 100).toFixed(1)}%)`}
                stroke="#f43f5e"
                fill="#f43f5e"
                fillOpacity={0.14}
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="pfe95M"
                name="PFE (95%)"
                stroke="#fbbf24"
                strokeDasharray="4 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line type="monotone" dataKey="eeM" name="Expected Exposure EE(t)" stroke="#059669" strokeWidth={2.2} isAnimationActive={false} />
              <Line type="monotone" dataKey="effEeM" name="Effective EE(t)" stroke="#a855f7" strokeWidth={1.6} dot={false} isAnimationActive={false} />
              {showGrossOverlay && (
                <Line
                  type="monotone"
                  dataKey="grossEeM"
                  name="Gross Unnetted EE"
                  stroke="#94a3b8"
                  strokeDasharray="2 3"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              <Area
                type="monotone"
                dataKey="eneM"
                name="Expected Negative Exposure ENE(t)"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.12}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Exposure Mitigation &amp; WWR Waterfall ($M)</h3>
              <p className="text-[11px] text-ink/55">
                Gross CE → ISDA Netted CE → Post-CSA Replacement Cost → EPE → WWR-Adjusted EPE → Peak PFE
              </p>
            </div>
            <ObservedVsModelBadge kind="model" />
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={waterfallData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                <XAxis dataKey="stage" stroke="#94a3b8" fontSize={10} interval={0} angle={-18} textAnchor="end" height={48} />
                <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                <Tooltip content={<CcrChartTooltip />} />
                <Bar dataKey="valueM" name="Exposure ($M)" fill="#059669" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Counterparty Concentration &amp; Wrong-Way Uplift</h3>
            <span className="rounded-md bg-ink/[0.06] px-2 py-0.5 font-mono text-[10px] text-ink/70">
              HHI {analysis.summary.counterparty_hhi.toFixed(3)} · {hhiLabel(analysis.summary.counterparty_hhi)}
            </span>
          </div>
          <div className="space-y-2.5">
            {analysis.counterparties.map((cp) => (
              <div key={cp.counterparty_id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">{cp.counterparty_name}</span>
                  <span className="font-mono text-ink/75">
                    EPE {fmtPct(cp.epe_share, 1)} · WWR +{fmtPct(cp.wwr_uplift_pct, 1)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                  <div
                    className="h-full rounded-full bg-emerald-700/80 dark:bg-emerald-500/80"
                    style={{ width: `${Math.min(100, cp.epe_share * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {analysis.wwr_sensitivity_curve && analysis.wwr_sensitivity_curve.length > 0 && (
        <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Wrong-Way Risk Sensitivity Curve (EPE vs ρ ∈ [0, 0.7])</h3>
              <p className="text-[11px] text-ink/55">
                Analytical WWR-adjusted EPE ($M) across exposure–default correlation ρ using 1 + ρ × 0.45 × Φ⁻¹(0.95).
              </p>
            </div>
            <ObservedVsModelBadge kind="model" />
          </div>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={analysis.wwr_sensitivity_curve.map((p) => ({
                  label: `ρ = ${p.rho.toFixed(1)}`,
                  wwrEpeM: Number((p.wwr_epe / 1e6).toFixed(3)),
                  upliftPct: Number((p.uplift_pct * 100).toFixed(1)),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                <Tooltip content={<CcrChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="wwrEpeM"
                  name="WWR-Adjusted EPE"
                  stroke="#e11d48"
                  fill="#e11d48"
                  fillOpacity={0.14}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </>
  );
}
