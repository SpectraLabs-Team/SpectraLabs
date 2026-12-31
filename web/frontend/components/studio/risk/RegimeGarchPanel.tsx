'use client';

import { Sparkles } from 'lucide-react';
import type { GarchResult, RegimeResult } from '@/lib/api';
import { cn } from '@/lib/utils';
import { GlassCard } from '@/components/ui/primitives';
import { InfoTip } from '@/components/ui/MetricInfo';
import { HmmRegimeView, type RegimeModel } from './HmmRegimeView';
import { GarchForecastView, type GarchModel } from './GarchForecastView';

export type { RegimeModel, GarchModel };

interface RegimeGarchPanelProps {
  currentTier: string;
  activeTab: 'regimes' | 'garch';
  onTabChange: (tab: 'regimes' | 'garch') => void;
  regimeModel: RegimeModel;
  onRegimeModelChange: (model: RegimeModel) => void;
  regimeLoading: boolean;
  regimeData: RegimeResult | null;
  onRunRegimeAnalysis: () => void;
  garchModel: GarchModel;
  onGarchModelChange: (model: GarchModel) => void;
  garchLoading: boolean;
  garchData: GarchResult | null;
  onRunGarchForecast: () => void;
}

export function RegimeGarchPanel({
  currentTier,
  activeTab,
  onTabChange,
  regimeModel,
  onRegimeModelChange,
  regimeLoading,
  regimeData,
  onRunRegimeAnalysis,
  garchModel,
  onGarchModelChange,
  garchLoading,
  garchData,
  onRunGarchForecast,
}: RegimeGarchPanelProps) {
  return (
    <GlassCard as="section" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
      {currentTier === 'free' && (
        <div className="mb-4 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" />
              Advanced Quant Feature: Hidden Markov Models &amp; GARCH Volatility
            </p>
            <p className="text-ink/70 mt-0.5 leading-relaxed">
              Dynamic regime switching (Bull, Neutral, Crisis) and conditional volatility dynamics are included in Plus Trader (₹499/mo) and Pro Trader plans.
            </p>
          </div>
          <a
            href="/settings/billing"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Upgrade to Plus (₹499)</span>
          </a>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <span>Regime-Aware Risk &amp; Dynamic Volatility</span>
            <InfoTip metric="macro_regime_hmm" />
          </h2>
          <p className="mt-0.5 text-xs text-ink/50">
            Hidden Markov regime detection, regime-conditional VaR, and GARCH conditional volatility forecasting
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-ink/[0.08] bg-ink/[0.03] p-1 text-xs">
          <button
            type="button"
            onClick={() => onTabChange('regimes')}
            className={cn(
              'rounded px-3 py-1 font-medium transition',
              activeTab === 'regimes' ? 'bg-emerald-900 font-semibold text-white shadow-sm dark:bg-emerald-700' : 'text-ink/60 hover:text-ink',
            )}
          >
            Market Regimes (HMM)
          </button>
          <button
            type="button"
            onClick={() => onTabChange('garch')}
            className={cn(
              'rounded px-3 py-1 font-medium transition',
              activeTab === 'garch' ? 'bg-emerald-900 font-semibold text-white shadow-sm dark:bg-emerald-700' : 'text-ink/60 hover:text-ink',
            )}
          >
            Volatility Dynamics (GARCH)
          </button>
        </div>
      </div>

      {activeTab === 'regimes' && (
        <HmmRegimeView
          regimeModel={regimeModel}
          onRegimeModelChange={onRegimeModelChange}
          regimeLoading={regimeLoading}
          regimeData={regimeData}
          onRunRegimeAnalysis={onRunRegimeAnalysis}
        />
      )}

      {activeTab === 'garch' && (
        <GarchForecastView
          garchModel={garchModel}
          onGarchModelChange={onGarchModelChange}
          garchLoading={garchLoading}
          garchData={garchData}
          onRunGarchForecast={onRunGarchForecast}
        />
      )}
    </GlassCard>
  );
}
