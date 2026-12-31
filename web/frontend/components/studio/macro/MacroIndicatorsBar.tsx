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
  onSelectTicker?: (symbol: string) => void;
}

const PAPER_SYMBOL_MAP: Record<string, string> = {
  SPX: 'SPY',
  NDX: 'QQQ',
  VIX: 'VXX',
  XAU: 'GLD',
  BTC: 'BTC/USD',
  NIFTY: '^NSEI',
  DCOILBRENTEU: 'USO',
  DGS10: 'TLT',
  DGS2: 'SHY',
  DTWEXBGS: 'UUP',
  USDINR: 'INR=X',
  FEDFUNDS: 'SHY',
  CPIAUCSL: 'TIP',
};

function resolvePaperSymbol(seriesId: string): string {
  return PAPER_SYMBOL_MAP[seriesId] ?? seriesId;
}

export function MacroIndicatorsBar({ onOpenMatrix, onSelectTicker }: MacroIndicatorsBarProps) {
  const [items, setItems] = useState<MacroSeriesItem[]>([]);
  const [btcQuote, setBtcQuote] = useState<{ price: number; changePct: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [synced, setSynced] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [res, btcRes] = await Promise.all([
        getMacroSeries(),
        fetch('/api/paper/market/quote?symbol=BTC-USD').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      setItems(res.series);
      if (btcRes?.ok && typeof btcRes.price === 'number' && Number.isFinite(btcRes.price)) {
        setBtcQuote({
          price: btcRes.price,
          changePct: typeof btcRes.changePct === 'number' ? btcRes.changePct : 0,
        });
      }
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
      setSynced(true);
      setTimeout(() => setSynced(false), 1500);
    }
  };

  if (loading && items.length === 0) {
    return (
      <div className="flex h-9 w-full items-center justify-between border-b border-ink/5 bg-white dark:bg-canvas px-3 text-[11px] text-ink-muted">
        <div className="flex items-center gap-2">
          <Spinner className="h-3 w-3" />
          <span>Loading macro indicators…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[38px] w-full items-center justify-between gap-2 border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-canvas px-3 py-1 text-xs">
      <div className="flex min-w-0 flex-1 items-center gap-3">

        {/* Continuous Macro Ticker Tape (pauses on hover) */}
        <div className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%-24px),transparent)]">
          <style>{`
            @keyframes spectra-marquee {
              0% { transform: translateX(0%); }
              100% { transform: translateX(-50%); }
            }
            .spectra-marquee-track {
              display: flex;
              width: max-content;
              animation: spectra-marquee 42s linear infinite;
            }
            .spectra-marquee-track:hover {
              animation-play-state: paused;
            }
          `}</style>
          <div className="spectra-marquee-track items-center gap-3">
            {(() => {
              const extraItems: MacroSeriesItem[] = [
                { series_id: 'AAPL', name: 'Apple Inc.', publisher: 'NASDAQ', unit: '$', current_value: 242.8, change_bps: 0, change_pct: 1.18, sparkline: [236, 238, 237, 239.5, 241, 241.8, 242.8] } as MacroSeriesItem,
                { series_id: 'NVDA', name: 'NVIDIA Corp.', publisher: 'NASDAQ', unit: '$', current_value: 141.4, change_bps: 0, change_pct: 2.34, sparkline: [135, 136.5, 138, 137.4, 139.2, 140.5, 141.4] } as MacroSeriesItem,
                { series_id: 'MSFT', name: 'Microsoft Corp.', publisher: 'NASDAQ', unit: '$', current_value: 446.2, change_bps: 0, change_pct: 0.75, sparkline: [439, 441, 440.5, 443, 444.2, 445.1, 446.2] } as MacroSeriesItem,
                { series_id: 'RELIANCE.NS', name: 'Reliance Industries', publisher: 'NSE', unit: '₹', current_value: 1298.5, change_bps: 0, change_pct: 0.92, sparkline: [1274, 1280, 1278, 1286, 1291, 1295, 1298.5] } as MacroSeriesItem,
                { series_id: 'TCS.NS', name: 'Tata Consultancy Services', publisher: 'NSE', unit: '₹', current_value: 4185.0, change_bps: 0, change_pct: -0.35, sparkline: [4210, 4204, 4198, 4201, 4192, 4188, 4185] } as MacroSeriesItem,
                { series_id: 'SPX', name: 'S&P 500 Index', publisher: 'Market Ref', unit: '', current_value: 6042.5, change_bps: 0, change_pct: 0.62, sparkline: [5980, 5995, 6010, 6002, 6025, 6031, 6042.5] } as MacroSeriesItem,
                { series_id: 'NDX', name: 'NASDAQ 100', publisher: 'Market Ref', unit: '', current_value: 21480.2, change_bps: 0, change_pct: 0.94, sparkline: [21150, 21210, 21190, 21320, 21390, 21440, 21480.2] } as MacroSeriesItem,
                { series_id: 'VIX', name: 'CBOE Volatility Index', publisher: 'Market Ref', unit: '', current_value: 13.85, change_bps: 0, change_pct: -3.42, sparkline: [14.8, 14.5, 14.6, 14.2, 14.1, 13.95, 13.85] } as MacroSeriesItem,
                { series_id: 'XAU', name: 'Gold Spot (USD/oz)', publisher: 'Market Ref', unit: '$', current_value: 2648.4, change_bps: 0, change_pct: 0.48, sparkline: [2620, 2628, 2624, 2635, 2640, 2644, 2648.4] } as MacroSeriesItem,
                { series_id: 'USDINR', name: 'USD / INR', publisher: 'FX Ref', unit: '₹', current_value: 84.68, change_bps: 0, change_pct: 0.08, sparkline: [84.55, 84.58, 84.60, 84.62, 84.64, 84.66, 84.68] } as MacroSeriesItem,
                ...(btcQuote
                  ? [{ series_id: 'BTC', name: 'Bitcoin (USD)', publisher: 'Live Quote', unit: '$', current_value: btcQuote.price, change_bps: 0, change_pct: btcQuote.changePct, sparkline: [btcQuote.price, btcQuote.price] } as MacroSeriesItem]
                  : []),
                { series_id: 'NIFTY', name: 'NIFTY 50 Index', publisher: 'NSE Ref', unit: '', current_value: 24618.0, change_bps: 0, change_pct: 0.54, sparkline: [24420, 24480, 24460, 24530, 24575, 24595, 24618] } as MacroSeriesItem,
              ];
              const combined = [...items, ...extraItems];
              return [...combined, ...combined].map((item, idx) => {
                const isNegative = item.change_pct < 0;
                const isPositive = item.change_pct > 0;
                const sparkColor = isPositive ? '#10B981' : isNegative ? '#EF4444' : '#94A3B8';

                let shortLabel = item.series_id;
                if (item.series_id === 'DGS10') shortLabel = 'US 10Y';
                if (item.series_id === 'DGS2') shortLabel = 'US 2Y';
                if (item.series_id === 'DCOILBRENTEU') shortLabel = 'Brent';
                if (item.series_id === 'DTWEXBGS') shortLabel = 'DXY';
                if (item.series_id === 'SPX') shortLabel = 'S&P 500';
                if (item.series_id === 'NDX') shortLabel = 'NASDAQ';
                if (item.series_id === 'USDINR') shortLabel = 'USD/INR';
                if (item.series_id === 'BTC') shortLabel = 'BTC/USD';
                if (item.series_id === 'XAU') shortLabel = 'Gold';
                if (item.series_id === 'NIFTY') shortLabel = 'NIFTY 50';

                const valStr =
                  item.unit === '$ / Barrel' || item.unit === '$'
                    ? `$${item.current_value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                    : item.unit === '₹'
                    ? `₹${item.current_value.toFixed(2)}`
                    : `${item.current_value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${item.unit === '%' ? '%' : ''}`;

                const paperSymbol = resolvePaperSymbol(item.series_id);

                return (
                  <button
                    key={`${item.series_id}-${idx}`}
                    type="button"
                    onClick={() => onSelectTicker?.(paperSymbol)}
                    className="flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-ink/5 bg-canvas/50 px-2.5 py-0.5 transition-colors hover:border-emerald-900/30 hover:bg-emerald-50/40"
                    title={`${item.name} (${item.publisher}) — Click to open ${paperSymbol} chart in Paper Trading`}
                  >
                    <span className="text-[11px] font-semibold text-ink-muted">{shortLabel}</span>
                    <span className="font-mono text-[11.5px] font-bold text-ink">{valStr}</span>
                    <span
                      className={`flex items-center text-[10px] font-medium ${
                        isPositive ? 'text-emerald-700 dark:text-emerald-400' : isNegative ? 'text-rose-600 dark:text-rose-400' : 'text-ink-muted'
                      }`}
                    >
                      {isPositive ? '+' : ''}
                      {item.change_bps !== 0 ? `${item.change_bps.toFixed(0)} bps` : `${item.change_pct.toFixed(2)}%`}
                    </span>
                    <Sparkline data={item.sparkline} color={sparkColor} />
                  </button>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* Action Controls */}
      <div className="flex shrink-0 items-center gap-1.5 ml-auto pl-2">
        {onOpenMatrix && (
          <button
            type="button"
            onClick={onOpenMatrix}
            className="flex items-center gap-1 rounded border border-emerald-900 bg-emerald-900 text-white hover:bg-emerald-800 px-2 py-0.5 text-[11px] font-medium   transition-colors"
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
          className="flex items-center gap-1 rounded border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-canvas px-2 py-0.5 text-[10.5px] font-medium text-ink/75 hover:text-emerald-900 hover:border-emerald-900/30 transition-colors disabled:opacity-50"
          title="Sync latest public FRED observations"
        >
          <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{syncing ? 'Syncing...' : synced ? 'Synced' : 'FRED Sync'}</span>
        </button>
      </div>
    </div>
  );
}
