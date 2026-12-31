'use client';

import { Fragment } from 'react';
import { ArrowDownUp, ChevronDown, ChevronRight } from 'lucide-react';
import type { CreditSpreadAnalysis } from '@/lib/creditSpreadRisk';
import { cn } from '@/lib/utils';
import { fmtBps, fmtPct, fmtUsd } from './risk/InstitutionalRiskShared';

type SortKey = 'cs01' | 'market_value' | 'current_oas_bps' | 'spread_var';

interface CreditSpreadPositionsTableProps {
  search: string;
  onSearchChange: (v: string) => void;
  sortKey: SortKey;
  onSortChange: (key: SortKey) => void;
  filteredPositions: CreditSpreadAnalysis['positions'];
  expandedId: string | null;
  onToggleExpand: (id: string | null) => void;
  analysis: CreditSpreadAnalysis;
  onAddBond: () => void;
  onUpdateAnalysis: (next: CreditSpreadAnalysis) => void;
}

export function CreditSpreadPositionsTable({
  search,
  onSearchChange,
  sortKey,
  onSortChange,
  filteredPositions,
  expandedId,
  onToggleExpand,
  analysis,
  onAddBond,
  onUpdateAnalysis,
}: CreditSpreadPositionsTableProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter issuer, bond ID, or sector..."
          className="w-full max-w-md rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={onAddBond}
          className="rounded-lg border border-emerald-600/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-500/20 dark:text-emerald-300"
        >
          + Add Bond
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-ink/[0.08] bg-white shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/50">
              <th className="px-4 py-3">Issuer / Instrument</th>
              <th className="px-3 py-3">Rating</th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('market_value')}
                  className={cn('inline-flex items-center gap-1 uppercase hover:text-ink', sortKey === 'market_value' && 'text-ink')}
                >
                  Market Value <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('current_oas_bps')}
                  className={cn('inline-flex items-center gap-1 uppercase hover:text-ink', sortKey === 'current_oas_bps' && 'text-ink')}
                >
                  OAS <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">Spread Dur</th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('cs01')}
                  className={cn('inline-flex items-center gap-1 uppercase hover:text-ink', sortKey === 'cs01' && 'text-ink')}
                >
                  CS01 <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-4 py-3 text-right">Spread VaR</th>
            </tr>
          </thead>
          <tbody>
            {filteredPositions.map((p) => {
              const open = expandedId === p.instrument_id;
              return (
                <Fragment key={p.instrument_id}>
                  <tr
                    onClick={() => onToggleExpand(open ? null : p.instrument_id)}
                    className="cursor-pointer border-b border-ink/[0.05] even:bg-ink/[0.015] hover:bg-ink/[0.03]"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        <div>
                          <div className="font-medium text-ink">{p.issuer}</div>
                          <div className="text-[10px] text-ink/50">
                            {p.instrument_id} · {p.sector}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono">
                      <span
                        className={cn(
                          'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                          ['AAA', 'AA', 'A'].includes(p.rating)
                            ? 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200'
                            : p.rating === 'BBB'
                              ? 'border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-200'
                              : 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200',
                        )}
                      >
                        {p.rating}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{fmtUsd(p.market_value, true)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtBps(p.current_oas_bps)}</td>
                    <td className="px-3 py-3 text-right font-mono">{p.spread_duration.toFixed(2)}y</td>
                    <td className="px-3 py-3 text-right font-mono text-sky-700 dark:text-sky-300">{fmtUsd(p.cs01)}</td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">{fmtUsd(p.spread_var, true)}</td>
                  </tr>
                  {open && (
                    <tr className="border-b border-ink/[0.06] bg-ink/[0.025]">
                      <td colSpan={7} className="px-6 py-3">
                        <div className="grid gap-3 text-[11px] sm:grid-cols-4">
                          <div>
                            <span className="text-ink/50">Duration Source:</span>{' '}
                            <span className="font-mono text-ink">{p.spread_duration_source}</span>
                          </div>
                          <div>
                            <span className="text-ink/50">VaR Method:</span>{' '}
                            <span className="font-mono text-ink">{p.var_method}</span>
                          </div>
                          <div>
                            <span className="text-ink/50">Spread CVaR:</span>{' '}
                            <span className="font-mono text-ink">{fmtUsd(p.spread_cvar, true)}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                              OAS(bps)
                              <input
                                type="number"
                                step="5"
                                min="0"
                                defaultValue={p.current_oas_bps.toFixed(0)}
                                onBlur={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val) || val < 0) return;
                                  onUpdateAnalysis({
                                    ...analysis,
                                    positions: analysis.positions.map((item) =>
                                      item.instrument_id === p.instrument_id
                                        ? { ...item, current_oas_bps: val }
                                        : item,
                                    ),
                                  });
                                }}
                                className="w-16 rounded-md border border-ink/15 bg-white px-1.5 py-0.5 font-mono text-[11px] text-ink dark:bg-zinc-900"
                              />
                            </label>
                            <select
                              aria-label={`Edit rating for ${p.issuer}`}
                              value={p.rating}
                              onChange={(e) => {
                                const nextRating = e.target.value;
                                onUpdateAnalysis({
                                  ...analysis,
                                  positions: analysis.positions.map((item) =>
                                    item.instrument_id === p.instrument_id
                                      ? { ...item, rating: nextRating }
                                      : item,
                                  ),
                                });
                              }}
                              className="rounded-md border border-ink/15 bg-white px-2 py-0.5 text-[11px] text-ink dark:bg-zinc-900"
                            >
                              {['AAA', 'AA+', 'AA', 'AA-', 'A+', 'A', 'A-', 'BBB+', 'BBB', 'BBB-', 'BB+', 'BB', 'BB-', 'B+', 'B', 'B-', 'CCC'].map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={analysis.positions.length <= 1}
                              onClick={() => {
                                if (analysis.positions.length <= 1) return;
                                onUpdateAnalysis({
                                  ...analysis,
                                  positions: analysis.positions.filter(
                                    (item) => item.instrument_id !== p.instrument_id,
                                  ),
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-40 dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-200"
                            >
                              Remove
                            </button>
                          </div>
                          <div>
                            <span className="text-ink/50">Historical Pctile:</span>{' '}
                            <span className="font-mono text-ink">
                              {p.historical_percentile !== null ? fmtPct(p.historical_percentile, 1) : 'Unavailable'}
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
