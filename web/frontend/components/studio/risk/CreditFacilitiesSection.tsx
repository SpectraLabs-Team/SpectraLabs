'use client';

import { Fragment } from 'react';
import { ArrowDownUp, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fmtPct, fmtUsd, ratingPillClass } from './InstitutionalRiskShared';
import type { CreditFacilityInput, CreditRating, FacilityCreditResult } from '@/lib/creditRisk';

interface CreditFacilitiesSectionProps {
  search: string;
  onSearchChange: (value: string) => void;
  sectorFilter: string;
  onSectorFilterChange: (value: string) => void;
  ratingFilter: string;
  onRatingFilterChange: (value: string) => void;
  sectors: string[];
  ratings: readonly string[];
  sortBy: string;
  onSort: (field: 'ead' | 'ecl_12m') => void;
  filteredFacilities: FacilityCreditResult[];
  facilities: CreditFacilityInput[];
  expandedFacilityId: string | null;
  onToggleExpand: (id: string) => void;
  confidence: number;
  horizonYears: number;
  onAddFacility: () => void;
  onUpdateFacility: (next: CreditFacilityInput[]) => void;
}

export function CreditFacilitiesSection({
  search,
  onSearchChange,
  sectorFilter,
  onSectorFilterChange,
  ratingFilter,
  onRatingFilterChange,
  sectors,
  ratings,
  sortBy,
  onSort,
  filteredFacilities,
  facilities,
  expandedFacilityId,
  onToggleExpand,
  confidence,
  onAddFacility,
  onUpdateFacility,
}: CreditFacilitiesSectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter borrower, facility ID, or sector..."
          className="min-w-[220px] flex-1 rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={onAddFacility}
          className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-900/25 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100/80 dark:border-emerald-400/30 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          + Add Facility
        </button>
        <select
          value={sectorFilter}
          onChange={(e) => onSectorFilterChange(e.target.value)}
          className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
        >
          <option value="ALL">All Sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={ratingFilter}
          onChange={(e) => onRatingFilterChange(e.target.value)}
          className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
        >
          <option value="ALL">All Ratings</option>
          {ratings.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/50">
              <th className="px-4 py-3">Borrower / Facility</th>
              <th className="px-3 py-3">Rating / Stage</th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSort('ead')}
                  className={cn('inline-flex items-center gap-1 hover:text-ink', sortBy === 'ead' && 'text-ink')}
                >
                  EAD <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">PD (12M)</th>
              <th className="px-3 py-3 text-right">LGD</th>
              <th className="px-3 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onSort('ecl_12m')}
                  className={cn('inline-flex items-center gap-1 hover:text-ink', sortBy === 'ecl_12m' && 'text-ink')}
                >
                  12M ECL <ArrowDownUp className="h-3 w-3" />
                </button>
              </th>
              <th className="px-3 py-3 text-right">Lifetime ECL</th>
              <th className="px-4 py-3 text-right">Vasicek UL</th>
            </tr>
          </thead>
          <tbody>
            {filteredFacilities.map((f) => {
              const isExpanded = expandedFacilityId === f.facility_id;
              return (
                <Fragment key={f.facility_id}>
                  <tr
                    onClick={() => onToggleExpand(f.facility_id)}
                    className="cursor-pointer border-b border-ink/[0.05] transition even:bg-ink/[0.015] hover:bg-ink/[0.03]"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink/50" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink/50" />
                        )}
                        <div>
                          <div className="font-medium text-ink">{f.borrower_name}</div>
                          <div className="text-[10px] text-ink/50">
                            {f.facility_id} · {f.sector} · {f.geography}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={cn(
                          'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                          ratingPillClass(f.rating),
                        )}
                      >
                        {f.rating}
                      </span>
                      <span className="ml-1.5 text-[10px] uppercase text-ink/50">{f.stage}</span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono">{fmtUsd(f.ead, true)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtPct(f.pd_12m, 2)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtPct(f.lgd, 1)}</td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-700 dark:text-emerald-400">{fmtUsd(f.ecl_12m)}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmtUsd(f.ecl_lifetime)}</td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">{fmtUsd(f.ul_vasicek, true)}</td>
                  </tr>
                  {isExpanded && (
                    <tr className="border-b border-ink/[0.06] bg-ink/[0.025]">
                      <td colSpan={8} className="px-6 py-3">
                        <div className="grid gap-3 text-[11px] sm:grid-cols-4">
                          <div>
                            <span className="text-ink/50">EAD Source:</span>{' '}
                            <span className="font-mono text-ink">{f.ead_source}</span>
                          </div>
                          <div>
                            <span className="text-ink/50">Lifetime PD ({f.pd_lifetime_source}):</span>{' '}
                            <span className="font-mono text-ink">{fmtPct(f.pd_lifetime, 2)}</span>
                          </div>
                          <div>
                            <span className="text-ink/50">Asset Correlation R(PD):</span>{' '}
                            <span className="font-mono text-ink">{f.asset_correlation.toFixed(4)}</span>
                          </div>
                          <div>
                            <span className="text-ink/50">Credit VaR ({(confidence * 100).toFixed(2)}%):</span>{' '}
                            <span className="font-mono text-ink">{fmtUsd(f.credit_var, true)}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-4">
                            <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                              EAD($M)
                              <input
                                type="number"
                                step="0.5"
                                min="0.1"
                                defaultValue={((f.ead ?? 0) / 1_000_000).toFixed(2)}
                                onBlur={(e) => {
                                  const val = Number(e.target.value) * 1_000_000;
                                  if (!Number.isFinite(val) || val <= 0) return;
                                  const next = facilities.map((item) =>
                                    item.facility_id === f.facility_id ? { ...item, ead: val, drawn_amount: val } : item,
                                  );
                                  onUpdateFacility(next);
                                }}
                                className="w-16 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                              PD(%)
                              <input
                                type="number"
                                step="0.1"
                                min="0.01"
                                max="100"
                                defaultValue={(f.pd_12m * 100).toFixed(2)}
                                onBlur={(e) => {
                                  const val = Number(e.target.value) / 100;
                                  if (!Number.isFinite(val) || val <= 0 || val > 1) return;
                                  const next = facilities.map((item) =>
                                    item.facility_id === f.facility_id ? { ...item, pd_12m: val } : item,
                                  );
                                  onUpdateFacility(next);
                                }}
                                className="w-14 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                              LGD(%)
                              <input
                                type="number"
                                step="5"
                                min="1"
                                max="100"
                                defaultValue={(f.lgd * 100).toFixed(0)}
                                onBlur={(e) => {
                                  const val = Number(e.target.value) / 100;
                                  if (!Number.isFinite(val) || val <= 0 || val > 1) return;
                                  const next = facilities.map((item) =>
                                    item.facility_id === f.facility_id ? { ...item, lgd: val } : item,
                                  );
                                  onUpdateFacility(next);
                                }}
                                className="w-12 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                              />
                            </label>
                            <select
                              aria-label={`Edit rating for ${f.borrower_name}`}
                              value={f.rating}
                              onChange={(e) => {
                                const next = facilities.map((item) =>
                                  item.facility_id === f.facility_id ? { ...item, rating: e.target.value as CreditRating } : item,
                                );
                                onUpdateFacility(next);
                              }}
                              className="rounded-md border border-ink/15 bg-surface px-2 py-1 text-[11px] text-ink"
                            >
                              {ratings.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                const next = facilities.filter((item) => item.facility_id !== f.facility_id);
                                if (next.length > 0) {
                                  onUpdateFacility(next);
                                }
                              }}
                              disabled={facilities.length <= 1}
                              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-40"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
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
