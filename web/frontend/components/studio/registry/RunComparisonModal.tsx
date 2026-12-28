'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { Run } from '../ExperimentRegistry';

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

export function RunComparisonModal({
  compareRuns,
  onClose,
  onReproduce,
}: {
  compareRuns: Run[];
  onClose: () => void;
  onReproduce: (run: Run) => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (compareRuns.length !== 2) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl rounded-2xl border border-ink/15 bg-white p-6 shadow-2xl dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-ink/10 pb-4">
          <div>
            <h3 className="text-base font-bold text-ink">Side-by-Side Run Comparison</h3>
            <p className="text-xs text-ink/55">Comparing two backtest runs across parameters and key risk-adjusted metrics.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink/40 hover:bg-zinc-100 dark:bg-zinc-800 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4">
          {compareRuns.map((r, idx) => {
            const other = compareRuns[1 - idx];
            const higherSharpe = (r.metrics?.sharpe ?? -Infinity) > (other.metrics?.sharpe ?? -Infinity);
            const higherReturn = (r.metrics?.total_return ?? -Infinity) > (other.metrics?.total_return ?? -Infinity);
            const lowerDD = (r.metrics?.max_drawdown ?? Infinity) < (other.metrics?.max_drawdown ?? Infinity);
            return (
              <div key={r.id} className="rounded-xl border border-ink/10 bg-ink/[0.02] p-4 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">Run {idx + 1}</span>
                  <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-ink/60">{r.id.slice(0, 12)}</span>
                </div>

                <div className="space-y-1.5 border-t border-ink/10 pt-2 font-mono text-[11px]">
                  <div className="flex justify-between text-ink/70">
                    <span>Strategy:</span>
                    <span className="font-semibold text-ink">{r.strategy}</span>
                  </div>
                  <div className="flex justify-between text-ink/70">
                    <span>Dataset:</span>
                    <span className="truncate max-w-[140px]" title={r.dataset_id}>{r.dataset_id ? r.dataset_id.slice(0, 10) : '—'}</span>
                  </div>
                  <div className="flex justify-between text-ink/70">
                    <span>Recorded:</span>
                    <span>{new Date(r.recorded_ts / 1e6).toISOString().slice(0, 10)}</span>
                  </div>
                </div>

                <div className="border-t border-ink/10 pt-2">
                  <div className="font-semibold text-ink/60 uppercase tracking-wider text-[10px] mb-1">Parameters</div>
                  <div className="space-y-1 font-mono text-[11px]">
                    {Object.entries(r.params ?? {}).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span className="text-ink/60">{k}:</span>
                        <span className="font-semibold text-ink">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-ink/10 pt-2 space-y-1.5 font-mono">
                  <div className="font-semibold text-ink/60 uppercase tracking-wider text-[10px] mb-1">Performance</div>
                  <div className={`flex justify-between p-1.5 rounded ${higherSharpe ? 'bg-emerald-500/10 font-bold text-emerald-600 dark:text-emerald-400' : 'text-ink/70'}`}>
                    <span>Sharpe:</span>
                    <span className="inline-flex items-center gap-1.5">
                      {r.n_obs != null && r.n_obs > 0 && r.n_obs < 60 && (
                        <span
                          title={`Small sample size (${r.n_obs} returns) — Sharpe ratio may be noisy`}
                          className="rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-400"
                        >
                          n={r.n_obs}
                        </span>
                      )}
                      <span>{Number.isFinite(r.metrics?.sharpe) ? r.metrics.sharpe.toFixed(3) : '—'} {higherSharpe && '★'}</span>
                    </span>
                  </div>
                  <div className={`flex justify-between p-1.5 rounded ${higherReturn ? 'bg-emerald-500/10 font-bold text-emerald-600 dark:text-emerald-400' : 'text-ink/70'}`}>
                    <span>Total Return:</span>
                    <span>{Number.isFinite(r.metrics?.total_return) ? pct(r.metrics.total_return) : '—'} {higherReturn && '★'}</span>
                  </div>
                  <div className={`flex justify-between p-1.5 rounded ${lowerDD ? 'bg-emerald-500/10 font-bold text-emerald-600 dark:text-emerald-400' : 'text-ink/70'}`}>
                    <span>Max Drawdown:</span>
                    <span>{Number.isFinite(r.metrics?.max_drawdown) ? pct(r.metrics.max_drawdown) : '—'} {lowerDD && '★'}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReproduce(r);
                  }}
                  className="w-full mt-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-900/15 dark:hover:bg-emerald-500/20 text-emerald-900 dark:text-emerald-400 font-semibold py-1.5 text-xs transition"
                >
                  Fork &amp; Reproduce Run {idx + 1}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-4 py-1.5 text-xs font-medium text-ink/70 hover:bg-zinc-100 dark:bg-zinc-800"
          >
            Close Comparison
          </button>
        </div>
      </div>
    </div>
  );
}
