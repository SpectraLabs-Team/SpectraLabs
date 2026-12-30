'use client';

import { Flame } from 'lucide-react';
import type { CounterpartyRiskAnalysis } from '@/lib/counterpartyRisk';
import { fmtPct, fmtUsd } from './risk/InstitutionalRiskShared';

interface CounterpartyStressPanelProps {
  analysis: CounterpartyRiskAnalysis;
  whatIfVolPct: number;
  onWhatIfVolPctChange: (v: number) => void;
  whatIfHaircutPct: number;
  onWhatIfHaircutPctChange: (v: number) => void;
  volMult: number;
  onVolMultChange: (v: number) => void;
  collHaircutPct: number;
  onCollHaircutPctChange: (v: number) => void;
  mporAddon: number;
  onMporAddonChange: (v: number) => void;
  wwrAddon: number;
  onWwrAddonChange: (v: number) => void;
  onRunCustomStress: () => void;
}

export function CounterpartyStressPanel({
  analysis,
  whatIfVolPct,
  onWhatIfVolPctChange,
  whatIfHaircutPct,
  onWhatIfHaircutPctChange,
  volMult,
  onVolMultChange,
  collHaircutPct,
  onCollHaircutPctChange,
  mporAddon,
  onMporAddonChange,
  wwrAddon,
  onWwrAddonChange,
  onRunCustomStress,
}: CounterpartyStressPanelProps) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-ink">Live What-If Volatility &amp; Collateral Haircut</h3>
          <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200">
            Approx. Linear Sensitivity
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-ink/55">
          Quick client-side sensitivity preview (illustrative linear proxy). Use &ldquo;Run Custom CCR Stress&rdquo; below for full backend Monte Carlo simulation.
        </p>
        <div className="mt-3 grid gap-3 rounded-xl border border-ink/10 bg-zinc-50 p-3 sm:grid-cols-2 dark:bg-zinc-800/50">
          <label className="block text-[11px] text-ink/75">
            <span className="flex justify-between font-medium">
              <span>Volatility Shock</span>
              <span className="font-mono text-ink">+{whatIfVolPct}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={whatIfVolPct}
              onChange={(e) => onWhatIfVolPctChange(Number(e.target.value))}
              className="mt-1 w-full accent-emerald-700"
            />
          </label>
          <label className="block text-[11px] text-ink/75">
            <span className="flex justify-between font-medium">
              <span>CSA Collateral Haircut</span>
              <span className="font-mono text-ink">+{whatIfHaircutPct}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={50}
              step={5}
              value={whatIfHaircutPct}
              onChange={(e) => onWhatIfHaircutPctChange(Number(e.target.value))}
              className="mt-1 w-full accent-emerald-700"
            />
          </label>
          {(whatIfVolPct > 0 || whatIfHaircutPct > 0) &&
            (() => {
              const volFactor = 1 + whatIfVolPct / 100;
              const haircutAdd = analysis.summary.total_posted_collateral * (whatIfHaircutPct / 100);
              const estPfe = analysis.summary.aggregate_peak_pfe * volFactor + haircutAdd;
              const estEpe = analysis.summary.aggregate_epe * (1 + whatIfVolPct / 200) + haircutAdd * 0.5;
              const baseCvaValues = analysis.counterparties
                .map((cp) => cp.estimated_cva)
                .filter((v): v is number => v !== null && Number.isFinite(v));
              const baseCvaTotal = baseCvaValues.length > 0 ? baseCvaValues.reduce((a, b) => a + b, 0) : null;
              const estCva =
                baseCvaTotal !== null && analysis.summary.aggregate_epe > 0
                  ? baseCvaTotal * (estEpe / analysis.summary.aggregate_epe)
                  : null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-xs sm:col-span-2">
                  <span className="text-ink/70">Live What-If Impact:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                      Est. Peak PFE: {fmtUsd(estPfe, true)} · Est. EPE: {fmtUsd(estEpe, true)} · Est. CVA (PD/LGD):{' '}
                      {estCva !== null ? fmtUsd(estCva, true) : 'N/A'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onWhatIfVolPctChange(0);
                        onWhatIfHaircutPctChange(0);
                      }}
                      className="rounded border border-ink/15 bg-white px-2 py-0.5 text-[11px] text-ink/70 hover:bg-ink/5 hover:text-ink dark:bg-zinc-900"
                    >
                      Reset Sliders
                    </button>
                  </div>
                </div>
              );
            })()}
        </div>
      </div>

      <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Custom Counterparty Margin &amp; Volatility Stress</h3>
            <p className="text-[11px] text-ink/55">
              Simulate OTC volatility spikes, collateral haircuts, MPOR margin call delays, and Wrong-Way Risk contagion.
            </p>
          </div>
          <button
            type="button"
            onClick={onRunCustomStress}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50 dark:bg-emerald-700"
          >
            <Flame className="h-3.5 w-3.5" />
            Run Custom CCR Stress
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="text-xs text-ink/70">
            Volatility Multiplier
            <input
              type="number"
              min="0.5"
              max="5"
              step="0.1"
              value={volMult}
              onChange={(e) => onVolMultChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
            />
          </label>
          <label className="text-xs text-ink/70">
            Collateral Haircut (%)
            <input
              type="number"
              min="0"
              max="90"
              step="5"
              value={collHaircutPct}
              onChange={(e) => onCollHaircutPctChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
            />
          </label>
          <label className="text-xs text-ink/70">
            MPOR Add-on (Days)
            <input
              type="number"
              min="0"
              max="30"
              step="1"
              value={mporAddon}
              onChange={(e) => onMporAddonChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
            />
          </label>
          <label className="text-xs text-ink/70">
            WWR ρ Add-on
            <input
              type="number"
              min="0"
              max="0.8"
              step="0.05"
              value={wwrAddon}
              onChange={(e) => onWwrAddonChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
            />
          </label>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {analysis.stress_scenarios.map((s) => (
          <div key={s.scenario.id} className="rounded-xl border border-ink/[0.08] bg-white p-4 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink">{s.scenario.name}</h4>
              <span className="shrink-0 whitespace-nowrap rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-700 dark:text-rose-300">
                +{fmtPct(s.epe_pct_change, 1)} EPE
              </span>
            </div>
            <p className="mt-1 text-[11px] text-ink/55">{s.scenario.description}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div>
                <span className="block text-[10px] text-ink/55">Stressed RC</span>
                <span className="font-semibold text-ink">{fmtUsd(s.stressed_rc, true)}</span>
              </div>
              <div>
                <span className="block text-[10px] text-ink/55">Stressed Peak PFE</span>
                <span className="font-semibold text-rose-700 dark:text-rose-300">{fmtUsd(s.stressed_peak_pfe, true)}</span>
              </div>
              <div>
                <span className="block text-[10px] text-ink/55">Stressed EPE</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">{fmtUsd(s.stressed_epe, true)}</span>
              </div>
              <div>
                <span className="block text-[10px] text-ink/55">WWR-Adj. EPE</span>
                <span className="font-semibold text-amber-700 dark:text-amber-300">{fmtUsd(s.stressed_wwr_epe, true)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
