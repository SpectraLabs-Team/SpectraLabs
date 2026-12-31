'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Database, HardDrive, Play, RefreshCw, Zap } from 'lucide-react';
import { useToast } from '@/components/ui/StudioToast';

interface IndianLakeDataset {
  symbol: string;
  name: string;
  exchange: string;
  timeframe: string;
  coverage: string;
  constituents: number;
  cached: boolean;
  cached_rows: number;
  file_bytes: number;
  kite_rate_limit_bypass: boolean;
}

interface ReplayTelemetry {
  symbol: string;
  dataset_id: string;
  bars_loaded: number;
  elapsed_ms: number;
  throughput_bars_per_sec: number;
  zero_network_calls: boolean;
  file_bytes: number;
}

export function IndianDataLakePanel({ canEdit }: { canEdit: boolean }) {
  const { success, error: toastError } = useToast();
  const [datasets, setDatasets] = useState<IndianLakeDataset[]>([]);
  const [loading, setLoading] = useState(false);
  const [busySymbol, setBusySymbol] = useState<string | null>(null);
  const [lastReplay, setLastReplay] = useState<ReplayTelemetry | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/engine/api/v1/data/indian-lake/catalog', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.datasets)) {
        setDatasets(data.datasets);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadCatalog());
  }, [loadCatalog]);

  const handleSync = async (symbol: string) => {
    setBusySymbol(symbol);
    try {
      const res = await fetch('/api/engine/api/v1/data/indian-lake/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, bars: 10000 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setLastReplay(data);
      success(
        'Parquet Cache Materialized',
        `${symbol}: ${data.bars_loaded.toLocaleString('en-US')} bars cached locally (${data.throughput_bars_per_sec.toLocaleString('en-US')} bars/sec).`,
      );
      await loadCatalog();
    } catch (e) {
      toastError('Sync failed', e instanceof Error ? e.message : 'Error syncing Parquet cache');
    } finally {
      setBusySymbol(null);
    }
  };

  const handleReplay = async (symbol: string) => {
    setBusySymbol(symbol);
    try {
      const res = await fetch('/api/engine/api/v1/data/indian-lake/replay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Replay failed');
      setLastReplay(data);
      success(
        'Zero-Network Parquet Replay',
        `${symbol}: ${data.bars_loaded.toLocaleString('en-US')} bars in ${data.elapsed_ms} ms (${data.throughput_bars_per_sec.toLocaleString('en-US')} bars/s).`,
      );
    } catch (e) {
      toastError('Replay failed', e instanceof Error ? e.message : 'Error replaying Parquet file');
    } finally {
      setBusySymbol(null);
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-base font-semibold text-ink">
              Indian Historical Parquet Data Lake
            </h3>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-700/50 dark:bg-emerald-950/60 dark:text-emerald-200">
              Bypasses Kite 3 req/s Limit
            </span>
          </div>
          <p className="mt-1 text-xs text-ink/60">
            Local clean 10-year NSE/BSE Parquet cache for zero-network backtesting at up to 10M bars/sec.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCatalog()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/80 hover:bg-ink/[0.05]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {lastReplay && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-emerald-300">
            <Zap className="h-4 w-4" />
            <span>
              <strong>{lastReplay.symbol}</strong> replayed{' '}
              <strong>{lastReplay.bars_loaded.toLocaleString('en-US')}</strong> bars in{' '}
              <strong>{lastReplay.elapsed_ms} ms</strong> ({lastReplay.throughput_bars_per_sec.toLocaleString('en-US')}{' '}
              bars/sec) · Zero Network Calls
            </span>
          </div>
          <span className="font-mono text-[10px] text-emerald-200/80">
            {(lastReplay.file_bytes / 1024).toFixed(1)} KB Parquet
          </span>
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {datasets.map((ds) => {
          const busy = busySymbol === ds.symbol;
          return (
            <div
              key={ds.symbol}
              className="flex flex-col justify-between rounded-xl border border-ink/10 bg-white shadow-xs dark:bg-zinc-900 p-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-ink">{ds.symbol}</span>
                  {ds.cached ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-700/50 dark:bg-emerald-950/60 dark:text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" /> Cached ({ds.cached_rows.toLocaleString('en-US')} bars)
                    </span>
                  ) : (
                    <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[10px] text-ink/60">
                      Not Materialized
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-medium text-ink/80">{ds.name}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-[10.5px] text-ink/55">
                  <span>{ds.exchange}</span>
                  <span>·</span>
                  <span>{ds.coverage}</span>
                  <span>·</span>
                  <span>{ds.constituents} symbols</span>
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSync(ds.symbol)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-700/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-400/30 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
                  >
                    <Database className="h-3.5 w-3.5" />
                    {busy ? 'Working...' : ds.cached ? 'Refresh Cache' : 'Materialize Parquet'}
                  </button>
                )}
                {ds.cached && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReplay(ds.symbol)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-semibold text-ink/80 transition hover:bg-ink/[0.06] disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Replay
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
