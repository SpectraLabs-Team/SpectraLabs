'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { TIER_LIMITS, useSubscriptionTier } from './useSubscriptionTier';

export type StockAlertCondition = 'price_above' | 'price_below' | 'pct_move';

export interface TrackedStockAlert {
  id: string;
  symbol: string;
  condition: StockAlertCondition;
  targetValue: number;
  active: boolean;
  createdAt: string;
}

const STORAGE_KEY = 'spectra_tracked_stock_alerts_v1';
const EVENT_NAME = 'spectra:stock-alerts-updated';

function readStored(): TrackedStockAlert[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackedStockAlert[]) : [];
  } catch {
    return [];
  }
}

function writeStored(items: TrackedStockAlert[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ignore storage errors
  }
}

export function useStockAlerts() {
  const { tier } = useSubscriptionTier();
  const maxStocks = TIER_LIMITS[tier].maxTrackedAlertStocks;
  const [alerts, setAlerts] = useState<TrackedStockAlert[]>([]);

  useEffect(() => {
    queueMicrotask(() => setAlerts(readStored()));
    const onUpdate = () => setAlerts(readStored());
    window.addEventListener(EVENT_NAME, onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener(EVENT_NAME, onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, []);

  const distinctSymbols = useMemo(
    () => Array.from(new Set(alerts.map((a) => a.symbol.toUpperCase()))),
    [alerts],
  );

  const usedSlots = distinctSymbols.length;
  const limitReached = maxStocks <= 0 || usedSlots >= maxStocks;

  const addStockAlert = useCallback(
    (params: { symbol: string; condition: StockAlertCondition; targetValue: number }): { ok: boolean; error?: string } => {
      const sym = params.symbol.trim().toUpperCase();
      if (!sym) return { ok: false, error: 'Enter a valid stock symbol.' };
      if (!Number.isFinite(params.targetValue) || params.targetValue <= 0) {
        return { ok: false, error: 'Target value must be a positive number.' };
      }

      const current = readStored();
      const existingSymbols = new Set(current.map((a) => a.symbol.toUpperCase()));
      if (maxStocks <= 0) {
        return {
          ok: false,
          error: 'Stock tracking notifications require Plus, Pro (up to 2 stocks), or Institutional (up to 25 stocks).',
        };
      }
      if (!existingSymbols.has(sym) && existingSymbols.size >= maxStocks) {
        return {
          ok: false,
          error: `Stock limit reached (${existingSymbols.size}/${maxStocks} on ${tier.toUpperCase()} plan). Upgrade to Institutional or a higher Customized Plan to track more stocks.`,
        };
      }

      const nextItem: TrackedStockAlert = {
        id: `${sym}-${Date.now()}`,
        symbol: sym,
        condition: params.condition,
        targetValue: params.targetValue,
        active: true,
        createdAt: new Date().toISOString(),
      };
      const next = [nextItem, ...current];
      setAlerts(next);
      writeStored(next);

      // Best-effort sync to backend alert rules when DB & auth are available
      void fetch('/api/engine/api/v1/alerts/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `Notify ${sym} (${params.condition} ${params.targetValue})`,
          symbol: sym,
          formula: `${params.condition} ${params.targetValue}`,
          cooldown_minutes: 60,
        }),
      }).catch(() => {
        /* local persistence already saved */
      });

      return { ok: true };
    },
    [maxStocks, tier],
  );

  const removeStockAlert = useCallback((id: string) => {
    const next = readStored().filter((a) => a.id !== id);
    setAlerts(next);
    writeStored(next);
  }, []);

  const toggleStockAlert = useCallback((id: string) => {
    const next = readStored().map((a) => (a.id === id ? { ...a, active: !a.active } : a));
    setAlerts(next);
    writeStored(next);
  }, []);

  const isTrackingSymbol = useCallback(
    (symbol: string) => distinctSymbols.includes(symbol.trim().toUpperCase()),
    [distinctSymbols],
  );

  return {
    tier,
    maxStocks,
    usedSlots,
    limitReached,
    alerts,
    distinctSymbols,
    addStockAlert,
    removeStockAlert,
    toggleStockAlert,
    isTrackingSymbol,
  };
}
