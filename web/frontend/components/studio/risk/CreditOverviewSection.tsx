'use client';

import type { ReactNode } from 'react';
import { Building2, Globe2, Layers } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ObservedVsModelBadge, fmtPct, fmtUsd, hhiLabel } from './InstitutionalRiskShared';
import type { ConcentrationSummary } from '@/lib/creditRisk';

interface RatingChartRow {
  rating: string;
  eadM: number;
  ecl12mK: number;
  ulM: number;
  pdPct: number;
}

interface CreditOverviewSectionProps {
  ratingChartData: RatingChartRow[];
  ratingColors: Record<string, string>;
  concentration: ConcentrationSummary;
  ulTooltipNode: ReactNode;
  eclTooltipNode: ReactNode;
}

export function CreditOverviewSection({
  ratingChartData,
  ratingColors,
  concentration,
  ulTooltipNode,
  eclTooltipNode,
}: CreditOverviewSectionProps) {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-ink">EAD &amp; Vasicek Unexpected Loss by Rating</h3>
                {ulTooltipNode}
              </div>
              <p className="text-[11px] text-ink/55">Units: USD Millions ($M) across credit quality tiers</p>
            </div>
            <ObservedVsModelBadge kind="model" />
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ratingChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="rating" stroke="#64748b" fontSize={11} />
                <YAxis yAxisId="ead" stroke="#64748b" fontSize={11} unit="M" />
                <YAxis yAxisId="ul" orientation="right" stroke="#f59e0b" fontSize={11} unit="M" />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [`$${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}M`, String(name)]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="ead" dataKey="eadM" name="EAD ($M)" radius={[4, 4, 0, 0]}>
                  {ratingChartData.map((entry) => (
                    <Cell key={entry.rating} fill={ratingColors[entry.rating] ?? '#10b981'} />
                  ))}
                </Bar>
                <Bar yAxisId="ul" dataKey="ulM" name="Unexpected Loss ($M)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-ink">12-Month ECL &amp; Weighted PD by Rating</h3>
                {eclTooltipNode}
              </div>
              <p className="text-[11px] text-ink/55">Units: 12M Expected Credit Loss ($K) and PD (%)</p>
            </div>
            <ObservedVsModelBadge kind="model" />
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ratingChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="rating" stroke="#64748b" fontSize={11} />
                <YAxis yAxisId="left" stroke="#64748b" fontSize={11} unit="K" />
                <YAxis yAxisId="right" orientation="right" stroke="#f43f5e" fontSize={11} unit="%" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="left" dataKey="ecl12mK" name="12M ECL ($K)" fill="#064e3b" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="pdPct" name="Weighted PD (%)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {[
          {
            title: 'Sector Concentration',
            icon: Building2,
            hhi: concentration.sector_hhi,
            rows: concentration.by_sector,
          },
          {
            title: 'Geographic Concentration',
            icon: Globe2,
            hhi: concentration.geography_hhi,
            rows: concentration.by_geography,
          },
          {
            title: 'Top Borrower Concentration',
            icon: Layers,
            hhi: concentration.borrower_hhi,
            rows: concentration.by_borrower,
          },
        ].map((panel) => {
          const Icon = panel.icon;
          return (
            <div key={panel.title} className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <h3 className="text-sm font-semibold text-ink">{panel.title}</h3>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded bg-ink/[0.06] px-2 py-0.5 font-mono text-[10px] text-ink/75">
                  HHI {panel.hhi.toFixed(3)} · {hhiLabel(panel.hhi)}
                </span>
              </div>
              <div className="mt-4 space-y-2.5">
                {panel.rows.map((row) => (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="truncate font-medium text-ink">{row.key}</span>
                      <span className="shrink-0 whitespace-nowrap font-mono text-ink/70">
                        {fmtUsd(row.ead, true)} ({fmtPct(row.ead_share, 1)})
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                      <div
                        className="h-full rounded-full bg-emerald-700 dark:bg-emerald-500"
                        style={{ width: `${Math.min(100, row.ead_share * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
