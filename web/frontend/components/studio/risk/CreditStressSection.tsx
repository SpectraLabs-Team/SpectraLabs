'use client';

import type { ReactNode } from 'react';
import { Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmtPct, fmtUsd } from './InstitutionalRiskShared';
import type { CreditStressResult, FacilityCreditResult } from '@/lib/creditRisk';

interface StressChartRow {
  name: string;
  baselineM: number;
  stressedM: number;
}

interface CreditStressSectionProps {
  customPdMult: number;
  onCustomPdMultChange: (value: number) => void;
  customPdAddonBps: number;
  onCustomPdAddonBpsChange: (value: number) => void;
  customLgdAddonPct: number;
  onCustomLgdAddonPctChange: (value: number) => void;
  customStressSector: string;
  onCustomStressSectorChange: (value: string) => void;
  sectors: string[];
  onRunCustomStress: () => void;
  whatIfPdBps: number;
  onWhatIfPdBpsChange: (value: number) => void;
  whatIfLgdPct: number;
  onWhatIfLgdPctChange: (value: number) => void;
  facilities: FacilityCreditResult[];
  totalEcl12m: number;
  totalUlVasicek: number;
  stressChartData: StressChartRow[];
  stressScenarios: CreditStressResult[];
  tooltipNode: ReactNode;
}

export function CreditStressSection({
  customPdMult,
  onCustomPdMultChange,
  customPdAddonBps,
  onCustomPdAddonBpsChange,
  customLgdAddonPct,
  onCustomLgdAddonPctChange,
  customStressSector,
  onCustomStressSectorChange,
  sectors,
  onRunCustomStress,
  whatIfPdBps,
  onWhatIfPdBpsChange,
  whatIfLgdPct,
  onWhatIfLgdPctChange,
  facilities,
  totalEcl12m,
  totalUlVasicek,
  stressChartData,
  stressScenarios,
  tooltipNode,
}: CreditStressSectionProps) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Custom Credit Stress Scenario</h3>
            <p className="text-[11px] text-ink/55">
              Apply multiplicative PD scaling, additive PD bps floor shift, and LGD collateral compression.
            </p>
          </div>
          <button
            type="button"
            onClick={onRunCustomStress}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-700"
          >
            <Flame className="h-3.5 w-3.5" />
            Run Custom Shock
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <label className="text-xs text-ink/70">
            PD Multiplier (x)
            <input
              type="number"
              min="0.5"
              max="10"
              step="0.1"
              value={customPdMult}
              onChange={(e) => onCustomPdMultChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            />
          </label>
          <label className="text-xs text-ink/70">
            PD Add-On (bps)
            <input
              type="number"
              min="0"
              max="2000"
              step="25"
              value={customPdAddonBps}
              onChange={(e) => onCustomPdAddonBpsChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            />
          </label>
          <label className="text-xs text-ink/70">
            LGD Add-On (pct pts)
            <input
              type="number"
              min="0"
              max="60"
              step="1"
              value={customLgdAddonPct}
              onChange={(e) => onCustomLgdAddonPctChange(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            />
          </label>
          <label className="text-xs text-ink/70">
            Target Sector
            <select
              value={customStressSector}
              onChange={(e) => onCustomStressSectorChange(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
            >
              <option value="ALL">Entire Portfolio</option>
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
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-ink">Baseline vs Stressed 12-Month ECL ($M)</h3>
                {tooltipNode}
              </div>
              <p className="text-[11px] text-ink/55">
                Simulates recessions (PD shocks + recovery haircuts) to show how expected losses jump under stress.
              </p>
            </div>
          </div>
          <div className="mt-3 grid gap-3 rounded-xl border border-ink/10 bg-surface/60 p-3 sm:grid-cols-2">
            <label className="block text-[11px] text-ink/75">
              <span className="flex justify-between font-medium">
                <span>What-If PD Shock</span>
                <span className="font-mono text-ink">+{whatIfPdBps} bps</span>
              </span>
              <input
                type="range"
                min={0}
                max={500}
                step={25}
                value={whatIfPdBps}
                onChange={(e) => onWhatIfPdBpsChange(Number(e.target.value))}
                className="mt-1 w-full accent-emerald-900 dark:accent-emerald-500"
              />
            </label>
            <label className="block text-[11px] text-ink/75">
              <span className="flex justify-between font-medium">
                <span>What-If LGD Haircut</span>
                <span className="font-mono text-ink">+{whatIfLgdPct}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={30}
                step={5}
                value={whatIfLgdPct}
                onChange={(e) => onWhatIfLgdPctChange(Number(e.target.value))}
                className="mt-1 w-full accent-emerald-900 dark:accent-emerald-500"
              />
            </label>
            {(whatIfPdBps > 0 || whatIfLgdPct > 0) && (() => {
              const whatIfEcl = facilities.reduce((acc, f) => {
                const pd = Math.min(1, f.pd_12m + whatIfPdBps / 10_000);
                const lgd = Math.min(1, f.lgd + whatIfLgdPct / 100);
                return acc + f.ead * pd * lgd;
              }, 0);
              const scale = totalEcl12m > 0 ? whatIfEcl / totalEcl12m : 1;
              const estUl = totalUlVasicek * scale;
              return (
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-xs">
                  <span className="text-ink/70">Live What-If Impact:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                      12M ECL: {fmtUsd(whatIfEcl, true)} · Est. UL: {fmtUsd(estUl, true)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onWhatIfPdBpsChange(0);
                        onWhatIfLgdPctChange(0);
                      }}
                      className="shrink-0 whitespace-nowrap rounded border border-ink/15 bg-surface px-2 py-0.5 text-[11px] text-ink/70 hover:bg-ink/5 hover:text-ink"
                    >
                      Reset Sliders
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stressChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={11} unit="M" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="baselineM" name="Baseline 12M ECL ($M)" fill="#064e3b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="stressedM" name="Stressed 12M ECL ($M)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-2.5">
          {stressScenarios.map((s) => (
            <div
              key={s.scenario.id}
              className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-ink">{s.scenario.name}</h4>
                  <p className="mt-0.5 text-[11px] text-ink/55">{s.scenario.description}</p>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-700 dark:text-rose-300">
                  +{fmtPct(s.ecl_12m_pct_change, 1)} ECL
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px]">
                <div>
                  <span className="block text-[10px] text-ink/45">Stressed 12M ECL</span>
                  <span className="font-semibold text-ink">{fmtUsd(s.stressed_ecl_12m, true)}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-ink/45">Stressed Lifetime ECL</span>
                  <span className="font-semibold text-ink">{fmtUsd(s.stressed_ecl_lifetime, true)}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-ink/45">Stressed Credit VaR</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">{fmtUsd(s.stressed_credit_var, true)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
