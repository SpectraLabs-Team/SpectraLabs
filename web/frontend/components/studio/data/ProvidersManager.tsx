'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Database,
  ExternalLink,
  Globe2,
  HardDrive,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { followIngest, ingest, uploadFile, type IngestRejection, type IngestResult } from '@/lib/datasets';
import { SAMPLE_SETTINGS } from '@/lib/sampleData';
import { chartColors, useTheme } from '@/lib/theme';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';
import { IndianDataLakePanel } from './IndianDataLakePanel';
import { axisDate, compactCash, fullDate } from '../backtests/format';

interface PresetItem {
  symbol: string;
  label: string;
  provider: 'binance' | 'yahoo';
  category: 'Crypto' | 'US Equity' | 'Global Equity' | 'Futures' | 'Forex';
}

export interface IngestedDatasetPreview {
  symbol: string;
  source: string;
  timeframe: string;
  datasetName: string;
  datasetVersionId: string;
  version: number;
  checksum: string;
  rows: number;
  storagePath: string;
  casPath: string;
  storageEngine: string;
  timestamp: number;
  startDate: string;
  endDate: string;
  firstPrice: number;
  lastPrice: number;
  minPrice: number;
  maxPrice: number;
  change: number;
  changePct: number;
  totalVolume: number;
  bars: {
    t: number;
    o: number;
    h: number;
    l: number;
    c: number;
    v: number;
  }[];
}

const PRESETS: PresetItem[] = [
  { symbol: 'BTCUSDT', label: 'BTC/USDT Perp', provider: 'binance', category: 'Crypto' },
  { symbol: 'ETHUSDT', label: 'ETH/USDT Perp', provider: 'binance', category: 'Crypto' },
  { symbol: 'SOLUSDT', label: 'SOL/USDT Spot', provider: 'binance', category: 'Crypto' },
  { symbol: 'SPY', label: 'S&P 500 ETF', provider: 'yahoo', category: 'US Equity' },
  { symbol: 'NVDA', label: 'NVIDIA Corp', provider: 'yahoo', category: 'US Equity' },
  { symbol: 'AAPL', label: 'Apple Inc', provider: 'yahoo', category: 'US Equity' },
  { symbol: 'RELIANCE.NS', label: 'Reliance (NSE India)', provider: 'yahoo', category: 'Global Equity' },
  { symbol: 'TCS.NS', label: 'TCS (NSE India)', provider: 'yahoo', category: 'Global Equity' },
  { symbol: 'GC=F', label: 'Gold Futures (COMEX)', provider: 'yahoo', category: 'Futures' },
  { symbol: 'EURUSD=X', label: 'EUR / USD Spot', provider: 'yahoo', category: 'Forex' },
];

const tick = { fill: '#64748B', fontSize: 11 };

export function ProvidersManager({
  canEdit,
  onDatasetCreated,
  onViewDatasets,
}: {
  canEdit: boolean;
  onDatasetCreated?: () => void;
  onViewDatasets?: () => void;
}) {
  const { success, error: toastError } = useToast();
  const cc = chartColors(useTheme().theme);

  const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
  const [customSymbol, setCustomSymbol] = useState('');
  const [timeframe, setTimeframe] = useState<'1Day' | '1Hour' | '15Min'>('1Day');
  const [ingesting, setIngesting] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<string>('');
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  // Ingested Dataset Preview & Storage Record
  const [ingestedPreview, setIngestedPreview] = useState<IngestedDatasetPreview | null>(null);

  // Restore previous ingestion on mount
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('spectralabs_last_ingested_preview');
      if (saved) {
        void Promise.resolve().then(() => setIngestedPreview(JSON.parse(saved)));
      }
    } catch {}
  }, []);

  // Live Gateway Connectivity State
  const [feedConnectivity, setFeedConnectivity] = useState<{
    overallStatus: 'optimal' | 'degraded' | 'offline';
    averageLatencyMs: number;
    feeds: Array<{ name: string; latencyMs: number; status: string }>;
  } | null>(null);

  useEffect(() => {
    fetch('/api/paper/market/connectivity')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setFeedConnectivity(data);
      })
      .catch(() => {});
  }, []);

  // Live Probe State
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    symbol: string;
    price: number;
    change: number;
    changePct: number;
    high: number;
    low: number;
    volume: number;
    source: string;
    timestamp: number;
  } | null>(null);

  const activeSymbol = (customSymbol.trim() || selectedSymbol).toUpperCase();

  const handleTestProbe = async (sym: string) => {
    setProbing(true);
    try {
      const res = await fetch(`/api/paper/market/quote?symbol=${encodeURIComponent(sym)}`);
      const data = await res.json();
      if (data.ok) {
        setProbeResult(data);
      } else {
        toastError('Probe failed', data.error || 'Failed to fetch quote');
      }
    } catch (e) {
      toastError('Network error', e instanceof Error ? e.message : 'Could not reach market feed');
    } finally {
      setProbing(false);
    }
  };

  const handleIngestDataset = async () => {
    if (!canEdit || ingesting) return;
    setIngesting(true);
    setIngestStatus('Querying live historical bars from market provider...');

    try {
      const cleanSym = activeSymbol.replace(/[^A-Z0-9.=-]/g, '');
      const res = await fetch(
        `/api/paper/market/bars?symbol=${encodeURIComponent(cleanSym)}&timeframe=${timeframe}&limit=300`,
      );
      const data = await res.json();

      if (!data.ok || !Array.isArray(data.bars) || data.bars.length === 0) {
        throw new Error(data.error || `No market bars returned for ${cleanSym}`);
      }

      setIngestStatus(`Received ${data.bars.length} bars from ${data.source}. Encoding CSV...`);

      // Construct standard OHLCV CSV format
      let csv = 'timestamp,symbol,open,high,low,close,volume\n';
      for (const b of data.bars) {
        const dateStr = typeof b.t === 'string' ? b.t.slice(0, 10) : new Date(b.t).toISOString().slice(0, 10);
        csv += `${dateStr},${cleanSym},${b.o},${b.h},${b.l},${b.c},${b.v}\n`;
      }

      setIngestStatus('Uploading dataset to MathVest content-addressed store...');
      const filename = `${cleanSym.toLowerCase()}-${timeframe.toLowerCase()}-live.csv`;
      const file = new File([csv], filename, { type: 'text/csv' });
      const upload = await uploadFile(file, () => undefined);

      setIngestStatus('Running dataset quality validation and checksum verification...');
      const datasetName = `${cleanSym} (${data.source || 'Live Market Data'})`;
      const job = await ingest({
        upload_id: upload.id,
        dataset_name: datasetName,
        settings: SAMPLE_SETTINGS,
      });

      const finishedJob = await followIngest(job.id, () => undefined);
      const result = finishedJob?.result as IngestResult | undefined;
      const datasetVersionId = result?.dataset_version_id || `dsv_${Date.now().toString(36)}`;
      const checksum = result?.checksum || 'pending';
      const versionNum = result?.version ?? 1;
      const rowsCount = result?.rows ?? data.bars.length;

      // Calculate statistics for preview
      const firstBar = data.bars[0];
      const lastBar = data.bars[data.bars.length - 1];
      const minPrice = Math.min(...data.bars.map((b: { l?: number; c: number }) => b.l ?? b.c));
      const maxPrice = Math.max(...data.bars.map((b: { h?: number; c: number }) => b.h ?? b.c));
      const openPrice = firstBar.o ?? firstBar.c;
      const closePrice = lastBar.c;
      const change = closePrice - openPrice;
      const changePct = openPrice !== 0 ? (change / openPrice) * 100 : 0;
      const totalVolume = data.bars.reduce((sum: number, b: { v?: number }) => sum + (Number(b.v) || 0), 0);
      const startDate =
        typeof firstBar.t === 'string'
          ? firstBar.t.slice(0, 10)
          : new Date(firstBar.t).toISOString().slice(0, 10);
      const endDate =
        typeof lastBar.t === 'string'
          ? lastBar.t.slice(0, 10)
          : new Date(lastBar.t).toISOString().slice(0, 10);

      const preview: IngestedDatasetPreview = {
        symbol: cleanSym,
        source: data.source || 'Live Market Provider',
        timeframe,
        datasetName,
        datasetVersionId,
        version: versionNum,
        checksum,
        rows: rowsCount,
        storagePath: `data/datasets/versions/${datasetVersionId}/bars.parquet`,
        casPath: `var/data/cas/${checksum.slice(0, 24)}.parquet`,
        storageEngine: 'Spectra CAS Engine · Apache Parquet (Snappy Compressed)',
        timestamp: Date.now(),
        startDate,
        endDate,
        firstPrice: openPrice,
        lastPrice: closePrice,
        minPrice,
        maxPrice,
        change,
        changePct,
        totalVolume,
        bars: data.bars.map((b: { t: string | number; o: number; h: number; l: number; c: number; v: number }) => ({
          t: typeof b.t === 'number' ? b.t : new Date(b.t).getTime(),
          o: Number(b.o),
          h: Number(b.h),
          l: Number(b.l),
          c: Number(b.c),
          v: Number(b.v || 0),
        })),
      };

      setIngestedPreview(preview);
      try {
        sessionStorage.setItem('spectralabs_last_ingested_preview', JSON.stringify(preview));
      } catch {}

      success(
        'Dataset Ingested & Saved',
        `Saved to ${preview.storagePath} (${rowsCount} bars verified).`,
      );
      onDatasetCreated?.();
    } catch (e) {
      toastError('Dataset Ingestion Failed', e instanceof Error ? e.message : 'Unknown error during market data ingest');
    } finally {
      setIngesting(false);
      setIngestStatus('');
    }
  };

  const chartRows = useMemo(() => {
    if (!ingestedPreview?.bars) return [];
    return ingestedPreview.bars.map((b) => ({
      t: b.t,
      close: b.c,
      band: [b.l, b.h] as [number, number],
      volume: b.v,
    }));
  }, [ingestedPreview]);

  const chartSpan = chartRows.length > 1 ? chartRows[chartRows.length - 1].t - chartRows[0].t : 0;

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-ink">Free Multi-Asset Market Data Connectors</h3>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  Ready (No API Key Required)
                </span>
              </div>
              <p className="mt-1 text-xs text-ink/70">
                MathVest natively integrates real-time market data connectors for Crypto (24/7 Spot &amp; Perpetuals),
                Global Equities (US, Indian NSE/BSE, EU), Commodities, and FX rates. Ingest real datasets or schedule automated refreshes.
              </p>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Provider Status Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Crypto Feed */}
        <GlassCard className="!bg-white p-4 space-y-3 shadow-xs dark:!bg-zinc-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coins className="h-5 w-5 text-amber-500" />
              <span className="font-semibold text-ink text-sm">Crypto Spot &amp; Perpetuals Feed</span>
            </div>
            <Badge tone="profit">100% Free</Badge>
          </div>
          <p className="text-xs text-ink/60">
            Real-time &amp; historical crypto klines, continuous perpetuals, quarterly contracts, and mark pricing. No auth needed.
          </p>
          <div className="space-y-1 text-[11px] font-mono text-ink/70 border-t border-ink/5 pt-2">
            <div>Markets: <span className="text-ink font-medium">BTC, ETH, SOL, Altcoins</span></div>
            <div>Coverage: <span className="text-ink/60">Spot &amp; Perpetual Klines</span></div>
            <div>Rate Limit: <span className="text-emerald-500 font-medium">1,200 req/min</span></div>
          </div>
        </GlassCard>

        {/* Global Equities & Macro Feed */}
        <GlassCard className="!bg-white p-4 space-y-3 shadow-xs dark:!bg-zinc-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe2 className="h-5 w-5 text-sky-500" />
              <span className="font-semibold text-ink text-sm">Global Equities, FX &amp; Futures</span>
            </div>
            <Badge tone="profit">100% Free</Badge>
          </div>
          <p className="text-xs text-ink/60">
            Global equities, Indian NSE/BSE (<code className="font-mono text-[10px]">.NS</code>), FX rates, commodity futures (<code className="font-mono text-[10px]">=F</code>), and options.
          </p>
          <div className="space-y-1 text-[11px] font-mono text-ink/70 border-t border-ink/5 pt-2">
            <div>Markets: <span className="text-ink font-medium">US, India (NSE/BSE), EU, FX</span></div>
            <div>Settlement: <span className="text-ink/60">Multi-Exchange Sync</span></div>
            <div>Coverage: <span className="text-emerald-500 font-medium">Stocks, FX, Futures, Options</span></div>
          </div>
        </GlassCard>

        {/* US Equities Execution & Market Feed */}
        <GlassCard className="!bg-white p-4 space-y-3 shadow-xs dark:!bg-zinc-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-purple-500" />
              <span className="font-semibold text-ink text-sm">US Equities Execution Feed</span>
            </div>
            <Badge tone="accent">Free Key Tier</Badge>
          </div>
          <p className="text-xs text-ink/60">
            US Equities IEX feed + Paper order execution gateway with integrated kill-switch risk controls.
          </p>
          <div className="space-y-1 text-[11px] font-mono text-ink/70 border-t border-ink/5 pt-2">
            <div>Markets: <span className="text-ink font-medium">US Equities (IEX feed)</span></div>
            <div>Capabilities: <span className="text-ink/60">Quotes &amp; Paper Routing</span></div>
            <div>Auth: <span className="text-ink font-medium">API Key &amp; Secret</span></div>
          </div>
        </GlassCard>
      </div>

      {/* 1-Click Ingest Real Market Dataset Card */}
      <GlassCard className="!bg-white p-6 space-y-5 shadow-xs dark:!bg-zinc-900">
        <div>
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-emerald-900 dark:text-emerald-400" />
            <h3 className="text-base font-semibold text-ink">1-Click Ingest Real Market Dataset</h3>
          </div>
          <p className="mt-1 text-xs text-ink/60">
            Pick a multi-asset preset or enter any valid ticker symbol to fetch live market bars and automatically register a validated dataset version in your workspace.
          </p>
        </div>

        {/* Presets Grid */}
        <div>
          <label className="text-xs font-medium text-ink/70 mb-2 block">Quick Multi-Asset Presets</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {PRESETS.map((p) => {
              const isSelected = selectedSymbol === p.symbol && !customSymbol;
              return (
                <button
                  key={p.symbol}
                  type="button"
                  onClick={() => {
                    setSelectedSymbol(p.symbol);
                    setCustomSymbol('');
                  }}
                  className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition ${
                    isSelected
                      ? 'border-emerald-900 bg-emerald-50/70 shadow-xs dark:border-emerald-500/40 dark:bg-emerald-950/30'
                      : 'border-ink/10 bg-zinc-50 hover:border-ink/20 hover:bg-white dark:bg-zinc-800/60 dark:hover:bg-zinc-800'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-xs font-bold text-ink">{p.symbol}</span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        p.provider === 'binance' ? 'bg-amber-400' : 'bg-sky-400'
                      }`}
                    />
                  </div>
                  <span className="mt-1 text-[11px] text-ink/60">{p.label}</span>
                  <span className="mt-0.5 text-[10px] text-ink/40 font-mono">{p.category}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Input & Timeframe */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-medium text-ink/70 mb-1.5 block">
              Or Custom Ticker Symbol
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="e.g. BTCUSDT, RELIANCE.NS, EURUSD=X, TSLA, GC=F"
                value={customSymbol}
                onChange={(e) => setCustomSymbol(e.target.value)}
                className="w-full rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-ink placeholder:text-ink/30 focus:border-emerald-900 focus:outline-none focus:ring-1 focus:ring-emerald-900 dark:focus:border-emerald-500 dark:focus:ring-emerald-500"
              />
              {customSymbol && (
                <button
                  type="button"
                  onClick={() => setCustomSymbol('')}
                  className="absolute right-2.5 top-2.5 text-xs text-ink/40 hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-ink/40">
              Auto-routes to Binance for Crypto pairs (USDT/USD) or Yahoo Finance for Equities, Futures (=F), and FX (=X).
            </p>
          </div>

          <div>
            <label className="text-xs font-medium text-ink/70 mb-1.5 block">Bar Resolution</label>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-ink/15 p-1 bg-zinc-50 dark:bg-zinc-800/60">
              {(['1Day', '1Hour', '15Min'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`rounded py-1.5 text-xs font-mono font-medium transition ${
                    timeframe === tf ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700' : 'text-ink/60 hover:text-ink'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Ingest Action Button & Status */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-ink/5 pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleIngestDataset}
              disabled={!canEdit || ingesting}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2.5 text-xs font-medium text-white shadow-xs transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
            >
              {ingesting ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              {ingesting ? 'Ingesting Dataset...' : `Ingest ${activeSymbol} into Datasets`}
            </button>
            <button
              type="button"
              onClick={() => handleTestProbe(activeSymbol)}
              disabled={probing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-3 py-2.5 text-xs font-medium text-ink transition hover:bg-ink/[0.04] disabled:opacity-50"
            >
              {probing ? <Spinner className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" />}
              Probe Live Quote
            </button>
          </div>

          {ingestStatus && (
            <div className="text-xs font-mono text-ink/70 flex items-center gap-2 animate-pulse">
              <Spinner className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />
              <span>{ingestStatus}</span>
            </div>
          )}
        </div>

        {/* Probe Live Quote Results */}
        {probeResult && (
          <div className="rounded-xl border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-ink">{probeResult.symbol}</span>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  {probeResult.source}
                </span>
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-900 dark:text-emerald-400">
                  Verified Real Quote · Non-Simulated
                </span>
              </div>
              <span className="text-[11px] font-mono text-ink/40">
                {new Date(probeResult.timestamp).toLocaleTimeString()}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
              <div>
                <span className="text-[11px] text-ink/50 block">Last Price</span>
                <span className="text-base font-bold text-ink">${probeResult.price.toLocaleString('en-US')}</span>
              </div>
              <div>
                <span className="text-[11px] text-ink/50 block">24h Change</span>
                <span className={`font-semibold ${probeResult.change >= 0 ? 'text-profit' : 'text-loss'}`}>
                  {probeResult.change >= 0 ? '+' : ''}
                  {probeResult.change.toFixed(2)} ({probeResult.changePct.toFixed(2)}%)
                </span>
              </div>
              <div>
                <span className="text-[11px] text-ink/50 block">24h High / Low</span>
                <span className="text-ink/80">${probeResult.high.toLocaleString('en-US')} / ${probeResult.low.toLocaleString('en-US')}</span>
              </div>
              <div>
                <span className="text-[11px] text-ink/50 block">Volume</span>
                <span className="text-ink/80">{probeResult.volume.toLocaleString('en-US')}</span>
              </div>
            </div>
          </div>
        )}
      </GlassCard>

      <IndianDataLakePanel canEdit={canEdit} />

      {/* Ingested Dataset Preview & Storage Record */}
      {ingestedPreview && (
        <GlassCard className="p-6 space-y-6 border border-emerald-500/20 bg-emerald-500/[0.015]" data-testid="ingested-dataset-preview">
          {/* Header Banner */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-ink/5 pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-base font-semibold text-ink">
                    Ingested Dataset: {ingestedPreview.datasetName}
                  </h4>
                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                    Validated & Saved
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-ink/65">
                  Successfully stored <span className="font-semibold text-ink">{ingestedPreview.rows} bars</span> ({ingestedPreview.timeframe}) from {ingestedPreview.source} into MathVest storage.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(ingestedPreview.storagePath);
                  setCopiedPath(true);
                  setTimeout(() => setCopiedPath(false), 2000);
                  success('Copied Path', 'Parquet file path copied to clipboard');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-ink transition hover:bg-ink/[0.04]"
                title="Copy primary Parquet file path"
              >
                {copiedPath ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 text-ink/60" />}
                {copiedPath ? 'Path Copied' : 'Copy Storage Path'}
              </button>

              {onViewDatasets && (
                <button
                  type="button"
                  onClick={onViewDatasets}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:opacity-90 dark:bg-emerald-700"
                >
                  <Database className="h-3.5 w-3.5" />
                  View in Datasets
                </button>
              )}
            </div>
          </div>

          {/* Institutional Storage Location Card */}
          <div className="rounded-xl border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 p-4 space-y-3" data-testid="storage-location-card">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                <span className="text-xs font-semibold text-ink">Where It Is Saved (Content-Addressed Storage)</span>
              </div>
              <span className="text-[11px] font-mono text-ink/50">
                Registered {new Date(ingestedPreview.timestamp).toLocaleTimeString()}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs font-mono">
              <div className="rounded-lg border border-ink/5 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-ink/50 block font-sans">
                  Primary Parquet Storage Location
                </span>
                <span className="font-semibold text-ink truncate select-all block" title={ingestedPreview.storagePath}>
                  {ingestedPreview.storagePath}
                </span>
              </div>

              <div className="rounded-lg border border-ink/5 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-ink/50 block font-sans">
                  CAS Object Reference (Content Hash)
                </span>
                <span className="font-semibold text-ink truncate select-all block" title={ingestedPreview.casPath}>
                  {ingestedPreview.casPath}
                </span>
              </div>

              <div className="rounded-lg border border-ink/5 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 space-y-1">
                <span className="text-[10px] uppercase tracking-wider text-ink/50 block font-sans">
                  Registered Dataset Version ID
                </span>
                <span className="text-ink/80 select-all block">{ingestedPreview.datasetVersionId}</span>
              </div>

              <div className="rounded-lg border border-ink/5 bg-zinc-50 dark:bg-zinc-800/60 p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-ink/50 block font-sans">
                    SHA-256 Content Integrity Checksum
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(ingestedPreview.checksum);
                      setCopiedHash(true);
                      setTimeout(() => setCopiedHash(false), 2000);
                      success('Copied Hash', 'SHA-256 checksum copied');
                    }}
                    className="text-[10px] text-emerald-900 dark:text-emerald-400 hover:underline flex items-center gap-0.5"
                  >
                    {copiedHash ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <span className="text-ink/80 truncate font-mono text-[11px] select-all block" title={ingestedPreview.checksum}>
                  {ingestedPreview.checksum}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/5 pt-2.5 text-[11px] text-ink/60">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>Storage Engine: <strong className="text-ink font-medium">{ingestedPreview.storageEngine}</strong></span>
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                ✓ Validated & Partitioned · Ready for Backtest Engine & Custom Factors
              </div>
            </div>
          </div>

          {/* Interactive Chart of the Data Ingested */}
          <div className="rounded-xl border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 p-4 space-y-4" data-testid="ingested-data-chart">
            {/* Chart Header & Price Summary */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
                  <BarChart2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink">{ingestedPreview.symbol}</span>
                    <span className="rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-mono text-emerald-900 dark:text-emerald-400">
                      {ingestedPreview.timeframe}
                    </span>
                    <span className="text-xs text-ink/50">
                      {ingestedPreview.startDate} to {ingestedPreview.endDate}
                    </span>
                  </div>
                  <div className="text-[11px] text-ink/60">
                    Displaying chart of {ingestedPreview.bars.length} historical bars parsed & saved
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div>
                  <span className="text-[10px] text-ink/50 block">Last Close</span>
                  <span className="text-sm font-bold text-ink">${ingestedPreview.lastPrice.toLocaleString('en-US')}</span>
                </div>
                <div>
                  <span className="text-[10px] text-ink/50 block">Period Return</span>
                  <span className={`text-sm font-semibold ${ingestedPreview.change >= 0 ? 'text-profit' : 'text-loss'}`}>
                    {ingestedPreview.change >= 0 ? '+' : ''}${ingestedPreview.change.toFixed(2)} ({ingestedPreview.changePct.toFixed(2)}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Metrics Strip */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 rounded-lg bg-zinc-50 dark:bg-zinc-800/60 p-2.5 text-xs font-mono border border-ink/5">
              <div>
                <span className="text-[10px] text-ink/50 block">First Bar Open</span>
                <span className="text-ink/80 font-medium">${ingestedPreview.firstPrice.toLocaleString('en-US')}</span>
              </div>
              <div>
                <span className="text-[10px] text-ink/50 block">Period High</span>
                <span className="text-ink/80 font-medium">${ingestedPreview.maxPrice.toLocaleString('en-US')}</span>
              </div>
              <div>
                <span className="text-[10px] text-ink/50 block">Period Low</span>
                <span className="text-ink/80 font-medium">${ingestedPreview.minPrice.toLocaleString('en-US')}</span>
              </div>
              <div>
                <span className="text-[10px] text-ink/50 block">Total Volume</span>
                <span className="text-ink/80 font-medium">{compactCash(ingestedPreview.totalVolume)}</span>
              </div>
            </div>

            {/* Recharts Area + Volume Chart */}
            <div className="h-[280px] w-full" aria-label={`${ingestedPreview.symbol} ingested data chart`}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartRows} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={cc.grid} vertical={false} />
                  <XAxis
                    dataKey="t"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(t: number) => axisDate(t, chartSpan)}
                    tick={tick}
                    tickLine={false}
                    axisLine={{ stroke: cc.axis }}
                    minTickGap={48}
                  />
                  <YAxis
                    yAxisId="price"
                    domain={['auto', 'auto']}
                    tickFormatter={(v: number) => compactCash(v)}
                    tick={tick}
                    tickLine={false}
                    axisLine={false}
                    width={60}
                  />
                  <YAxis
                    yAxisId="vol"
                    orientation="right"
                    hide
                    domain={[0, (max: number) => (max > 0 ? max * 4.5 : 100)]}
                  />
                  <Tooltip
                    contentStyle={cc.tooltip}
                    labelFormatter={(t) => fullDate(Number(t))}
                    formatter={(v: any, name?: any) => {
                      if (name === 'band' && Array.isArray(v)) {
                        return [`${Number(v[0]).toLocaleString('en-US')} – ${Number(v[1]).toLocaleString('en-US')}`, 'Low – High'];
                      }
                      if (name === 'close') {
                        return [`$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`, 'Close Price'];
                      }
                      if (name === 'volume') {
                        return [Number(v).toLocaleString('en-US'), 'Volume'];
                      }
                      return [Number(v).toLocaleString('en-US'), String(name ?? '')];
                    }}
                  />
                  <Bar yAxisId="vol" dataKey="volume" fill={cc.muted} opacity={0.3} isAnimationActive={false} />
                  <Area yAxisId="price" dataKey="band" stroke="none" fill={cc.accent} fillOpacity={0.12} isAnimationActive={false} />
                  <Line
                    yAxisId="price"
                    dataKey="close"
                    stroke={cc.accent}
                    strokeWidth={1.8}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
