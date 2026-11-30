'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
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
  intradayBarsAllowed: boolean;
  customFormulasAllowed: number;
  liveWatchlistTickers: number;
  factorAttributionAllowed: boolean;
  concurrentSlots: number;
}

export const TIER_LIMITS: Record<PlanTier, TierComputationLimits> = {
  free: {
    dailyBacktests: 5,
    maxMonteCarloPaths: 50_000,
    intradayBarsAllowed: false,
    customFormulasAllowed: 0,
    liveWatchlistTickers: 0,
    factorAttributionAllowed: false,
    concurrentSlots: 1,
  },
  plus: {
    dailyBacktests: 50,
    maxMonteCarloPaths: 250_000,
    intradayBarsAllowed: true,
    customFormulasAllowed: 10,
    liveWatchlistTickers: 10,
    factorAttributionAllowed: true,
    concurrentSlots: 2,
  },
  pro: {
    dailyBacktests: Infinity,
    maxMonteCarloPaths: 1_000_000,
    intradayBarsAllowed: true,
    customFormulasAllowed: Infinity,
    liveWatchlistTickers: Infinity,
    factorAttributionAllowed: true,
    concurrentSlots: 5,
  },
  institutional: {
    dailyBacktests: Infinity,
    maxMonteCarloPaths: 1_000_000,
    intradayBarsAllowed: true,
    customFormulasAllowed: Infinity,
    liveWatchlistTickers: Infinity,
    factorAttributionAllowed: true,
    concurrentSlots: 20,
  },
};

interface SubscriptionCacheState {
  tier: PlanTier;
  loading: boolean;
  lastFetchedAt: number | null;
}

let cachedState: SubscriptionCacheState = {
  tier: 'free',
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

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): SubscriptionCacheState {
  return cachedState;
}

export function useSubscriptionTier() {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => ({
    tier: 'free' as PlanTier,
    loading: false,
    lastFetchedAt: null,
  }));

  useEffect(() => {
    if (!cachedState.lastFetchedAt) {
      fetchCurrentSubscriptionTier();
    }
  }, []);

  const refresh = useCallback(async () => {
    return fetchCurrentSubscriptionTier(true);
  }, []);

  const currentTier = state.tier;
  const limits = TIER_LIMITS[currentTier];

  return {
    tier: currentTier,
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
