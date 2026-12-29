'use client';

import { useState } from 'react';
import { CalendarRange, DownloadCloud, Loader2 } from 'lucide-react';
import { fetchLiveMarketCsv, loadLiveMarketDataset } from '@/lib/liveMarketDataset';
import { useToast } from '@/components/ui/StudioToast';

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: CURRENT_YEAR - 2014 }, (_, i) => 2015 + i);
const QUICK_SYMBOLS = ['AAPL', 'NVDA', 'MSFT', 'SPY', 'RELIANCE.NS', 'TCS.NS'];

export function LiveMarketRangePicker({
  defaultSymbol = 'AAPL',
  onLoaded,
  onCsvLoaded,
  onDatasetsChanged,
  compact = false,
}: {
  defaultSymbol?: string;
  onLoaded?: (datasetVersionId: string, label: string) => void;
  onCsvLoaded?: (csv: string, meta: { symbol: string; fromYear: number; toYear: number; rows: number }) => void;
  onDatasetsChanged?: () => void;
  compact?: boolean;
}) {
  const { success, error: toastError } = useToast();
  const [symbol, setSymbol] = useState(defaultSymbol);
  const [fromYear, setFromYear] = useState(CURRENT_YEAR - 2);
  const [toYear, setToYear] = useState(CURRENT_YEAR);
  const [phase, setPhase] = useState<'fetch' | 'upload' | 'ingest' | null>(null);
  const [lastInfo, setLastInfo] = useState<string | null>(null);

  const handleLoad = async () => {
    if (!symbol.trim() || phase) return;
    try {
      if (onCsvLoaded && !onLoaded) {
        setPhase('fetch');
        const res = await fetchLiveMarketCsv({
          symbol,
          fromYear,
          toYear,
          timeframe: '1Day',
        });
        setLastInfo(`${res.symbol} ${res.fromYear}–${res.toYear} (${res.rows} bars)`);
        onCsvLoaded(res.csv, {
          symbol: res.symbol,
          fromYear: res.fromYear,
          toYear: res.toYear,
          rows: res.rows,
        });
        success(`Loaded ${res.rows} real bars for ${res.symbol} (${res.fromYear}–${res.toYear})`);
        return;
      }
      const res = await loadLiveMarketDataset({
        symbol,
        fromYear,
        toYear,
        timeframe: '1Day',
        onPhase: setPhase,
      });
      setLastInfo(`${res.symbol} ${res.fromYear}–${res.toYear} (${res.rows} bars)`);
      onDatasetsChanged?.();
      onLoaded?.(res.datasetVersionId, res.datasetName);
      success(`Loaded ${res.rows} real bars for ${res.symbol} (${res.fromYear}–${res.toYear})`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'Could not load live market range.');
    } finally {
      setPhase(null);
    }
  };

  return (
    <div
      className={`rounded-xl border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-zinc-900 ${
        compact ? 'p-2.5' : 'p-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-400">
          <CalendarRange className="h-3.5 w-3.5" />
          <span>Live Market Range (No Dataset File Needed)</span>
        </div>
        {lastInfo && (
          <span className="rounded-full bg-profit/15 px-2 py-0.5 font-mono text-[10px] text-profit">
            Active: {lastInfo}
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value.toUpperCase())}
          placeholder="Symbol (e.g. AAPL, RELIANCE.NS)"
          aria-label="Market symbol"
          className="w-32 rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900/60 focus:outline-none"
        />

        <div className="flex items-center gap-1 text-xs">
          <span className="text-[11px] text-ink/55">From</span>
          <select
            value={fromYear}
            onChange={(e) => {
              const y = Number(e.target.value);
              setFromYear(y);
              if (y > toYear) setToYear(y);
            }}
            aria-label="From year"
            className="rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-zinc-900 px-2 py-1.5 font-mono text-xs text-ink focus:border-emerald-900/60 focus:outline-none"
          >
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-ink/55">To</span>
          <select
            value={toYear}
            onChange={(e) => {
              const y = Number(e.target.value);
              setToYear(y);
              if (y < fromYear) setFromYear(y);
            }}
            aria-label="To year"
            className="rounded-lg border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-zinc-900 px-2 py-1.5 font-mono text-xs text-ink focus:border-emerald-900/60 focus:outline-none"
          >
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleLoad}
          disabled={Boolean(phase) || !symbol.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-900/90 disabled:opacity-50"
        >
          {phase ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>
                {phase === 'fetch'
                  ? 'Fetching live bars…'
                  : phase === 'upload'
                    ? 'Uploading…'
                    : 'Registering…'}
              </span>
            </>
          ) : (
            <>
              <DownloadCloud className="h-3.5 w-3.5" />
              <span>Use Live Data</span>
            </>
          )}
        </button>
      </div>

      {!compact && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-ink/45">Quick symbols:</span>
          {QUICK_SYMBOLS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSymbol(s)}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition ${
                symbol === s
                  ? 'border-emerald-900/40 bg-emerald-900/15 text-emerald-900 dark:text-emerald-400'
                  : 'border-ink/10 text-ink/60 hover:border-ink/25'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
