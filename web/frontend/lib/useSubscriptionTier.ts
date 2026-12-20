'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '@/lib/auth';
import type { PlanTier } from './billing';

export type { PlanTier };

export const TIER_WEIGHTS: Record<PlanTier, number> = {
  free: 0,
  plus: 1,
  pro: 2,
  institutional: 3,
};

export function isTierAtLeast(current: PlanTier, required: PlanTier): boolean {
  return (TIER_WEIGHTS[current] ?? 0) >= (TIER_WEIGHTS[required] ?? 0);
}

export interface TierComputationLimits {
  dailyBacktests: number;
  maxMonteCarloPaths: number;
  maxOptimizationTrials: number;
  maxPortfolioAssets: number;
  intradayBarsAllowed: boolean;
  customFormulasAllowed: number;
  liveWatchlistTickers: number;
  factorAttributionAllowed: boolean;
  concurrentSlots: number;
  maxSymbolComparison: number;
  csvUploadAllowed: boolean;
  liveFeedsAllowed: boolean;
  exportCsvAllowed: boolean;
  exportPdfAllowed: boolean;
  maxCompareRuns: number;
  indianBrokersAllowed: boolean;
  gapAnalysisAllowed: boolean;
  liveBrokerAllowed: boolean;
  maxTrackedAlertStocks: number;
}

export const TIER_LIMITS: Record<PlanTier, TierComputationLimits> = {
  free: {
    dailyBacktests: 5,
    maxMonteCarloPaths: 1_000,
    maxOptimizationTrials: 10,
    maxPortfolioAssets: 1,
    intradayBarsAllowed: false,
    customFormulasAllowed: 0,
    liveWatchlistTickers: 3,
    factorAttributionAllowed: false,
    concurrentSlots: 1,
    maxSymbolComparison: 0,
    csvUploadAllowed: false,
    liveFeedsAllowed: true,
    exportCsvAllowed: false,
    exportPdfAllowed: false,
    maxCompareRuns: 0,
    indianBrokersAllowed: true,
    gapAnalysisAllowed: true,
    liveBrokerAllowed: false,
    maxTrackedAlertStocks: 0,
  },
  plus: {
    dailyBacktests: 50,
    maxMonteCarloPaths: 25_000,
    maxOptimizationTrials: 100,
    maxPortfolioAssets: 5,
    intradayBarsAllowed: true,
    customFormulasAllowed: 10,
    liveWatchlistTickers: 10,
    factorAttributionAllowed: true,
    concurrentSlots: 2,
    maxSymbolComparison: 2,
    csvUploadAllowed: true,
    liveFeedsAllowed: true,
    exportCsvAllowed: true,
    exportPdfAllowed: false,
    maxCompareRuns: 2,
    indianBrokersAllowed: true,
    gapAnalysisAllowed: true,
    liveBrokerAllowed: false,
    maxTrackedAlertStocks: 2,
  },
  pro: {
    dailyBacktests: Infinity,
    maxMonteCarloPaths: 250_000,
    maxOptimizationTrials: 1_000,
    maxPortfolioAssets: 25,
    intradayBarsAllowed: true,
    customFormulasAllowed: Infinity,
    liveWatchlistTickers: Infinity,
    factorAttributionAllowed: true,
    concurrentSlots: 5,
    maxSymbolComparison: 5,
    csvUploadAllowed: true,
    liveFeedsAllowed: true,
    exportCsvAllowed: true,
    exportPdfAllowed: true,
    maxCompareRuns: 5,
    indianBrokersAllowed: true,
    gapAnalysisAllowed: true,
    liveBrokerAllowed: true,
    maxTrackedAlertStocks: 2,
  },
  institutional: {
    dailyBacktests: Infinity,
    maxMonteCarloPaths: 1_000_000,
    maxOptimizationTrials: Infinity,
    maxPortfolioAssets: Infinity,
    intradayBarsAllowed: true,
    customFormulasAllowed: Infinity,
    liveWatchlistTickers: Infinity,
    factorAttributionAllowed: true,
    concurrentSlots: 20,
    maxSymbolComparison: Infinity,
    csvUploadAllowed: true,
    liveFeedsAllowed: true,
    exportCsvAllowed: true,
    exportPdfAllowed: true,
    maxCompareRuns: Infinity,
    indianBrokersAllowed: true,
    gapAnalysisAllowed: true,
    liveBrokerAllowed: true,
    maxTrackedAlertStocks: 25,
  },
};

export const TAB_TIER_REQUIREMENTS: Record<string, PlanTier> = {
  overview: 'free',
  screener: 'free',
  strategies: 'free',
  backtests: 'free',
  data: 'free',
  settings: 'free',
  research: 'plus',
  risk: 'plus',
  paper: 'plus',
  'risk-center': 'pro',
  alpha: 'pro',
  optimization: 'pro',
  portfolio: 'institutional',
  registry: 'institutional',
  benchmark: 'institutional',
};

export const TIER_META: Record<PlanTier, { label: string; short: string; price: string; badgeClass: string }> = {
  free: {
    label: 'Free Starter',
    short: 'Free',
    price: '₹0/mo',
    badgeClass: 'border-ink/15 bg-ink/5 text-ink/60',
  },
  plus: {
    label: 'Plus Trader',
    short: 'Plus',
    price: '₹499/mo',
    badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-400',
  },
  pro: {
    label: 'Pro Quant',
    short: 'Pro',
    price: '₹1,199/mo',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  },
  institutional: {
    label: 'Institutional / PMS',
    short: 'Inst',
    price: '₹7,999/mo',
    badgeClass: 'border-purple-500/30 bg-purple-500/10 text-purple-400',
  },
};

interface SubscriptionCacheState {
  tier: PlanTier;
  isTrial: boolean;
  trialEligible: boolean;
  trialEndsAt: string | null;
  loading: boolean;
  lastFetchedAt: number | null;
}

let cachedState: SubscriptionCacheState = {
  tier: 'free',
  isTrial: false,
  trialEligible: true,
  trialEndsAt: null,
  loading: true,
  lastFetchedAt: null,
};

const listeners = new Set<() => void>();
let inFlightFetch = false;

function emitChange() {
  listeners.forEach((l) => l());
}

export async function fetchCurrentSubscriptionTier(force = false): Promise<PlanTier> {
  const now = Date.now();
  if (!force && cachedState.lastFetchedAt && now - cachedState.lastFetchedAt < 30_000) {
    return cachedState.tier;
  }
  if (inFlightFetch) {
    return cachedState.tier;
  }

  inFlightFetch = true;
  try {
    const res = await fetch('/api/engine/api/v1/billing/subscription', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      const rawTier = (data?.plan_tier || 'free').toLowerCase() as PlanTier;
      const validTier: PlanTier = (rawTier in TIER_WEIGHTS) ? rawTier : 'free';
      cachedState = {
        tier: validTier,
        isTrial: Boolean(data?.is_trial),
        trialEligible: data?.trial_eligible ?? validTier === 'free',
        trialEndsAt: data?.is_trial ? (data?.current_period_end ?? null) : null,
        loading: false,
        lastFetchedAt: Date.now(),
      };
      emitChange();
      return validTier;
    }
  } catch {
    // Keep cached or fallback to free
  } finally {
    inFlightFetch = false;
    if (cachedState.loading) {
      cachedState = { ...cachedState, loading: false, lastFetchedAt: Date.now() };
      emitChange();
    }
  }
  return cachedState.tier;
}

export async function startFreeTrial(planTier: 'plus' | 'pro' = 'pro'): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/engine/api/v1/billing/subscription/trial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan_tier: planTier }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data?.message || data?.error || 'Could not start free trial.' };
    }
    await fetchCurrentSubscriptionTier(true);
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error starting free trial.' };
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): SubscriptionCacheState {
  return cachedState;
}

const SERVER_SNAPSHOT: SubscriptionCacheState = {
  tier: 'free',
  isTrial: false,
  trialEligible: true,
  trialEndsAt: null,
  loading: false,
  lastFetchedAt: null,
};

export function useSubscriptionTier() {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => SERVER_SNAPSHOT);

  useEffect(() => {
    if (!cachedState.lastFetchedAt) {
      fetchCurrentSubscriptionTier();
    }
  }, []);

  const refresh = useCallback(async () => {
    return fetchCurrentSubscriptionTier(true);
  }, []);

  const { user } = useAuth();
  const currentTier: PlanTier = user?.role === 'admin' ? 'institutional' : state.tier;
  const limits = TIER_LIMITS[currentTier];

  return {
    tier: currentTier,
    isTrial: state.isTrial,
    trialEligible: state.trialEligible,
    trialEndsAt: state.trialEndsAt,
    loading: state.loading,
    isFree: currentTier === 'free',
    isPlusOrHigher: isTierAtLeast(currentTier, 'plus'),
    isProOrHigher: isTierAtLeast(currentTier, 'pro'),
    isInstitutional: currentTier === 'institutional',
    isTierAllowed: (requiredTier: PlanTier) => isTierAtLeast(currentTier, requiredTier),
    limits,
    refresh,
  };
}
