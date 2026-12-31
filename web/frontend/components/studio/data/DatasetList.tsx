'use client';

import { useMemo, useState } from 'react';
import { Database, RefreshCw, Search, Sparkles, Upload } from 'lucide-react';
import type { DatasetSummary } from '@/lib/datasets';
import { ErrorNote, Spinner } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import { ago, bytes, int, range } from './format';

/** The workspace's datasets: name, versions, symbols, date range, rows, last updated. */
export function DatasetList({
  items,
  error,
  loading,
  selectedId,
  canEdit,
  onSelect,
  onRefresh,
  onUpload,
  uploading = false,
  onLoadSamples,
  loadingSamples,
  missingSamplesCount = 0,
}: {
  items: DatasetSummary[] | null;
  error: string;
  loading: boolean;
  selectedId: string | null;
  canEdit: boolean;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  onUpload: () => void;
  uploading?: boolean;
  onLoadSamples?: () => void;
  loadingSamples?: boolean;
  missingSamplesCount?: number;
}) {
  const [query, setQuery] = useState('');
  const filteredItems = useMemo(() => {
    if (!items) return null;
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description && d.description.toLowerCase().includes(q)) ||
        d.symbols.some((sym) => sym.toLowerCase().includes(q)),
    );
  }, [items, query]);

  return (
    <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-ink/[0.06] px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Database className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Datasets
        </h2>
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-ghost" onClick={onRefresh} disabled={loading} aria-label="Refresh datasets">
            {loading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
          </button>
          {canEdit && missingSamplesCount > 0 && onLoadSamples && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-emerald-900/40 dark:bg-zinc-900 dark:hover:border-emerald-400/40"
              onClick={onLoadSamples}
              disabled={loadingSamples}
              title="Load built-in synthetic datasets (Uptrend, Crash & recovery, Sideways range)"
            >
              {loadingSamples ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />}
              {loadingSamples ? 'Loading samples…' : `Load sample datasets (${missingSamplesCount})`}
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
              onClick={onUpload}
            >
              <Upload className="h-3.5 w-3.5" /> {uploading ? 'Upload open' : 'Upload CSV'}
            </button>
          )}
        </div>
      </div>
      {error && !items?.length && (
        <div className="p-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {items === null && !error ? (
        <div className="flex justify-center p-8">
          <Spinner />
        </div>
      ) : items?.length === 0 ? (
        <div className="flex flex-col items-center gap-2 p-8 text-center text-[12.5px] text-ink/55">
          <Database className="h-5 w-5 text-ink/30" />
          No datasets in this workspace yet.
          {canEdit ? (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
              {onLoadSamples && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
                  onClick={onLoadSamples}
                  disabled={loadingSamples}
                >
                  {loadingSamples ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {loadingSamples ? 'Loading 3 sample datasets…' : 'Load 3 sample datasets'}
                </button>
              )}
              <button type="button" className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:border-emerald-900/40 dark:bg-zinc-900 dark:hover:border-emerald-400/40" onClick={onUpload}>
                <Upload className="h-3.5 w-3.5" /> Upload CSV
              </button>
            </div>
          ) : (
            <span className="text-[11.5px] text-ink/45">An editor of the workspace can upload one.</span>
          )}
        </div>
      ) : (
        filteredItems && (
          <div className="overflow-x-auto">
            {items && items.length > 0 && (
              <div className="border-b border-ink/[0.05] px-4 py-2">
                <div className="relative max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink/40" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter by name or symbol…"
                    aria-label="Filter datasets"
                    className="w-full rounded-lg border border-ink/10 bg-zinc-50 py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-700 focus:outline-none dark:focus:border-emerald-400"
                  />
                </div>
              </div>
            )}
            <table className="w-full min-w-[720px] text-left text-[12px]" aria-label="Datasets">
              <thead className="text-ink/45">
                <tr>
                  {['Name', 'Versions', 'Symbols', 'Date range', 'Rows', 'Size', 'Updated'].map((h) => (
                    <th key={h} className="whitespace-nowrap px-4 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => onSelect(d.id)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(d.id)}
                    tabIndex={0}
                    aria-selected={d.id === selectedId}
                    className={cn('cursor-pointer border-t border-ink/[0.05] transition', d.id === selectedId ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : 'hover:bg-ink/[0.03]')}
                  >
                    <td className="px-4 py-2.5">
                      <div className="max-w-[280px] truncate font-medium text-ink" title={d.name}>{d.name}</div>
                      {d.description && <div className="max-w-[260px] truncate text-[11px] text-ink/45">{d.description}</div>}
                    </td>
                    <td className="num tabular-nums whitespace-nowrap px-4 py-2.5 text-ink/70">{d.latest_version ? `v${d.latest_version}` : '—'}{d.version_count > 1 ? <span className="text-ink/40"> of {d.version_count}</span> : null}</td>
                    <td className="px-4 py-2.5 text-ink/70">
                      <span className="block max-w-[180px] truncate" title={d.symbols.join(', ')}>
                        {d.symbols.length > 4 ? `${d.symbols.slice(0, 4).join(', ')} +${d.symbols.length - 4}` : d.symbols.join(', ') || '—'}
                      </span>
                    </td>
                    <td className="num tabular-nums whitespace-nowrap px-4 py-2.5 text-ink/60">{range(d.first_ts, d.last_ts)}</td>
                    <td className="num tabular-nums px-4 py-2.5 text-ink/70">{int(d.row_count)}</td>
                    <td className="num tabular-nums whitespace-nowrap px-4 py-2.5 text-ink/50">{bytes(d.byte_size)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink/50">{d.updated_at ? ago(d.updated_at) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </section>
  );
}
