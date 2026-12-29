'use client';

import { useState } from 'react';
import { BarChart2, Check, CheckCircle2, Copy, Database, HardDrive } from 'lucide-react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GlassCard } from '@/components/ui/primitives';
import { axisDate, compactCash, fullDate } from '../backtests/format';
import type { IngestedDatasetPreview } from './ProvidersManager';

interface ChartRow {
  t: number;
  close: number;
  band: [number, number];
  volume: number;
}

interface IngestedPreviewCardProps {
  preview: IngestedDatasetPreview;
  chartRows: ChartRow[];
  chartSpan: number;
  cc: {
    grid: string;
    axis: string;
    muted: string;
    accent: string;
    tooltip: React.CSSProperties;
  };
  tick: { fill: string; fontSize: number; fontFamily?: string };
  onViewDatasets?: () => void;
  onCopySuccess: (title: string, message: string) => void;
}

export function IngestedPreviewCard({
  preview,
  chartRows,
  chartSpan,
  cc,
  tick,
  onViewDatasets,
  onCopySuccess,
}: IngestedPreviewCardProps) {
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  return (
    <GlassCard className="space-y-6 border border-emerald-500/20 !bg-white p-6 shadow-xs dark:!bg-zinc-900" data-testid="ingested-dataset-preview">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 border-b border-ink/5 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-base font-semibold text-ink">
                Ingested Dataset: {preview.datasetName}
              </h4>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                Validated &amp; Saved
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink/65">
              Successfully stored <span className="font-semibold text-ink">{preview.rows} bars</span> ({preview.timeframe}) from {preview.source} into MathVest storage.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(preview.storagePath);
              setCopiedPath(true);
              setTimeout(() => setCopiedPath(false), 2000);
              onCopySuccess('Copied Path', 'Parquet file path copied to clipboard');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-ink/[0.04] dark:bg-zinc-900"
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
      <div className="space-y-3 rounded-xl border border-ink/10 bg-zinc-50 p-4 dark:bg-zinc-800/60" data-testid="storage-location-card">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
            <span className="text-xs font-semibold text-ink">Where It Is Saved (Content-Addressed Storage)</span>
          </div>
          <span className="font-mono text-[11px] text-ink/50">
            Registered {new Date(preview.timestamp).toLocaleTimeString('en-US')}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 font-mono text-xs sm:grid-cols-2">
          <div className="space-y-1 rounded-lg border border-ink/5 bg-white p-2.5 dark:bg-zinc-900">
            <span className="block font-sans text-[10px] uppercase tracking-wider text-ink/50">
              Primary Parquet Storage Location
            </span>
            <span className="block select-all truncate font-semibold text-ink" title={preview.storagePath}>
              {preview.storagePath}
            </span>
          </div>

          <div className="space-y-1 rounded-lg border border-ink/5 bg-white p-2.5 dark:bg-zinc-900">
            <span className="block font-sans text-[10px] uppercase tracking-wider text-ink/50">
              CAS Object Reference (Content Hash)
            </span>
            <span className="block select-all truncate font-semibold text-ink" title={preview.casPath}>
              {preview.casPath}
            </span>
          </div>

          <div className="space-y-1 rounded-lg border border-ink/5 bg-white p-2.5 dark:bg-zinc-900">
            <span className="block font-sans text-[10px] uppercase tracking-wider text-ink/50">
              Registered Dataset Version ID
            </span>
            <span className="block select-all text-ink/80">{preview.datasetVersionId}</span>
          </div>

          <div className="space-y-1 rounded-lg border border-ink/5 bg-white p-2.5 dark:bg-zinc-900">
            <div className="flex items-center justify-between">
              <span className="block font-sans text-[10px] uppercase tracking-wider text-ink/50">
                SHA-256 Content Integrity Checksum
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(preview.checksum);
                  setCopiedHash(true);
                  setTimeout(() => setCopiedHash(false), 2000);
                  onCopySuccess('Copied Hash', 'SHA-256 checksum copied');
                }}
                className="flex items-center gap-0.5 text-[10px] text-emerald-900 hover:underline dark:text-emerald-400"
              >
                {copiedHash ? 'Copied' : 'Copy'}
              </button>
            </div>
            <span className="block select-all truncate font-mono text-[11px] text-ink/80" title={preview.checksum}>
              {preview.checksum}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/5 pt-2.5 text-[11px] text-ink/60">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>Storage Engine: <strong className="font-medium text-ink">{preview.storageEngine}</strong></span>
          </div>
          <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            ✓ Validated &amp; Partitioned · Ready for Backtest Engine &amp; Custom Factors
          </div>
        </div>
      </div>

      {/* Interactive Chart of the Data Ingested */}
      <div className="space-y-4 rounded-xl border border-ink/10 bg-zinc-50 p-4 dark:bg-zinc-800/60" data-testid="ingested-data-chart">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
              <BarChart2 className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-ink">{preview.symbol}</span>
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
                  {preview.timeframe}
                </span>
                <span className="text-xs text-ink/50">
                  {preview.startDate} to {preview.endDate}
                </span>
              </div>
              <div className="text-[11px] text-ink/60">
                Displaying chart of {preview.bars.length} historical bars parsed &amp; saved
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 font-mono text-xs">
            <div>
              <span className="block text-[10px] text-ink/50">Last Close</span>
              <span className="text-sm font-bold text-ink">${preview.lastPrice.toLocaleString('en-US')}</span>
            </div>
            <div>
              <span className="block text-[10px] text-ink/50">Period Return</span>
              <span className={`text-sm font-semibold ${preview.change >= 0 ? 'text-profit' : 'text-loss'}`}>
                {preview.change >= 0 ? '+' : ''}${preview.change.toFixed(2)} ({preview.changePct.toFixed(2)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-ink/5 bg-white p-2.5 font-mono text-xs dark:bg-zinc-900 sm:grid-cols-4">
          <div>
            <span className="block text-[10px] text-ink/50">First Bar Open</span>
            <span className="font-medium text-ink/80">${preview.firstPrice.toLocaleString('en-US')}</span>
          </div>
          <div>
            <span className="block text-[10px] text-ink/50">Period High</span>
            <span className="font-medium text-ink/80">${preview.maxPrice.toLocaleString('en-US')}</span>
          </div>
          <div>
            <span className="block text-[10px] text-ink/50">Period Low</span>
            <span className="font-medium text-ink/80">${preview.minPrice.toLocaleString('en-US')}</span>
          </div>
          <div>
            <span className="block text-[10px] text-ink/50">Total Volume</span>
            <span className="font-medium text-ink/80">{compactCash(preview.totalVolume)}</span>
          </div>
        </div>

        {/* Recharts Area + Volume Chart */}
        <div className="h-[280px] w-full" aria-label={`${preview.symbol} ingested data chart`}>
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
  );
}
