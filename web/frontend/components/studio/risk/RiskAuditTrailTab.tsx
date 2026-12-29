'use client';

import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RiskDecision } from '@/lib/riskCenter';

export type AuditVerdictFilter = 'all' | 'approved' | 'reduced' | 'rejected';

interface RiskAuditTrailTabProps {
  auditLogs: RiskDecision[];
  auditLimit: number;
  auditSearch: string;
  onAuditSearchChange: (value: string) => void;
  auditVerdictFilter: AuditVerdictFilter;
  onAuditVerdictFilterChange: (value: AuditVerdictFilter) => void;
  loading: boolean;
  loadingMoreAudit: boolean;
  onRefresh: () => void;
  onLoadMore: () => void;
  replayResults: Record<string, { matches: boolean }>;
  replayingIds: Record<string, boolean>;
  onReplayDecision: (id: string) => void;
}

export function RiskAuditTrailTab({
  auditLogs,
  auditLimit,
  auditSearch,
  onAuditSearchChange,
  auditVerdictFilter,
  onAuditVerdictFilterChange,
  loading,
  loadingMoreAudit,
  onRefresh,
  onLoadMore,
  replayResults,
  replayingIds,
  onReplayDecision,
}: RiskAuditTrailTabProps) {
  const q = auditSearch.trim().toLowerCase();
  const filtered = auditLogs.filter((log) => {
    if (auditVerdictFilter !== 'all' && log.verdict !== auditVerdictFilter) return false;
    if (!q) return true;
    return (
      log.symbol.toLowerCase().includes(q) ||
      (log.reasons || []).some((r) => r.toLowerCase().includes(q))
    );
  });

  const handleExportCsv = () => {
    const header = 'timestamp,symbol,side,requested_qty,approved_qty,price,verdict,reasons';
    const rows = auditLogs.map((l) => [
      new Date(l.created_at).toISOString(),
      l.symbol,
      l.side,
      l.requested_qty,
      l.approved_qty,
      l.price,
      l.verdict,
      `"${(l.reasons || []).join('; ').replace(/"/g, '""')}"`,
    ].join(','));
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'risk-audit-trail.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-semibold text-ink">Risk Decision Audit Trail</h2>
          <p className="mt-1 text-xs text-ink/60">
            Immutable ledger of all pre-trade evaluations, size reductions, rejections and overrides.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={auditLogs.length === 0}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5 disabled:opacity-40"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5"
          >
            <RotateCcw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh Log
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={auditSearch}
          onChange={(e) => onAuditSearchChange(e.target.value)}
          placeholder="Search symbol or reason..."
          aria-label="Search audit trail"
          className="w-full sm:w-56 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
        />
        {(['all', 'approved', 'reduced', 'rejected'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onAuditVerdictFilterChange(v)}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition',
              auditVerdictFilter === v
                ? 'bg-emerald-900 text-white dark:bg-emerald-700'
                : 'border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel text-ink/70 hover:bg-ink/5',
            )}
          >
            {v}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-ink/10 bg-ink/[0.02] text-ink/60">
            <tr>
              <th className="px-3 py-2.5 font-medium">Timestamp</th>
              <th className="px-3 py-2.5 font-medium">Symbol</th>
              <th className="px-3 py-2.5 font-medium">Side</th>
              <th className="px-3 py-2.5 font-medium">Requested Qty</th>
              <th className="px-3 py-2.5 font-medium">Approved Qty</th>
              <th className="px-3 py-2.5 font-medium">Price</th>
              <th className="px-3 py-2.5 font-medium">Verdict</th>
              <th className="px-3 py-2.5 font-medium">Reasons</th>
              <th className="px-3 py-2.5 font-medium">Deterministic Replay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/10 font-mono">
            {filtered.length > 0 ? filtered.map((log) => (
              <tr key={log.id} className="hover:bg-ink/[0.02]">
                <td className="px-3 py-2.5 whitespace-nowrap text-ink/60">
                  {new Date(log.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2.5 font-bold text-ink">{log.symbol}</td>
                <td className="px-3 py-2.5 uppercase text-ink/80">{log.side}</td>
                <td className="px-3 py-2.5 text-ink">{log.requested_qty}</td>
                <td className="px-3 py-2.5 text-ink">{log.approved_qty}</td>
                <td className="px-3 py-2.5 text-ink">
                  {log.price == null ? '—' : `$${log.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                      log.verdict === 'approved'
                        ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                        : log.verdict === 'reduced'
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                        : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                    )}
                  >
                    {log.verdict}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-sans text-xs text-ink/60 max-w-sm whitespace-normal break-words">
                  {log.reasons?.length > 0 ? log.reasons.map((r) => r.trim().replace(/\.+$/, '')).join('; ') : '—'}
                </td>
                <td className="px-3 py-2.5 font-sans">
                  {replayResults[log.id] ? (
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-semibold font-mono uppercase tracking-wide',
                          replayResults[log.id].matches
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                        )}
                      >
                        {replayResults[log.id].matches ? '✓ Verified Match' : '⚠ Mismatch'}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onReplayDecision(log.id)}
                      disabled={replayingIds[log.id]}
                      className="inline-flex items-center gap-1 rounded bg-ink/5 px-2 py-1 text-[11px] font-medium text-ink hover:bg-ink/10 disabled:opacity-50 transition"
                    >
                      <RotateCcw className={cn('h-3 w-3', replayingIds[log.id] && 'animate-spin')} />
                      {replayingIds[log.id] ? 'Replaying...' : 'Replay'}
                    </button>
                  )}
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-xs font-sans text-ink/60">
                  No matching pre-trade decisions found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3 text-xs text-ink/60">
        <span>
          {`Showing ${filtered.length} of ${auditLogs.length} loaded decisions${auditLogs.length >= auditLimit ? ' (more available)' : ''}`}
        </span>
        {auditLogs.length >= auditLimit && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMoreAudit}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5 disabled:opacity-50"
          >
            <RotateCcw className={cn('h-3.5 w-3.5', loadingMoreAudit && 'animate-spin')} />
            {loadingMoreAudit ? 'Loading...' : 'Load more'}
          </button>
        )}
      </div>
    </div>
  );
}
