'use client';

import { useMemo, useState } from 'react';
import { Check, SlidersHorizontal, Sparkles, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PlanTier } from '@/lib/useSubscriptionTier';

export interface CustomFeatureModule {
  id: string;
  label: string;
  description: string;
  monthlyInr: number;
  minEquivalentTier: Exclude<PlanTier, 'free'>;
}

export const CUSTOM_PRICING_MODULES: CustomFeatureModule[] = [
  {
    id: 'backtest_50',
    label: '50 Daily Backtests',
    description: 'Expand from 5/day Free limit to 50 historical simulations per day.',
    monthlyInr: 149,
    minEquivalentTier: 'plus',
  },
  {
    id: 'intraday_bars',
    label: 'Intraday Market Bars (1m / 5m / 15m)',
    description: 'Unlock sub-daily candlestick intervals across US & Indian equities.',
    monthlyInr: 149,
    minEquivalentTier: 'plus',
  },
  {
    id: 'multi_stock',
    label: 'Multi-Stock Portfolio & Comparison',
    description: 'Hold up to 25 assets in Portfolio Studio & compare multiple runs/symbols.',
    monthlyInr: 149,
    minEquivalentTier: 'plus',
  },
  {
    id: 'all_indicators',
    label: 'All 26 Technical Indicators',
    description: 'Unlock VWAP, Ichimoku, SuperTrend, ADX, MFI, StochRSI & more.',
    monthlyInr: 99,
    minEquivalentTier: 'plus',
  },
  {
    id: 'quant_risk',
    label: '250K Monte Carlo + HMM & GARCH',
    description: 'High-precision tail risk simulation with regime switching & GARCH.',
    monthlyInr: 249,
    minEquivalentTier: 'pro',
  },
  {
    id: 'optimization_lab',
    label: 'Parameter Sweeps & Walk-Forward (1,000 trials)',
    description: 'Run Bayesian optimization, overfitting DSR/PSR & Holdout Vault checks.',
    monthlyInr: 249,
    minEquivalentTier: 'pro',
  },
  {
    id: 'indian_brokers',
    label: 'Zerodha Kite & DhanHQ BYOK Execution',
    description: 'Route Indian NSE/F&O orders using your own broker API credentials.',
    monthlyInr: 299,
    minEquivalentTier: 'pro',
  },
  {
    id: 'live_broker_integration',
    label: 'Live Broker Account Integration (Groww)',
    description: 'Connect your live Groww account now (additional brokers coming in future updates; requires signed non-advisory & loss-liability agreement).',
    monthlyInr: 499,
    minEquivalentTier: 'pro',
  },
  {
    id: 'stock_price_alerts',
    label: 'Stock Watch & Price Alerts ("Notify Me")',
    description: 'Track stocks for instant price/move alerts (up to 2 on Plus, 10 on Pro, 25 on Institutional).',
    monthlyInr: 99,
    minEquivalentTier: 'plus',
  },
  {
    id: 'exports_pdf',
    label: 'PDF Tear Sheets & CSV Exports',
    description: 'Export institutional PDF tear sheets and full equity-curve CSVs.',
    monthlyInr: 99,
    minEquivalentTier: 'pro',
  },
  {
    id: 'institutional_risk',
    label: 'Institutional Risk Suite (Credit, CCR & Spread)',
    description: 'Credit Risk (PD/LGD/ECL), Counterparty PFE/WWR, and Credit Spread CS01.',
    monthlyInr: 499,
    minEquivalentTier: 'institutional',
  },
  {
    id: 'enterprise_suite',
    label: 'Enterprise Governance & Basel Reporting',
    description: 'RBAC, Maker-Checker approvals, EOD VaR batch, and Basel backtesting.',
    monthlyInr: 499,
    minEquivalentTier: 'institutional',
  },
];

export function CustomFeaturePricingBuilder({
  billingInterval,
  actionLoading,
  currentTier = 'free',
  onSelectPlan,
}: {
  billingInterval: 'monthly' | 'yearly' | 'annual' | 'month' | 'year';
  actionLoading: boolean;
  currentTier?: PlanTier;
  onSelectPlan: (tier: Exclude<PlanTier, 'free'>) => void;
}) {
  const isAnnual = billingInterval === 'year' || billingInterval === 'yearly' || billingInterval === 'annual';
  const [selectedIds, setSelectedIds] = useState<string[]>(['backtest_50', 'multi_stock']);

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const summary = useMemo(() => {
    const chosen = CUSTOM_PRICING_MODULES.filter((m) => selectedIds.includes(m.id));
    const rawMonthly = chosen.reduce((acc, m) => acc + m.monthlyInr, 0);
    const effectiveMonthly = isAnnual ? Math.round(rawMonthly * 0.83) : rawMonthly;
    const gst = Math.round(effectiveMonthly * 0.18);
    const needsInstitutional = chosen.some((m) => m.minEquivalentTier === 'institutional');
    const needsPro = chosen.some((m) => m.minEquivalentTier === 'pro');
    const recommendedTier: Exclude<PlanTier, 'free'> = needsInstitutional
      ? 'institutional'
      : needsPro || rawMonthly > 550
        ? 'pro'
        : 'plus';
    const recommendedLabel =
      recommendedTier === 'institutional'
        ? isAnnual
          ? 'Institutional Quant (₹79,990/yr)'
          : 'Institutional Quant (₹7,999/mo)'
        : recommendedTier === 'pro'
          ? isAnnual
            ? 'Pro Trader (₹11,990/yr)'
            : 'Pro Trader (₹1,199/mo)'
          : isAnnual
            ? 'Plus Trader (₹4,990/yr)'
            : 'Plus Trader (₹499/mo)';
    const tierRank: Record<PlanTier, number> = { free: 0, plus: 1, pro: 2, institutional: 3 };
    const alreadyCovered = tierRank[currentTier] >= tierRank[recommendedTier];
    return {
      chosen,
      rawMonthly,
      effectiveMonthly,
      gst,
      totalWithGst: effectiveMonthly + gst,
      recommendedTier,
      recommendedLabel,
      alreadyCovered,
    };
  }, [selectedIds, isAnnual, currentTier]);

  return (
    <section className="mt-10 rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-ink">
              Customize Your Plan · Pay Only for Selected Features
            </h2>
          </div>
          <p className="mt-1 text-xs text-ink/60">
            Start from the ₹0 Free Starter base and pick only the modules you need. We&apos;ll automatically compute modular pricing and compare against fixed bundles.
          </p>
        </div>
        <span className="rounded-full border border-emerald-900/30 bg-emerald-900/10 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-900 dark:text-emerald-400">
          {summary.chosen.length} {summary.chosen.length === 1 ? 'module' : 'modules'} selected
        </span>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {CUSTOM_PRICING_MODULES.map((mod) => {
          const active = selectedIds.includes(mod.id);
          const price = isAnnual ? Math.round(mod.monthlyInr * 0.8) : mod.monthlyInr;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => toggle(mod.id)}
              className={cn(
                'flex flex-col justify-between rounded-xl border p-3.5 text-left transition',
                active
                  ? 'border-emerald-900/60 bg-emerald-900/[0.06] shadow-sm'
                  : 'border-[#DDE5DF] dark:border-ink/15 bg-white/40 dark:bg-panel/60 hover:border-ink/25'
              )}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">{mod.label}</span>
                  <span
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                      active ? 'border-emerald-900 bg-emerald-900 text-white' : 'border-ink/25'
                    )}
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-4 text-ink/55">{mod.description}</p>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-ink/[0.08] pt-2 font-mono tabular-nums text-[11px]">
                <span className="text-ink/45 uppercase">{mod.minEquivalentTier}</span>
                <span className="font-semibold text-ink">₹{price}/mo</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DDE5DF] dark:border-ink/10 bg-white/60 dark:bg-panel/60 p-4">
        <div className="space-y-1">
          <p className="text-xs text-ink/60">
            Modular Estimate ({isAnnual ? 'Annual 17% off' : 'Monthly'}):{' '}
            <span className="font-mono text-lg font-bold tabular-nums text-ink">₹{summary.effectiveMonthly.toLocaleString('en-IN')}</span>
            <span className="text-xs text-ink/50">/mo</span>{' '}
            <span className="inline-block whitespace-nowrap text-[11px] text-ink/70">
              (+ ₹{summary.gst.toLocaleString('en-IN')} GST = ₹{summary.totalWithGst.toLocaleString('en-IN')}
              {isAnnual ? ` · ₹${(summary.totalWithGst * 12).toLocaleString('en-IN')}/yr` : ''})
            </span>
          </p>
          <p className="flex items-center gap-1.5 text-[11px] text-emerald-900 dark:text-emerald-400">
            <Sparkles className="h-3.5 w-3.5" />
            {summary.chosen.length === 0 ? (
              <span>Select at least 1 module to get a plan recommendation</span>
            ) : summary.alreadyCovered ? (
              <span>Already covered by your active <strong>{currentTier === 'institutional' ? 'Institutional Quant' : currentTier === 'pro' ? 'Pro Trader' : 'Plus Trader'}</strong> plan</span>
            ) : (
              <span>Best matching plan for your selection: <strong>{summary.recommendedLabel}</strong></span>
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={actionLoading || summary.chosen.length === 0 || summary.alreadyCovered}
          onClick={() => onSelectPlan(summary.recommendedTier)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900/90 transition disabled:border disabled:border-[#DDE5DF] dark:disabled:border-ink/15 disabled:bg-ink/10 disabled:text-ink/70"
        >
          <Zap className="h-3.5 w-3.5" />
          {summary.chosen.length === 0
            ? 'Select Modules'
            : summary.alreadyCovered
              ? 'Current Plan Covers Selection'
              : `Activate ${summary.recommendedTier === 'institutional' ? 'Institutional Quant' : summary.recommendedTier === 'pro' ? 'Pro Trader' : 'Plus Trader'} for Selection`}
        </button>
      </div>
    </section>
  );
}
