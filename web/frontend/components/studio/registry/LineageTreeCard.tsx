'use client';

import { GitFork, Plus } from 'lucide-react';
import type { Experiment } from '../ExperimentRegistry';

export function LineageTreeCard({
  lineage,
  items,
  selected,
  selectedExperiment,
  childExperiments,
  onSelect,
  onFork,
}: {
  lineage: string[];
  items: Experiment[];
  selected: string;
  selectedExperiment: Experiment;
  childExperiments: Experiment[];
  onSelect: (id: string) => void;
  onFork: (exp: Experiment) => void;
}) {
  return (
    <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 text-xs shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <GitFork className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" /> Lineage Tree
        </span>
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] text-ink/50">
            {lineage.length === 1 ? 'Root node' : `${lineage.length} generations`}
          </span>
          <button
            type="button"
            onClick={() => onFork(selectedExperiment)}
            className="inline-flex items-center gap-1 rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-emerald-900/30 hover:text-emerald-900 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400"
            title="Branch a new child experiment from the current one"
          >
            <Plus className="h-3 w-3" /> Fork / Branch
          </button>
        </div>
      </div>

      {/* Ancestor generation pipeline */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {lineage.map((id, idx) => {
          const item = items.find((e) => e.id === id);
          const label = item ? item.name : id.slice(0, 8);
          const isCurrent = id === selected;
          const isRoot = idx === 0;
          const genNumber = idx + 1;
          return (
            <div key={id} className="flex items-center gap-2">
              {idx > 0 && <span className="text-ink/30">→</span>}
              {isCurrent ? (
                <div
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-900/25 dark:border-emerald-500/30 bg-white dark:bg-zinc-900 px-3 py-1.5 font-medium text-ink shadow-xs"
                  title={`Current experiment: ${id}`}
                >
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-900 dark:text-emerald-400">
                    Gen {genNumber}
                  </span>
                  <span className="font-semibold text-ink">{label}</span>
                  <span className="text-ink/25">·</span>
                  <span className="text-[11px] text-ink/55">
                    {item?.run_count ?? 0} {(item?.run_count ?? 0) === 1 ? 'run' : 'runs'}
                  </span>
                  <span className="rounded-full bg-emerald-900 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">
                    current
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect(id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1.5 text-ink/75 transition hover:border-ink/20 hover:bg-zinc-100 dark:bg-zinc-800 hover:text-ink"
                  title={`Navigate to ancestor: ${id}`}
                >
                  <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 font-mono text-[9px] text-ink/45">
                    {isRoot ? 'Root' : `Gen ${genNumber}`}
                  </span>
                  <span>{label}</span>
                  <span className="font-mono text-[9.5px] text-ink/40">
                    ({item?.run_count ?? 0})
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Child branch derivations if any exist */}
      {childExperiments.length > 0 && (
        <div className="mt-3 pt-3 border-t border-ink/10">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink/45">
            <span className="text-emerald-900 dark:text-emerald-400">↳</span> Child branches ({childExperiments.length})
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {childExperiments.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => onSelect(child.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1 text-ink/75 transition hover:border-emerald-900/30 dark:hover:border-emerald-500/30 hover:bg-emerald-50 dark:bg-emerald-950/40 hover:text-emerald-900 dark:hover:text-emerald-400"
                title={`Navigate to child branch: ${child.name}`}
              >
                <span className="font-medium">{child.name}</span>
                <span className="font-mono text-[9.5px] text-ink/40">
                  ({child.run_count} {child.run_count === 1 ? 'run' : 'runs'})
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
