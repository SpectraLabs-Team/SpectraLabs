import { followIngest, ingest, uploadFile, type IngestResult, type IngestSettings } from '@/lib/datasets';
import { SAMPLE_COLUMNS } from '@/lib/sampleCsv';

export interface LiveMarketBar {
  t?: number | string;
  o?: number;
  h?: number;
  l?: number;
  c?: number;
  v?: number;
  time?: number | string;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
}

export interface LiveMarketLoadResult {
  datasetVersionId: string;
  datasetName: string;
  rows: number;
  symbol: string;
  fromYear: number;
  toYear: number;
  source: string;
}

const LIVE_INGEST_SETTINGS: IngestSettings = {
  delimiter: ',',
  time_format: 'iso8601',
  utc_offset_minutes: 0,
  timezone: 'UTC',
  exchange: null,
  columns: { ...SAMPLE_COLUMNS },
  default_symbol: null,
  skip_bad_rows: true,
  quality: { gap_factor: 15, outlier_z: 15, stale_run: 15 },
};

function toIsoTimestamp(time: number | string): string {
  const fmt = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (typeof time === 'number') {
    const ms = time > 1e12 ? time : time * 1000;
    return fmt(new Date(ms));
  }
  const d = new Date(time);
  return Number.isNaN(d.getTime()) ? String(time) : fmt(d);
}

export interface LiveMarketCsvResult {
  csv: string;
  rows: number;
  symbol: string;
  fromYear: number;
  toYear: number;
  timeframe: string;
  source: string;
}

export async function fetchLiveMarketCsv(opts: {
  symbol: string;
  fromYear: number;
  toYear: number;
  timeframe?: string;
  signal?: AbortSignal;
}): Promise<LiveMarketCsvResult> {
  const sym = opts.symbol.trim().toUpperCase();
  const fromYear = Math.min(opts.fromYear, opts.toYear);
  const toYear = Math.max(opts.fromYear, opts.toYear);
  const timeframe = opts.timeframe ?? '1Day';

  const res = await fetch(
    `/api/paper/market/bars?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(timeframe)}&fromYear=${fromYear}&toYear=${toYear}`,
    { signal: opts.signal, cache: 'no-store' }
  );
  const data = (await res.json().catch(() => ({}))) as {
    bars?: LiveMarketBar[];
    source?: string;
    error?: string;
  };
  if (!res.ok || !Array.isArray(data.bars) || data.bars.length === 0) {
    throw new Error(data.error || `No live market bars returned for ${sym} (${fromYear}-${toYear}).`);
  }

  const normalized = data.bars
    .map((b) => {
      const rawTime = b.t ?? b.time;
      const open = b.o ?? b.open;
      const high = b.h ?? b.high;
      const low = b.l ?? b.low;
      const close = b.c ?? b.close;
      const volume = b.v ?? b.volume ?? 1000;
      if (
        rawTime == null ||
        typeof open !== 'number' ||
        typeof high !== 'number' ||
        typeof low !== 'number' ||
        typeof close !== 'number' ||
        !Number.isFinite(open) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low) ||
        !Number.isFinite(close)
      ) {
        return null;
      }
      const ts = toIsoTimestamp(rawTime);
      const ms = Date.parse(ts);
      if (Number.isNaN(ms)) return null;
      return {
        ms,
        ts,
        open,
        high: Math.max(high, open, close),
        low: Math.min(low, open, close),
        close,
        volume: Math.max(1, Math.round(volume)),
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => a.ms - b.ms);

  // Deduplicate identical timestamps so strict ingest validation passes cleanly
  const r4 = (n: number) => Number(n.toFixed(4));
  const seenTs = new Set<string>();
  const lines = ['timestamp,symbol,open,high,low,close,volume'];
  for (const row of normalized) {
    if (seenTs.has(row.ts)) continue;
    seenTs.add(row.ts);
    lines.push(`${row.ts},${sym},${r4(row.open)},${r4(row.high)},${r4(row.low)},${r4(row.close)},${row.volume}`);
  }

  if (lines.length <= 1) {
    throw new Error(`Live bars for ${sym} (${fromYear}-${toYear}) contained no valid OHLCV rows.`);
  }

  return {
    csv: `${lines.join('\n')}\n`,
    rows: lines.length - 1,
    symbol: sym,
    fromYear,
    toYear,
    timeframe,
    source: data.source || 'live',
  };
}

export async function loadLiveMarketDataset(opts: {
  symbol: string;
  fromYear: number;
  toYear: number;
  timeframe?: string;
  onPhase?: (phase: 'fetch' | 'upload' | 'ingest') => void;
  signal?: AbortSignal;
}): Promise<LiveMarketLoadResult> {
  opts.onPhase?.('fetch');
  const { csv, rows, symbol: sym, fromYear, toYear, timeframe, source } = await fetchLiveMarketCsv(opts);

  const datasetName = `${sym} (${fromYear}-${toYear} ${timeframe})`;
  const filename = `${sym.replace(/[^A-Z0-9._-]/g, '_')}_${fromYear}_${toYear}.csv`;
  const file = new File([csv], filename, { type: 'text/csv' });

  opts.onPhase?.('upload');
  const upload = await uploadFile(file, () => undefined, opts.signal);

  opts.onPhase?.('ingest');
  const job = await ingest({
    upload_id: upload.id,
    dataset_name: datasetName,
    settings: LIVE_INGEST_SETTINGS,
  });
  const done = await followIngest(job.id, () => undefined, opts.signal);
  if (!done || done.status !== 'succeeded' || !done.result || !('dataset_version_id' in done.result)) {
    const rejectedReason =
      done?.result && typeof done.result === 'object' && 'error' in done.result && typeof (done.result as { error?: unknown }).error === 'string'
        ? (done.result as { error: string }).error
        : undefined;
    const jobReason =
      done && 'error' in done && typeof (done as { error?: unknown }).error === 'string'
        ? (done as { error: string }).error
        : undefined;
    const detail = rejectedReason || jobReason || (done ? `status: ${done.status}` : 'no response from worker');
    console.warn('[liveMarketDataset] ingest failed:', { sym, fromYear, toYear, done });
    throw new Error(`Failed to ingest live bars for ${sym} (${fromYear}-${toYear}): ${detail}`);
  }

  const result = done.result as unknown as IngestResult;
  return {
    datasetVersionId: result.dataset_version_id,
    datasetName: result.dataset_name || datasetName,
    rows: result.rows || rows,
    symbol: sym,
    fromYear,
    toYear,
    source,
  };
}
