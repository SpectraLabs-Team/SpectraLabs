'use client';

import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/lib/utils';
import { RiskKpiCard, fmtPct } from './InstitutionalRiskShared';
import type { RatingMigrationAnalysis } from '@/lib/creditRisk';

interface CreditMigrationSectionProps {
  migration: RatingMigrationAnalysis;
  migrationChartData: { rating: string; currentM: number; projectedM: number }[];
  tooltipNode: ReactNode;
}

export function CreditMigrationSection({
  migration,
  migrationChartData,
  tooltipNode,
}: CreditMigrationSectionProps) {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-4">
        <RiskKpiCard
          label={`Expected Upgrades (${migration.horizon_years}Y)`}
          value={fmtPct(migration.expected_upgrade_share, 2)}
          tone="profit"
          badge="model"
        />
        <RiskKpiCard
          label={`Expected Stable (${migration.horizon_years}Y)`}
          value={fmtPct(migration.expected_stable_share, 2)}
          badge="model"
        />
        <RiskKpiCard
          label={`Expected Downgrades (${migration.horizon_years}Y)`}
          value={fmtPct(migration.expected_downgrade_share, 2)}
          tone="warning"
          badge="model"
        />
        <RiskKpiCard
          label={`Projected Migration Default (${migration.horizon_years}Y)`}
          value={fmtPct(migration.expected_default_share, 3)}
          tone="danger"
          badge="model"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-panel">
          <h3 className="text-sm font-semibold text-ink">
            Current vs {migration.horizon_years}-Year Projected Rated EAD ($M)
          </h3>
          <p className="text-[11px] text-ink/55">Markov chain projection T^{migration.horizon_years}</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={migrationChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="rating" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} unit="M" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="currentM" name="Current EAD ($M)" fill="#064e3b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="projectedM" name={`${migration.horizon_years}Y Projected EAD ($M)`} fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-ink">
                  {migration.horizon_years}-Year Rating Transition Matrix (%)
                </h3>
                {tooltipNode}
              </div>
              <p className="mt-0.5 text-[11px] font-normal text-ink/55">
                Probability (%) a borrower in each row rating moves to each column rating. Diagonal = unchanged; right = downgrade/default.
              </p>
            </div>
            <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-ink/50">{migration.matrix_source}</span>
          </div>
          <table className="mt-3 w-full border-collapse text-right font-mono text-[11px]">
            <thead>
              <tr className="border-b border-ink/10 text-ink/55">
                <th className="py-1.5 text-left">From \ To</th>
                {migration.ratings.map((r) => (
                  <th key={r} className="px-1.5 py-1.5">{r}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {migration.transition_matrix.map((row, i) => (
                <tr key={migration.ratings[i]} className="border-b border-ink/[0.05]">
                  <td className="py-1.5 text-left font-semibold text-ink">
                    {migration.ratings[i]}
                  </td>
                  {row.map((prob, j) => {
                    const pct = prob * 100;
                    const isDiag = i === j;
                    const isDefault = j === 7 && prob > 0.01;
                    return (
                      <td
                        key={j}
                        className={cn(
                          'px-1.5 py-1.5',
                          isDiag && 'bg-emerald-500/15 font-semibold text-ink dark:bg-emerald-400/20',
                          isDefault && !isDiag && 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                          !isDiag && !isDefault && 'text-ink/65',
                        )}
                      >
                        {pct.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
