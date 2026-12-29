'use client';

import { useEffect, useMemo, useState } from 'react';
import { Briefcase, ShieldAlert } from 'lucide-react';
import { GlassCard, Badge } from '@/components/ui/primitives';
import { TierGate } from '@/components/ui/TierGate';
import {
  checkIpsMandateDrift,
  computeHniFeeBreakdown,
  estimateIndianCapitalGainsTax,
} from '@/lib/hniPortfolio';

const inr = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

export function HniPortfolioPanel({ portfolioValueUsd }: { portfolioValueUsd: number }) {
  const [fxRate, setFxRate] = useState(85);
  const [aumInr, setAumInr] = useState(Math.max(5_000_000, Math.round(portfolioValueUsd * 85)));

  useEffect(() => {
    let cancelled = false;
    fetch('https://api.frankfurter.app/latest?from=USD&to=INR')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { rates?: { INR?: number } } | null) => {
        const live = data?.rates?.INR;
        if (!cancelled && typeof live === 'number' && Number.isFinite(live) && live > 0) {
          const rounded = Number(live.toFixed(2));
          setFxRate(rounded);
          setAumInr(Math.max(5_000_000, Math.round(portfolioValueUsd * rounded)));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [portfolioValueUsd]);
  const [grossReturnPct, setGrossReturnPct] = useState(18);
  const [managementFeePct, setManagementFeePct] = useState(1.5);
  const [hurdleRatePct, setHurdleRatePct] = useState(10);
  const [performanceFeePct, setPerformanceFeePct] = useState(15);
  const [stcgGainInr, setStcgGainInr] = useState(250_000);
  const [ltcgGainInr, setLtcgGainInr] = useState(600_000);
  const [targetEquityPct, setTargetEquityPct] = useState(70);
  const [currentEquityPct, setCurrentEquityPct] = useState(78);
  const [maxDriftPct, setMaxDriftPct] = useState(5);

  const fees = useMemo(
    () =>
      computeHniFeeBreakdown({
        aumInr,
        grossReturnPct,
        managementFeePct,
        hurdleRatePct,
        performanceFeePct,
        highWaterMarkInr: aumInr,
      }),
    [aumInr, grossReturnPct, managementFeePct, hurdleRatePct, performanceFeePct],
  );

  const tax = useMemo(
    () => estimateIndianCapitalGainsTax({ stcgGainInr, ltcgGainInr }),
    [stcgGainInr, ltcgGainInr],
  );

  const ips = useMemo(
    () => checkIpsMandateDrift({ currentEquityPct, targetEquityPct, maxDriftPct }),
    [currentEquityPct, targetEquityPct, maxDriftPct],
  );

  return (
    <TierGate
      requiredTier="institutional"
      featureName="HNI Wealth & PMS Mandate Management"
      description="High-water mark PMS fee modeling, Indian STCG/LTCG tax-lot impact estimation, and client IPS mandate drift monitoring."
    >
      <GlassCard as="section" className="space-y-4 !bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-ink">HNI &amp; PMS Client Mandate Suite</h3>
            <span className="rounded-full bg-emerald-900 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">Institutional</span>
          </div>
          <span className="text-[11px] text-ink/50">
            High-Water Mark Fee Engine · STCG/LTCG Tax Estimator · IPS Drift Guard
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* 1. PMS Fee & HWM */}
          <div className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 p-3.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/60">
              PMS Fee &amp; Hurdle (HWM)
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="flex items-center justify-between gap-2 text-[10.5px] text-ink/55" title="Auto-converted from USD portfolio value using the editable USD/INR rate">
                  <span>AUM (₹)</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[9.5px] text-ink/45">
                    USD/INR
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={fxRate}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (Number.isFinite(next) && next > 0) {
                          setFxRate(next);
                          setAumInr(Math.max(5_000_000, Math.round(portfolioValueUsd * next)));
                        }
                      }}
                      className="w-12 rounded border border-ink/10 bg-white px-1 py-0.5 text-right font-mono text-[9.5px] text-ink dark:bg-zinc-900"
                      aria-label="USD to INR FX rate"
                    />
                  </span>
                </span>
                <input
                  type="number"
                  className="input py-1 text-xs"
                  value={aumInr}
                  onChange={(e) => setAumInr(Number(e.target.value) || 0)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Gross Return %</span>
                <input
                  type="number"
                  step="0.5"
                  className="input py-1 text-xs"
                  value={grossReturnPct}
                  onChange={(e) => setGrossReturnPct(Number(e.target.value) || 0)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Mgmt Fee %</span>
                <input
                  type="number"
                  step="0.1"
                  className="input py-1 text-xs"
                  value={managementFeePct}
                  onChange={(e) => setManagementFeePct(Number(e.target.value) || 0)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Hurdle / Perf %</span>
                <div className="flex gap-1">
                  <input
                    type="number"
                    step="0.5"
                    aria-label="Hurdle rate percent"
                    className="input w-1/2 py-1 text-xs"
                    value={hurdleRatePct}
                    onChange={(e) => setHurdleRatePct(Number(e.target.value) || 0)}
                  />
                  <input
                    type="number"
                    step="1"
                    aria-label="Performance fee percent"
                    className="input w-1/2 py-1 text-xs"
                    value={performanceFeePct}
                    onChange={(e) => setPerformanceFeePct(Number(e.target.value) || 0)}
                  />
                </div>
              </label>
            </div>
            <dl className="space-y-1 border-t border-ink/[0.06] pt-2 text-[11.5px]">
              <div className="flex justify-between">
                <dt className="text-ink/55">Mgmt + Perf Fee</dt>
                <dd className="num font-medium text-ink">{inr(fees.totalFeeInr)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink/55">Net Client Return</dt>
                <dd className="num font-semibold text-profit">{fees.netReturnPct.toFixed(2)}%</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink/55">New HWM</dt>
                <dd className="num text-ink/80">{inr(fees.newHighWaterMarkInr)}</dd>
              </div>
            </dl>
          </div>

          {/* 2. Indian STCG/LTCG Tax-Lot Estimator */}
          <div className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 p-3.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/60">
              STCG / LTCG Tax-Lot Impact
            </h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Realized STCG (₹)</span>
                <input
                  type="number"
                  className="input py-1 text-xs"
                  value={stcgGainInr}
                  onChange={(e) => setStcgGainInr(Number(e.target.value) || 0)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Realized LTCG (₹)</span>
                <input
                  type="number"
                  className="input py-1 text-xs"
                  value={ltcgGainInr}
                  onChange={(e) => setLtcgGainInr(Number(e.target.value) || 0)}
                />
              </label>
            </div>
            <dl className="space-y-1 border-t border-ink/[0.06] pt-2 text-[11.5px]">
              <div className="flex justify-between">
                <dt className="text-ink/55">STCG Tax (20%)</dt>
                <dd className="num text-ink">{inr(tax.stcgTaxInr)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink/55">LTCG Tax (12.5% &gt; ₹1.25L)</dt>
                <dd className="num text-ink">{inr(tax.ltcgTaxInr)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink/55">Total Tax (incl. 4% Cess)</dt>
                <dd className="num font-semibold text-loss">{inr(tax.totalTaxInr)}</dd>
              </div>
            </dl>
          </div>

          {/* 3. IPS Mandate Drift */}
          <div className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 p-3.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/60">
              Client IPS Mandate Drift
            </h4>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Target Eq %</span>
                <input
                  type="number"
                  className="input py-1 text-xs"
                  value={targetEquityPct}
                  onChange={(e) => setTargetEquityPct(Number(e.target.value) || 0)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Actual Eq %</span>
                <input
                  type="number"
                  className="input py-1 text-xs"
                  value={currentEquityPct}
                  onChange={(e) => setCurrentEquityPct(Number(e.target.value) || 0)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink/55">Max Drift %</span>
                <input
                  type="number"
                  className="input py-1 text-xs"
                  value={maxDriftPct}
                  onChange={(e) => setMaxDriftPct(Number(e.target.value) || 0)}
                />
              </label>
            </div>
            <div className="flex items-center justify-between border-t border-ink/[0.06] pt-2 text-[11.5px]">
              <span className="text-ink/55">Current Drift: {ips.driftPct.toFixed(1)}%</span>
              {ips.breached ? (
                <span className="inline-flex items-center gap-1 rounded bg-loss/15 px-2 py-0.5 font-medium text-loss">
                  <ShieldAlert className="h-3 w-3" /> Rebalance Required
                </span>
              ) : (
                <span className="rounded bg-profit/15 px-2 py-0.5 font-medium text-profit">
                  Within Mandate
                </span>
              )}
            </div>
          </div>
        </div>
      </GlassCard>
    </TierGate>
  );
}
