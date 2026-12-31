'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { InfoTip } from '@/components/ui/MetricInfo';
import { cn } from '@/lib/utils';

const FRED_ATTRIBUTION_FALLBACK =
  'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.';
const FRED_TERMS_FALLBACK = 'https://fred.stlouisfed.org/docs/api/terms_of_use.html';

interface FredSeriesItem {
  id: 'BAMLC0A0CM' | 'BAMLH0A0HYM2' | 'DGS2' | 'DGS10' | string;
  label: string;
  unit: 'pct' | 'bps' | 'index';
  value: number | null;
  previousValue?: number | null;
  delta?: number | null;
  date: string | null;
  source?: string;
  dataStatus?: 'fresh' | 'stale' | 'missing' | 'restricted' | 'error';
}

interface FredResponse {
  status: 'live' | 'unconfigured' | 'error';
  source: string;
  attribution?: string;
  terms_url?: string;
  message?: string;
  retrieved_at: string;
  series: FredSeriesItem[];
}

function formatValue(s: FredSeriesItem): string {
  if (s.dataStatus === 'restricted') return 'Restricted';
  if (s.value == null) return '—';
  if (s.unit === 'bps') return `${s.value} bps`;
  return `${s.value.toFixed(2)}%`;
}

function formatDelta(s: FredSeriesItem): string | null {
  if (s.delta == null || s.delta === 0) return null;
  const sign = s.delta > 0 ? '+' : '';
  return s.unit === 'bps' ? `${sign}${s.delta}` : `${sign}${s.delta.toFixed(2)}%`;
}

export function LiveFredSpreadsStrip() {
  const [data, setData] = useState<FredResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/macro/credit-spreads');
      const json = (await res.json()) as FredResponse;
      setData(json);
    } catch {
      setData({
        status: 'error',
        source: 'FRED (St. Louis Fed)',
        message: 'Unable to load live FRED spreads.',
        retrieved_at: new Date().toISOString(),
        series: [],
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, []);

  const dgs2 = data?.series.find((s) => s.id === 'DGS2')?.value ?? null;
  const dgs10 = data?.series.find((s) => s.id === 'DGS10')?.value ?? null;
  const slopeBps = dgs2 != null && dgs10 != null ? Math.round((dgs10 - dgs2) * 100) : null;
  const latestObsDate = data?.series.find((s) => s.date)?.date ?? null;
  const syncedLabel = data?.retrieved_at ? data.retrieved_at.slice(11, 16) : null;

  return (
    <div className="rounded-xl border border-[#DDE5DF] bg-white px-4 py-3 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider',
              data?.status === 'live'
                ? 'bg-emerald-900 text-white dark:bg-emerald-700'
                : 'border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200',
            )}
          >
            {data?.status === 'live' ? 'Live · FRED' : data?.status === 'unconfigured' ? 'FRED Key Unset' : 'FRED'}
          </span>
          {data?.status === 'live' ? (
            <div className="flex flex-wrap items-center gap-4 text-xs">
              {data.series.map((s) => {
                const delta = formatDelta(s);
                return (
                  <span key={s.id} className="inline-flex items-center gap-1.5" title={s.source}>
                    <span className="text-ink/55">{s.label}</span>
                    <span
                      className={cn(
                        'font-mono font-semibold tabular-nums',
                        s.dataStatus === 'restricted' ? 'text-amber-700 dark:text-amber-400' : 'text-ink',
                      )}
                    >
                      {formatValue(s)}
                    </span>
                    {delta && (
                      <span
                        className={cn(
                          'font-mono text-[10.5px] tabular-nums',
                          s.unit === 'bps' && s.delta != null && s.delta > 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400',
                        )}
                      >
                        {delta}
                      </span>
                    )}
                  </span>
                );
              })}
              {slopeBps != null && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-ink/55">2s10s</span>
                  <InfoTip metric="yield_curve_2s10s" />
                  <span
                    className={cn(
                      'font-mono font-semibold tabular-nums',
                      slopeBps < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400',
                    )}
                  >
                    {slopeBps >= 0 ? `+${slopeBps}` : slopeBps} bps
                  </span>
                </span>
              )}
            </div>
          ) : (
            <span className="text-xs text-ink/65">
              {data?.message ?? 'Loading live macro credit spreads from St. Louis Fed (FRED)…'}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh FRED credit spreads"
          className="inline-flex items-center gap-1 rounded-lg border border-ink/15 px-2.5 py-1 text-[11px] font-medium text-ink/75 transition hover:bg-ink/[0.04] hover:text-ink disabled:opacity-50"
        >
          <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
          Refresh
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#DDE5DF]/70 pt-2 text-[10.5px] text-ink/50 dark:border-ink/10">
        <span>
          {data?.attribution ?? FRED_ATTRIBUTION_FALLBACK}{' '}
          <a
            href={data?.terms_url ?? FRED_TERMS_FALLBACK}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-ink/25 transition hover:text-emerald-900 dark:hover:text-emerald-400"
          >
            FRED API Terms
          </a>
        </span>
        {(latestObsDate || syncedLabel) && (
          <span className="font-mono tabular-nums">
            {latestObsDate ? `Obs: ${latestObsDate}` : ''}
            {latestObsDate && syncedLabel ? ' · ' : ''}
            {syncedLabel ? `Checked: ${syncedLabel} UTC` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
