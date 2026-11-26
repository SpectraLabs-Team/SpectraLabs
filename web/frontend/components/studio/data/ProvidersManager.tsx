'use client';

import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Coins,
  Database,
  ExternalLink,
  Globe2,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { followIngest, ingest, uploadFile, type IngestRejection, type IngestResult } from '@/lib/datasets';
import { SAMPLE_SETTINGS } from '@/lib/sampleData';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';
import { IndianDataLakePanel } from './IndianDataLakePanel';

interface PresetItem {
  symbol: string;
  label: string;
  provider: 'binance' | 'yahoo';
  category: 'Crypto' | 'US Equity' | 'Global Equity' | 'Futures' | 'Forex';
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

export function ProvidersManager({
  canEdit,
  onDatasetCreated,
}: {
  canEdit: boolean;
  onDatasetCreated?: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [selectedSymbol, setSelectedSymbol] = useState('BTCUSDT');
  const [customSymbol, setCustomSymbol] = useState('');
  const [timeframe, setTimeframe] = useState<'1Day' | '1Hour' | '15Min'>('1Day');
  const [ingesting, setIngesting] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<string>('');

  // Live Probe State
  const [probeSymbol, setProbeSymbol] = useState('BTCUSDT');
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

      setIngestStatus('Uploading dataset to SpectraLabs content-addressed store...');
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

      await followIngest(job.id, () => undefined);

      success('Dataset Ingested', `Successfully created dataset "${datasetName}" with ${data.bars.length} historical bars.`);
      onDatasetCreated?.();
    } catch (e) {
      toastError('Dataset Ingestion Failed', e instanceof Error ? e.message : 'Unknown error during market data ingest');
    } finally {
      setIngesting(false);
      setIngestStatus('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <GlassCard className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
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
                SpectraLabs natively integrates free market data connectors for Crypto (Binance 24/7 Spot & Perpetuals),
                Global Equities (Yahoo Finance for US, Indian NSE/BSE, EU), Commodities, and FX rates. Ingest real datasets or schedule automated refreshes.
              </p>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Provider Status Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Binance */}
        <GlassCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coins className="h-5 w-5 text-amber-500" />
              <span className="font-semibold text-ink text-sm">Binance Public API</span>
            </div>
            <Badge tone="profit">100% Free</Badge>
          </div>
          <p className="text-xs text-ink/60">
            Real-time & historical crypto klines, continuous perpetuals, quarterly contracts, and mark pricing. No auth needed.
          </p>
          <div className="space-y-1 text-[11px] font-mono text-ink/70 border-t border-ink/5 pt-2">
            <div>Markets: <span className="text-ink font-medium">BTC, ETH, SOL, Altcoins</span></div>
            <div>Endpoints: <span className="text-ink/60">api.binance.com / fapi</span></div>
            <div>Rate Limit: <span className="text-emerald-500 font-medium">1,200 req/min</span></div>
          </div>
        </GlassCard>

        {/* Yahoo Finance */}
        <GlassCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe2 className="h-5 w-5 text-sky-500" />
              <span className="font-semibold text-ink text-sm">Yahoo Finance Global</span>
            </div>
            <Badge tone="profit">100% Free</Badge>
          </div>
          <p className="text-xs text-ink/60">
            Global equities, Indian NSE/BSE (<code className="font-mono text-[10px]">.NS</code>), FX rates, commodity futures (<code className="font-mono text-[10px]">=F</code>), and options.
          </p>
          <div className="space-y-1 text-[11px] font-mono text-ink/70 border-t border-ink/5 pt-2">
            <div>Markets: <span className="text-ink font-medium">US, India (NSE/BSE), EU, FX</span></div>
            <div>Endpoints: <span className="text-ink/60">query1.finance.yahoo.com</span></div>
            <div>Coverage: <span className="text-emerald-500 font-medium">Stocks, FX, Futures, Options</span></div>
          </div>
        </GlassCard>

        {/* Alpaca */}
        <GlassCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-purple-500" />
              <span className="font-semibold text-ink text-sm">Alpaca Market Data</span>
            </div>
            <Badge tone="accent">Free Key Tier</Badge>
          </div>
          <p className="text-xs text-ink/60">
            US Equities IEX feed + Paper order execution gateway with integrated kill-switch risk controls.
          </p>
          <div className="space-y-1 text-[11px] font-mono text-ink/70 border-t border-ink/5 pt-2">
            <div>Markets: <span className="text-ink font-medium">US Equities (IEX feed)</span></div>
            <div>Endpoints: <span className="text-ink/60">data.alpaca.markets/v2</span></div>
            <div>Auth: <span className="text-ink font-medium">API Key & Secret</span></div>
          </div>
        </GlassCard>
      </div>

      {/* 1-Click Ingest Real Market Dataset Card */}
      <GlassCard className="p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-accent" />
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
                      ? 'border-accent bg-accent/10 shadow-sm'
                      : 'border-ink/10 bg-panel/40 hover:border-ink/20 hover:bg-panel'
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
                className="w-full rounded-lg border border-ink/15 bg-panel px-3 py-2 text-xs font-mono text-ink placeholder:text-ink/30 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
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
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-ink/15 p-1 bg-panel/40">
              {(['1Day', '1Hour', '15Min'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`rounded py-1.5 text-xs font-mono font-medium transition ${
                    timeframe === tf ? 'bg-accent text-white shadow-sm' : 'text-ink/60 hover:text-ink'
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
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-white shadow transition hover:bg-accent/90 disabled:opacity-50"
            >
              {ingesting ? <Spinner className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              {ingesting ? 'Ingesting Dataset...' : `Ingest ${activeSymbol} into Datasets`}
            </button>
            <button
              type="button"
              onClick={() => handleTestProbe(activeSymbol)}
              disabled={probing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-panel px-3 py-2.5 text-xs font-medium text-ink transition hover:bg-ink/[0.04] disabled:opacity-50"
            >
              {probing ? <Spinner className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" />}
              Probe Live Quote
            </button>
          </div>

          {ingestStatus && (
            <div className="text-xs font-mono text-ink/70 flex items-center gap-2 animate-pulse">
              <Spinner className="h-3.5 w-3.5 text-accent" />
              <span>{ingestStatus}</span>
            </div>
          )}
        </div>

        {/* Probe Live Quote Results */}
        {probeResult && (
          <div className="rounded-xl border border-ink/10 bg-panel/60 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-ink">{probeResult.symbol}</span>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  {probeResult.source}
                </span>
              </div>
              <span className="text-[11px] font-mono text-ink/40">
                {new Date(probeResult.timestamp).toLocaleTimeString()}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
              <div>
                <span className="text-[11px] text-ink/50 block">Last Price</span>
                <span className="text-base font-bold text-ink">${probeResult.price.toLocaleString()}</span>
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
                <span className="text-ink/80">${probeResult.high.toLocaleString()} / ${probeResult.low.toLocaleString()}</span>
              </div>
              <div>
                <span className="text-[11px] text-ink/50 block">Volume</span>
                <span className="text-ink/80">{probeResult.volume.toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}
      </GlassCard>

      <IndianDataLakePanel canEdit={canEdit} />
    </div>
  );
}
