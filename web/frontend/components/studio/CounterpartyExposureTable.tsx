'use client';

import { Fragment } from 'react';
import { ArrowDownUp, ChevronDown, ChevronRight } from 'lucide-react';
import type {
  CounterpartyRiskAnalysis,
  CounterpartyTradeInput,
} from '@/lib/counterpartyRisk';
import { cn } from '@/lib/utils';
import { fmtPct, fmtUsd, ratingPillClass } from './risk/InstitutionalRiskShared';

type SortKey = 'replacement_cost' | 'epe' | 'peak_pfe' | 'wwr_adjusted_epe';
type CounterpartyExposure = CounterpartyRiskAnalysis['counterparties'][number];

interface CounterpartyExposureTableProps {
  search: string;
  onSearchChange: (val: string) => void;
  sortKey: SortKey;
  onSortChange: (key: SortKey) => void;
  filteredCounterparties: CounterpartyExposure[];
  expandedCp: string | null;
  onToggleExpand: (cpId: string | null) => void;
  trades: CounterpartyTradeInput[];
  analysis: CounterpartyRiskAnalysis;
  onAddTrade: () => void;
  onUpdateAnalysis: (next: CounterpartyRiskAnalysis) => void;
  onUpdateTrades?: (next: CounterpartyTradeInput[]) => void;
}

export function CounterpartyExposureTable({
  search,
  onSearchChange,
  onSortChange,
  filteredCounterparties,
  expandedCp,
  onToggleExpand,
  trades,
  analysis,
  onAddTrade,
  onUpdateAnalysis,
  onUpdateTrades,
}: CounterpartyExposureTableProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter counterparty name, ID, or sector..."
          className="w-full max-w-md rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-xs text-ink focus:border-emerald-600 focus:outline-none dark:bg-zinc-900"
        />
        <button
          type="button"
          onClick={onAddTrade}
          className="rounded-lg border border-emerald-600/30 bg-emerald-600/10 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-600/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50 dark:text-emerald-300"
        >
          + Add Trade
        </button>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-ink/[0.08] bg-white shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/50">
              <th className="sticky left-0 z-10 bg-white px-4 py-3 dark:bg-zinc-900">Counterparty</th>
              <th className="px-3 py-3">Rating</th>
              <th className="px-3 py-3 text-right">Notional</th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('replacement_cost')}
                  className="inline-flex items-center gap-1 rounded hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50"
                >
                  Net RC <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('epe')}
                  className="inline-flex items-center gap-1 rounded hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50"
                >
                  EPE <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSortChange('peak_pfe')}
                  className="inline-flex items-center gap-1 rounded hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50"
                >
                  Peak PFE <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-4 py-3 text-right">WWR EPE</th>
            </tr>
          </thead>
          <tbody>
            {filteredCounterparties.map((cp) => {
              const open = expandedCp === cp.counterparty_id;
              const cpTrades = trades.filter((t) => t.counterparty_id === cp.counterparty_id);
              return (
                <Fragment key={cp.counterparty_id}>
                  <tr
                    aria-expanded={open}
                    aria-controls={`cp-trades-${cp.counterparty_id}`}
                    onClick={() => onToggleExpand(open ? null : cp.counterparty_id)}
                    className="cursor-pointer border-b border-ink/[0.05] even:bg-ink/[0.015] hover:bg-ink/[0.03]"
                  >
                    <td className="sticky left-0 z-10 bg-white px-4 py-3 dark:bg-zinc-900">
                      <div className="flex items-center gap-2">
                        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        <div>
                          <div className="font-medium text-ink">{cp.counterparty_name}</div>
                          <div className="text-[10px] text-ink/50">
                            {cp.counterparty_id} · {cp.sector} · {cp.trade_count} {cp.trade_count === 1 ? 'trade' : 'trades'} / {cp.netting_set_count} NS
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono">
                      <span
                        className={cn(
                          'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                          ratingPillClass(cp.rating),
                        )}
                      >
                        {cp.rating}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{fmtUsd(cp.total_notional, true)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtUsd(cp.replacement_cost, true)}</td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-700 dark:text-emerald-300">{fmtUsd(cp.epe, true)}</td>
                    <td className="px-3 py-3 text-right font-mono text-rose-700 dark:text-rose-300">{fmtUsd(cp.peak_pfe, true)}</td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">{fmtUsd(cp.wwr_adjusted_epe, true)}</td>
                  </tr>
                  {open && (
                    <tr id={`cp-trades-${cp.counterparty_id}`} className="border-b border-ink/[0.06] bg-zinc-50/70 dark:bg-zinc-800/40">
                      <td colSpan={7} className="px-6 py-3">
                        <div className="space-y-1.5 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-semibold text-ink/75">Underlying OTC Trades &amp; Netting Sets</div>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                                CSA($M)
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  defaultValue={(cp.posted_collateral / 1_000_000).toFixed(2)}
                                  onBlur={(e) => {
                                    const val = Number(e.target.value) * 1_000_000;
                                    if (!Number.isFinite(val) || val < 0) return;
                                    if (onUpdateTrades) {
                                      const perTrade = cpTrades.length > 0 ? val / cpTrades.length : val;
                                      onUpdateTrades(
                                        trades.map((t) =>
                                          t.counterparty_id === cp.counterparty_id
                                            ? { ...t, collateral: { ...t.collateral, posted_collateral: perTrade } }
                                            : t,
                                        ),
                                      );
                                      return;
                                    }
                                    onUpdateAnalysis({
                                      ...analysis,
                                      counterparties: analysis.counterparties.map((c) =>
                                        c.counterparty_id === cp.counterparty_id ? { ...c, posted_collateral: val } : c,
                                      ),
                                    });
                                  }}
                                  className="w-16 rounded-md border border-ink/15 bg-white px-1.5 py-0.5 font-mono text-[11px] text-ink dark:bg-zinc-900"
                                />
                              </label>
                              <select
                                aria-label={`Edit rating for ${cp.counterparty_name}`}
                                value={cp.rating}
                                onChange={(e) => {
                                  const nextRating = e.target.value;
                                  if (onUpdateTrades) {
                                    onUpdateTrades(
                                      trades.map((t) =>
                                        t.counterparty_id === cp.counterparty_id ? { ...t, rating: nextRating } : t,
                                      ),
                                    );
                                    return;
                                  }
                                  onUpdateAnalysis({
                                    ...analysis,
                                    counterparties: analysis.counterparties.map((c) =>
                                      c.counterparty_id === cp.counterparty_id ? { ...c, rating: nextRating } : c,
                                    ),
                                  });
                                }}
                                className="rounded-md border border-ink/15 bg-white px-2 py-0.5 text-[11px] text-ink dark:bg-zinc-900"
                              >
                                {['AAA', 'AA', 'A', 'BBB', 'BB+', 'BB', 'B'].map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={analysis.counterparties.length <= 1}
                                onClick={() => {
                                  if (analysis.counterparties.length <= 1) return;
                                  if (onUpdateTrades) {
                                    onUpdateTrades(trades.filter((t) => t.counterparty_id !== cp.counterparty_id));
                                    return;
                                  }
                                  onUpdateAnalysis({
                                    ...analysis,
                                    counterparties: analysis.counterparties.filter(
                                      (c) => c.counterparty_id !== cp.counterparty_id,
                                    ),
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-40 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                          {cpTrades.map((t) => (
                            <div
                              key={t.trade_id}
                              className="flex flex-wrap justify-between gap-2 rounded bg-zinc-50 px-3 py-1.5 font-mono dark:bg-zinc-800/60"
                            >
                              <span>{t.trade_id} · {t.instrument_type} · {t.netting_set_id}</span>
                              <span>Notional: {fmtUsd(t.notional, true)}</span>
                              <span>MtM: {fmtUsd(t.mtm, true)}</span>
                              <span>Vol: {fmtPct(t.annualized_volatility, 1)}</span>
                              <span>ISDA Netting: {t.collateral.netting_enabled ? 'Yes' : 'No'}</span>
                            </div>
                          ))}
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
