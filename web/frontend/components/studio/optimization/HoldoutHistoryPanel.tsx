'use client';

import { Lock } from 'lucide-react';
import { DataFreshnessBadge } from '@/components/ui/DataFreshnessBadge';

export interface HoldoutHistoryItem {
  id: string;
  evaluation_num: number;
  dsr?: number | null;
  metrics?: { sharpe?: number; total_return?: number } | null;
  evaluated_at: string;
}

export interface HoldoutHistoryPanelProps {
  history: HoldoutHistoryItem[];
}

export function HoldoutHistoryPanel({ history }: HoldoutHistoryPanelProps) {
  if (history.length === 0) return null;
  return (
    <div
      className="rounded-2xl border border-emerald-900/40 dark:border-emerald-500/40/30 bg-emerald-900/5 p-5 shadow-xs"
      aria-label="Sweep Holdout History"
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-400">
            <Lock className="h-4 w-4" />
            Holdout Vault History ({history.length} unlock{history.length === 1 ? '' : 's'})
          </h3>
          <p className="mt-0.5 text-xs text-ink/60">
            Audited out-of-sample holdout evaluations for this target dataset and strategy.
          </p>
        </div>
        <DataFreshnessBadge status="historical" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {history.map((evalItem) => (
          <div
            key={evalItem.id}
            className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-3.5 text-xs shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink">Unlock #{evalItem.evaluation_num}</span>
              <span className="rounded bg-emerald-900/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-900 dark:text-emerald-400">
                DSR: {evalItem.dsr != null ? `${(evalItem.dsr * 100).toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-ink/60">
              <div>
                <span className="text-[10px] uppercase text-ink/60">Holdout Sharpe</span>
                <p className="font-mono font-medium text-ink">
                  {typeof evalItem.metrics?.sharpe === 'number' ? evalItem.metrics.sharpe.toFixed(2) : '—'}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-ink/60">Total Return</span>
                <p className="font-mono font-medium text-ink">
                  {typeof evalItem.metrics?.total_return === 'number'
                    ? `${(evalItem.metrics.total_return * 100).toFixed(1)}%`
                    : '—'}
                </p>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-ink/[0.04] pt-2 text-[10px] text-ink/65">
              <span>Evaluated</span>
              <span>{new Date(evalItem.evaluated_at).toLocaleDateString()}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
