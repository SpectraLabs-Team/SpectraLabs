'use client';

import { Printer } from 'lucide-react';

export interface TearSheetKpi {
  label: string;
  value: string;
  note?: string;
}

export interface TearSheetBreach {
  id: string;
  title: string;
  severity: 'warning' | 'critical';
}

interface CreditTearSheetProps {
  sectionTitle: string;
  asOfDate?: string;
  dataOriginLabel?: string;
  kpis: TearSheetKpi[];
  breaches?: TearSheetBreach[];
  methodologyNote: string;
}

export function CreditTearSheet({
  sectionTitle,
  asOfDate,
  dataOriginLabel = 'Illustrative / Model Estimated',
  kpis,
  breaches = [],
  methodologyNote,
}: CreditTearSheetProps) {
  const stampedDate = asOfDate ?? new Date().toISOString().slice(0, 10);

  return (
    <section className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm print:border-zinc-300 print:shadow-none dark:border-ink/15 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink/10 pb-3">
        <div>
          <span className="rounded-md bg-emerald-900 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">
            Committee Tear Sheet
          </span>
          <h3 className="mt-1.5 text-base font-semibold text-ink">{sectionTitle}</h3>
          <p className="text-[11px] text-ink/60">
            As of {stampedDate} · {dataOriginLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          aria-label="Print committee tear sheet"
          className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50 print:hidden dark:bg-zinc-900"
        >
          <Printer className="h-3.5 w-3.5" />
          Print / Save PDF
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[#DDE5DF] bg-zinc-50/70 p-3 dark:border-ink/15 dark:bg-zinc-800/40">
            <div className="text-[11px] text-ink/60">{kpi.label}</div>
            <div className="mt-1 font-mono text-base font-semibold tabular-nums text-ink">{kpi.value}</div>
            {kpi.note && <div className="mt-0.5 text-[10px] text-ink/55">{kpi.note}</div>}
          </div>
        ))}
      </div>

      {breaches.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">Active Threshold Breaches</div>
          <div className="flex flex-wrap gap-1.5">
            {breaches.map((b) => (
              <span
                key={b.id}
                className={
                  b.severity === 'critical'
                    ? 'rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-900 dark:border-rose-700/60 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200'
                }
              >
                {b.title}
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="mt-4 border-t border-ink/10 pt-3 text-[11px] leading-relaxed text-ink/60">{methodologyNote}</p>
    </section>
  );
}
