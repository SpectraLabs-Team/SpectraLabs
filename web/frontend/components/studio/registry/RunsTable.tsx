'use client';

import { useState } from 'react';
import { Columns, Download, Search, X } from 'lucide-react';
import { MetricLabel } from '@/components/ui/MetricInfo';
import type { Run } from '../ExperimentRegistry';

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

function exportRunsCsv(rows: Run[]) {
  const esc = (raw: string) => {
    const v = /^[=+\-@\t\r]/.test(raw) && !/^-?\d+(\.\d+)?$/.test(raw) ? `'${raw}` : raw;
    return v.includes(',') || v.includes('"') || v.includes('\n') ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const header = ['id', 'status', 'strategy', 'params', 'dataset_id', 'sharpe', 'total_return', 'max_drawdown', 'n_obs', 'date'];
  const lines = rows.map((r) => [
    r.id,
    r.status,
    r.strategy,
    Object.entries(r.params ?? {}).map(([k, v]) => `${k}=${v}`).join(' '),
    r.dataset_id ?? '',
    Number.isFinite(r.metrics?.sharpe) ? r.metrics.sharpe.toFixed(4) : '',
    Number.isFinite(r.metrics?.total_return) ? r.metrics.total_return.toFixed(6) : '',
    Number.isFinite(r.metrics?.max_drawdown) ? r.metrics.max_drawdown.toFixed(6) : '',
    r.n_obs != null ? String(r.n_obs) : '',
    new Date(r.recorded_ts / 1e6).toISOString().slice(0, 10),
  ].map(esc).join(','));
  const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mathvest-runs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RunsTable({
  myRunsOnly,
  onToggleMyRuns,
  hasExperiment,
  runs,
  filteredRuns,
  openRun,
  onSelectRun,
  compareIds,
  onToggleCompare,
  onOpenCompare,
  searchQuery,
  onSearchQueryChange,
  strategyFilter,
  onStrategyFilterChange,
  minSharpe,
  onMinSharpeChange,
  onlyProfitable,
  onOnlyProfitableChange,
  onReproduceRun,
  onHideRun,
  nextCursor,
  onLoadMore,
}: {
  myRunsOnly: boolean;
  onToggleMyRuns: () => void;
  hasExperiment: boolean;
  runs: Run[];
  filteredRuns: Run[];
  openRun: string;
  onSelectRun: (id: string) => void;
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  onOpenCompare: () => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  strategyFilter: string;
  onStrategyFilterChange: (value: string) => void;
  minSharpe: string;
  onMinSharpeChange: (value: string) => void;
  onlyProfitable: boolean;
  onOnlyProfitableChange: (value: boolean) => void;
  onReproduceRun: (run: Run) => void;
  onHideRun: (id: string) => void;
  nextCursor: string | null;
  onLoadMore: () => void;
}) {
  const [confirmHideId, setConfirmHideId] = useState<string | null>(null);
  const [confirmBulkHide, setConfirmBulkHide] = useState(false);
  const selectedRuns = filteredRuns.filter((r) => compareIds.includes(r.id));
  const exportTarget = selectedRuns.length > 0 ? selectedRuns : filteredRuns;

  return (
    <div data-tour="registry-runs" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-ink">
            {myRunsOnly ? 'My runs' : 'Runs'}{' '}
            {(myRunsOnly || hasExperiment) && (
              <span className="font-mono text-xs text-ink/40">· {filteredRuns.length} of {runs.length}</span>
            )}
          </h2>
          {compareIds.length > 0 && (
            <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 font-mono text-[11px] text-emerald-900 dark:text-emerald-400 font-semibold">
              {compareIds.length}/2 selected
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {compareIds.length === 2 && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1 text-xs font-semibold text-white dark:bg-emerald-700 shadow-sm hover:brightness-110 transition active:scale-95"
            >
              <Columns className="h-3.5 w-3.5" /> Compare 2 Runs
            </button>
          )}

          {selectedRuns.length > 0 && (
            confirmBulkHide ? (
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmBulkHide(false);
                    for (const r of selectedRuns) onHideRun(r.id);
                  }}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-400 transition hover:bg-rose-500/20"
                >
                  Confirm Hide ({selectedRuns.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBulkHide(false)}
                  className="rounded-lg border border-ink/10 px-2 py-1 text-xs text-ink/55 hover:bg-ink/[0.05] hover:text-ink transition"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmBulkHide(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1 text-xs font-medium text-ink/70 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-400 transition"
                title="Hide all selected runs"
              >
                Hide Selected ({selectedRuns.length})
              </button>
            )
          )}

          <button
            type="button"
            disabled={!exportTarget.length}
            onClick={() => exportRunsCsv(exportTarget)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1 text-xs font-medium text-ink/70 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition"
            title={selectedRuns.length > 0 ? 'Export selected runs as CSV' : 'Export filtered runs as CSV'}
          >
            <Download className="h-3.5 w-3.5" /> {selectedRuns.length > 0 ? `Export Selected (${selectedRuns.length})` : 'Export CSV'}
          </button>

          <button
            type="button"
            onClick={onToggleMyRuns}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              myRunsOnly
                ? 'border-emerald-900/40 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-400'
                : 'border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 text-ink/70 hover:bg-zinc-100 dark:bg-zinc-800'
            }`}
            aria-pressed={myRunsOnly}
          >
            {myRunsOnly ? 'Show all runs' : 'My runs'}
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 bg-white/60 p-2.5 dark:bg-black/20">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink/40" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search by strategy, dataset, params (fast=10), tags..."
            className="w-full rounded-lg border border-ink/10 bg-transparent pl-8 pr-7 py-1 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-900/40 dark:focus:border-emerald-500/40 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              className="absolute right-2 top-2 text-ink/40 hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <select
          value={strategyFilter}
          onChange={(e) => onStrategyFilterChange(e.target.value)}
          className="rounded-lg border border-ink/10 bg-transparent px-2.5 py-1 text-xs text-ink/80 focus:border-emerald-900/40 dark:focus:border-emerald-500/40 focus:outline-none"
        >
          <option value="">All Strategies</option>
          {Array.from(new Set(runs.map((r) => r.strategy))).filter(Boolean).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <input
          type="number"
          step="0.1"
          value={minSharpe}
          onChange={(e) => onMinSharpeChange(e.target.value)}
          placeholder="Min Sharpe"
          className="w-28 rounded-lg border border-ink/10 bg-transparent px-2.5 py-1 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-900/40 dark:focus:border-emerald-500/40 focus:outline-none"
        />

        <label className="flex shrink-0 whitespace-nowrap items-center gap-1.5 text-xs text-ink/70 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={onlyProfitable}
            onChange={(e) => onOnlyProfitableChange(e.target.checked)}
            className="rounded border-ink/20 accent-emerald-700"
          />
          Profitable only
        </label>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-xs">
          <thead className="border-b border-ink/10 text-ink/45"><tr>
            <th className="py-2 pl-2 pr-2 w-8 text-center">
              <span className="sr-only">Compare</span>
            </th>
            <th className="py-2 pr-3 font-medium">Status / ID</th>
            <th className="py-2 pr-3 font-medium">Strategy</th>
            <th className="py-2 pr-3 font-medium">Parameters</th>
            <th className="py-2 pr-3 font-medium">Dataset</th>
            <th className="py-2 pr-3 font-medium"><MetricLabel metric="sharpe_ratio">Sharpe</MetricLabel></th>
            <th className="py-2 pr-3 font-medium"><MetricLabel metric="total_return">Return</MetricLabel></th>
            <th className="py-2 pr-3 font-medium"><MetricLabel metric="max_drawdown">Drawdown</MetricLabel></th>
            <th className="py-2 pr-3 font-medium">Date</th>
            <th className="py-2 text-right font-medium pr-2">Action</th>
          </tr></thead>
          <tbody className="divide-y divide-ink/[0.06]">
            {filteredRuns.map((run) => {
              const done = run.status === 'succeeded';
              const isComparing = compareIds.includes(run.id);
              return (
                <tr key={run.id} onClick={() => onSelectRun(run.id)} aria-selected={openRun === run.id}
                  className={`cursor-pointer transition hover:bg-zinc-50 dark:bg-zinc-800/60 ${openRun === run.id ? 'bg-emerald-50 dark:bg-emerald-950/40' : ''}`}>
                  <td className="py-3 pl-2 pr-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isComparing}
                      onChange={() => onToggleCompare(run.id)}
                      title="Select run for side-by-side comparison (up to 2)"
                      className="rounded border-ink/20 accent-emerald-700 cursor-pointer"
                    />
                  </td>
                  <td className="py-3 pr-3">
                    <button type="button" onClick={(event) => { event.stopPropagation(); onSelectRun(run.id); }} className="text-left">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          run.status === 'succeeded'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                            : run.status === 'failed'
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              : 'bg-ink/[0.08] text-ink/75'
                        }`}
                      >
                        {run.status}
                      </span>
                      <span className="mt-0.5 block whitespace-nowrap font-mono text-[10px] text-ink/40">{run.id.slice(0, 12)}</span>
                    </button>
                  </td>
                  <td className="py-3 pr-3 text-ink/70">{run.strategy}</td>
                  <td className="py-3 pr-3 font-mono text-ink/70">{Object.entries(run.params ?? {}).map(([k, v]) => `${k}=${v}`).join(' ')}</td>
                  <td className="py-3 pr-3 font-mono text-ink/50" title={run.dataset_id}>{run.dataset_id ? run.dataset_id.slice(0, 10) : '—'}</td>
                  <td className="py-3 pr-3 font-mono text-ink whitespace-nowrap">
                    {done && Number.isFinite(run.metrics?.sharpe) ? run.metrics.sharpe.toFixed(3) : '—'}
                    {done && Number.isFinite(run.metrics?.sharpe) && run.n_obs != null && run.n_obs > 0 && run.n_obs < 60 && (
                      <span
                        title={`Small sample size (${run.n_obs} returns) — Sharpe ratio may be noisy`}
                        className="ml-1.5 rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 text-[9px] text-ink/55"
                      >
                        n={run.n_obs}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-mono text-ink">{done && Number.isFinite(run.metrics?.total_return) ? pct(run.metrics.total_return) : '—'}</td>
                  <td className="py-3 pr-3 font-mono text-ink">{done && Number.isFinite(run.metrics?.max_drawdown) ? pct(run.metrics.max_drawdown) : '—'}</td>
                  <td className="py-3 pr-3 font-mono text-ink/50 whitespace-nowrap">{new Date(run.recorded_ts / 1e6).toISOString().slice(0, 10)}</td>
                  <td className="py-3 text-right pr-2">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onReproduceRun(run);
                        }}
                        className="rounded border border-emerald-900/30 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-400 transition hover:bg-emerald-900/15 dark:hover:bg-emerald-500/20"
                        title="Fork parameters and reproduce run"
                      >
                        Fork &amp; Run
                      </button>
                      {confirmHideId === run.id ? (
                        <span className="inline-flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmHideId(null);
                              onHideRun(run.id);
                            }}
                            className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400 transition hover:bg-rose-500/20"
                            title="Confirm hiding this run"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmHideId(null)}
                            className="rounded border border-ink/10 px-1.5 py-0.5 text-[11px] text-ink/55 hover:bg-ink/[0.05] hover:text-ink transition"
                            title="Cancel hiding this run"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setConfirmHideId(run.id);
                          }}
                          className="rounded border border-ink/10 px-2 py-0.5 text-[11px] text-ink/60 hover:bg-ink/[0.05] hover:text-ink transition"
                          title="Hide run"
                        >
                          Hide
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!filteredRuns.length && (
        <p className="py-6 text-center text-sm text-ink/45">
          {runs.length > 0
            ? 'No runs match the current search / filter criteria.'
            : myRunsOnly
            ? 'No runs recorded by you yet.'
            : hasExperiment
            ? 'No backtest runs recorded for this experiment yet.'
            : 'No runs recorded in this workspace yet. Select an experiment to view its runs.'}
        </p>
      )}
      {nextCursor && (
        <button type="button" onClick={onLoadMore} className="btn-secondary mt-3 w-full text-xs">
          Load more runs
        </button>
      )}
    </div>
  );
}
