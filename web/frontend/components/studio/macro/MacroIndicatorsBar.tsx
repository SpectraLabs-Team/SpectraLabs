'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Flame,
  Globe,
  Layers,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { Badge, Spinner } from '@/components/ui/primitives';
import { getMacroSeries, MacroSeriesItem, syncFredObservations } from '@/lib/macro';

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 56;
  const height = 18;

  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * width;
      const y = height - ((val - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} className="overflow-visible shrink-0">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

interface MacroIndicatorsBarProps {
  onOpenMatrix?: () => void;
}

export function MacroIndicatorsBar({ onOpenMatrix }: MacroIndicatorsBarProps) {
  const [items, setItems] = useState<MacroSeriesItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getMacroSeries();
      setItems(res.series);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load macro series');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 120_000);
    return () => clearInterval(timer);
  }, [loadData]);

  const handleSync = async () => {
    try {
      setSyncing(true);
      await syncFredObservations();
      await loadData();
    } catch {
      // keep existing
    } finally {
      setSyncing(false);
    }
  };

  if (loading && items.length === 0) {
    return (
      <div className="flex h-9 w-full items-center justify-between border-b border-ink/5 bg-canvas/40 px-3 text-[11px] text-ink-muted backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <Spinner className="h-3 w-3" />
          <span>Ingesting point-in-time FRED macro series...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[38px] w-full flex-wrap items-center justify-between gap-2 border-b border-ink/10 bg-canvas/60 px-3 py-1 text-xs backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-3">
        {/* Macro Regime Pill */}
        <div className="flex items-center gap-1.5 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-400">
          <Globe className="h-3 w-3 text-sky-400" />
          <span>Regime: Softening Crude + Steady Yields</span>
          <span className="hidden sm:inline text-sky-300/60">•</span>
          <span className="hidden sm:inline text-[10px] text-emerald-400 font-semibold">FII Bias: Neutral-to-Bullish</span>
        </div>

        {/* Live Macro Ticker Chips */}
        <div className="flex flex-wrap items-center gap-3">
          {items.slice(0, 4).map((item) => {
            const isNegative = item.change_pct < 0;
            const isPositive = item.change_pct > 0;
            const sparkColor = isPositive ? '#10B981' : isNegative ? '#EF4444' : '#94A3B8';

            let shortLabel = item.series_id;
            if (item.series_id === 'DGS10') shortLabel = 'US 10Y';
            if (item.series_id === 'DGS2') shortLabel = 'US 2Y';
            if (item.series_id === 'DCOILBRENTEU') shortLabel = 'Brent';
            if (item.series_id === 'DTWEXBGS') shortLabel = 'DXY';

            return (
              <div
                key={item.series_id}
                className="flex items-center gap-2 rounded-md border border-ink/5 bg-canvas/50 px-2 py-0.5"
                title={`${item.name} (${item.publisher})`}
              >
                <span className="text-[11px] font-semibold text-ink-muted">{shortLabel}</span>
                <span className="font-mono text-[11.5px] font-bold text-ink">
                  {item.unit === '$ / Barrel' ? `$${item.current_value.toFixed(2)}` : `${item.current_value.toFixed(2)}${item.unit === '%' ? '%' : ''}`}
                </span>
                <span
                  className={`flex items-center text-[10px] font-medium ${
                    isPositive ? 'text-emerald-400' : isNegative ? 'text-rose-400' : 'text-ink-muted'
                  }`}
                >
                  {isPositive ? '+' : ''}
                  {item.change_bps !== 0 ? `${item.change_bps.toFixed(0)} bps` : `${item.change_pct.toFixed(2)}%`}
                </span>
                <Sparkline data={item.sparkline} color={sparkColor} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-1.5 ml-auto">
        {onOpenMatrix && (
          <button
            type="button"
            onClick={onOpenMatrix}
            className="flex items-center gap-1 rounded border border-accent/20 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/20 transition-colors"
          >
            <Layers className="h-3 w-3" />
            <span>Sensitivity Matrix</span>
            <ChevronRight className="h-3 w-3" />
          </button>
        )}
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          className="flex items-center gap-1 rounded border border-ink/10 bg-canvas/70 px-1.5 py-0.5 text-[10.5px] text-ink-muted hover:text-ink hover:border-ink/20 transition-colors"
          title="Sync latest public FRED observations"
        >
          <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">FRED Sync</span>
        </button>
      </div>
    </div>
  );
}
