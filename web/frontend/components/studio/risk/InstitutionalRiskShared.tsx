'use client';

import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Database,
  Info,
  Layers,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StudioTab } from '../StudioShell';

export type RiskSuiteModule =
  | 'risk'
  | 'risk-center'
  | 'credit-risk'
  | 'counterparty-risk'
  | 'credit-spread-risk';

interface ModuleNavMeta {
  id: StudioTab;
  label: string;
  short: string;
  badge: string;
}

export const RISK_SUITE_MODULES: ModuleNavMeta[] = [
  { id: 'risk', label: 'Market Risk & VaR', short: 'Market Risk', badge: 'VaR / CVaR' },
  { id: 'risk-center', label: 'Pre-Trade Controls', short: 'Risk Center', badge: 'Limits' },
  { id: 'credit-risk', label: 'Credit Risk', short: 'Credit Risk', badge: 'PD / LGD / ECL' },
  { id: 'counterparty-risk', label: 'Counterparty Credit Risk', short: 'Counterparty', badge: 'PFE / EPE' },
  { id: 'credit-spread-risk', label: 'Credit Spread Risk', short: 'Credit Spread', badge: 'CS01 / VaR' },
];

/**
 * Shared institutional navigation bar & breadcrumb connecting MathVest's risk modules.
 * Designed once in PR 1 and extended cleanly by PR 2 (Counterparty) & PR 3 (Credit Spread).
 */
export function InstitutionalRiskNav({
  active,
  onNavigate,
  moduleTitle,
  subtitle,
  actions,
}: {
  active: RiskSuiteModule;
  onNavigate?: (tab: StudioTab) => void;
  moduleTitle: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-white px-3.5 py-2.5 shadow-xs dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink/55">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink/45">
            <ShieldAlert className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Institutional Risk Suite
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-ink/30" />
          <span className="font-medium text-ink">{moduleTitle}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="Risk modules">
          {RISK_SUITE_MODULES.map((m) => {
            const isCurrent = m.id === active;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onNavigate?.(m.id)}
                disabled={!onNavigate}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition',
                  isCurrent
                    ? 'border-emerald-900/40 bg-emerald-900/10 text-ink shadow-sm dark:border-emerald-400/40 dark:bg-emerald-400/15'
                    : 'border-ink/10 bg-canvas/50 text-ink/60 hover:border-ink/25 hover:text-ink',
                )}
              >
                <span>{m.short}</span>
                <span className="hidden rounded bg-ink/[0.07] px-1 py-px font-mono text-[9px] text-ink/55 sm:inline">
                  {m.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">{moduleTitle}</h1>
          <p className="mt-0.5 max-w-3xl text-xs text-ink/60">{subtitle}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function RiskKpiCard({
  label,
  value,
  subtext,
  tooltip,
  badge,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  subtext?: string;
  tooltip?: string;
  badge?: 'observed' | 'model' | 'sample' | 'user';
  tone?: 'neutral' | 'accent' | 'warning' | 'danger' | 'profit';
}) {
  const toneClass = {
    neutral: 'border-ink/[0.08] bg-white shadow-xs dark:bg-zinc-900',
    accent: 'border-emerald-900/20 bg-emerald-50/40 dark:border-emerald-400/20 dark:bg-emerald-950/20',
    warning: 'border-ink/[0.08] border-l-4 border-l-amber-500 bg-white shadow-xs dark:bg-zinc-900',
    danger: 'border-ink/[0.08] border-l-4 border-l-rose-500 bg-white shadow-xs dark:bg-zinc-900',
    profit: 'border-ink/[0.08] border-l-4 border-l-emerald-600 bg-white shadow-xs dark:bg-zinc-900',
  }[tone];

  return (
    <div className={cn('rounded-xl border p-3.5 transition-colors', toneClass)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium text-ink/60" title={tooltip}>
          {label}
          {tooltip && <Info className="ml-1 inline h-3 w-3 text-ink/35" />}
        </span>
        {badge && <ObservedVsModelBadge kind={badge} />}
      </div>
      <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums tracking-tight text-ink">
        {value}
      </div>
      {subtext && <p className="mt-1 text-[11px] text-ink/50">{subtext}</p>}
    </div>
  );
}

export function ObservedVsModelBadge({
  kind,
}: {
  kind: 'observed' | 'model' | 'sample' | 'user';
}) {
  const meta = {
    observed: {
      label: 'Observed',
      cls: 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200',
    },
    model: {
      label: 'Model Est.',
      cls: 'border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-200',
    },
    sample: {
      label: 'Illustrative',
      cls: 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200',
    },
    user: {
      label: 'User Input',
      cls: 'border-ink/20 bg-ink/10 text-ink/85',
    },
  }[kind];

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider',
        meta.cls,
      )}
    >
      {meta.label}
    </span>
  );
}

export function DataOriginBanner({
  origin,
  completenessRatio,
  incompleteCount,
  warnings,
}: {
  origin: 'illustrative_sample' | 'user_input' | 'portfolio_mapped' | 'mixed';
  completenessRatio: number;
  incompleteCount: number;
  warnings: string[];
}) {
  const isSample = origin === 'illustrative_sample';
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl border px-4 py-3 text-xs',
        isSample || incompleteCount > 0
          ? 'border-ink/[0.08] border-l-4 border-l-amber-500 bg-white text-ink/85 shadow-xs dark:bg-zinc-900 dark:text-zinc-200'
          : 'border-ink/[0.08] border-l-4 border-l-emerald-600 bg-white text-ink/80 shadow-xs dark:bg-zinc-900 dark:text-zinc-200',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-amber-400" />
          <span className="font-medium">
            {isSample
              ? 'Illustrative Institutional Dataset Active — explicitly labeled non-live sample data for quantitative exploration.'
              : origin === 'portfolio_mapped'
                ? 'Portfolio-Linked Risk Inputs — derived from workspace holdings with explicit credit/spread assumptions.'
                : 'User-Supplied Institutional Book — computed strictly from provided inputs without fabricated defaults.'}
          </span>
        </div>
        <span className="font-mono text-[11px] text-ink/65">
          Data Completeness: {(completenessRatio * 100).toFixed(1)}%
          {incompleteCount > 0 ? ` (${incompleteCount} excluded)` : ''}
        </span>
      </div>
      {warnings.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-6 text-[11px] text-amber-800 dark:text-amber-200/90">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EmptyUnavailableState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink/15 bg-white px-6 py-12 text-center shadow-xs dark:bg-zinc-900">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-ink/10 bg-ink/[0.04] text-ink/50">
        <Layers className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-ink/55">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3.5 py-1.5 text-xs font-medium text-white dark:bg-emerald-700 transition hover:opacity-90"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function MethodologyPanel({
  title,
  assumptions,
  glossary,
}: {
  title: string;
  assumptions: string[];
  glossary: { term: string; formula: string; explanation: string }[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-ink/[0.08] bg-white shadow-xs dark:bg-zinc-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-ink/[0.02]"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 text-[10px] font-medium text-ink/60">
            {glossary.length} formulas
          </span>
        </div>
        <ChevronDown
          className={cn('h-4 w-4 text-ink/50 transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="border-t border-ink/[0.06] px-5 pb-5 pt-4">
          <div className="grid gap-3 md:grid-cols-2">
            {glossary.map((item) => (
              <div
                key={item.term}
                className="rounded-xl border border-ink/[0.07] bg-canvas/50 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">{item.term}</span>
                  <code className="rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                    {item.formula}
                  </code>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink/60">
                  {item.explanation}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-ink/[0.07] bg-canvas/40 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink/55">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              Model Assumptions & Limitations
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] text-ink/65">
              {assumptions.map((a, idx) => (
                <li key={idx}>{a}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export function fmtUsd(n: number | null | undefined, compact = false): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'Unavailable';
  if (compact) {
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2,
  }).format(n);
}

export function fmtPct(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'Unavailable';
  return `${(n * 100).toFixed(decimals)}%`;
}

export function fmtBps(n: number | null | undefined, decimals = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'Unavailable';
  return `${n.toFixed(decimals)} bps`;
}

export function hhiLabel(hhi: number): string {
  if (!Number.isFinite(hhi)) return 'Unavailable';
  if (hhi >= 0.25) return 'High Concentration';
  if (hhi >= 0.15) return 'Moderate Concentration';
  return 'Diversified';
}

export const RATING_COLORS: Record<string, string> = {
  AAA: '#10b981',
  AA: '#34d399',
  A: '#38bdf8',
  BBB: '#60a5fa',
  BB: '#fbbf24',
  B: '#f97316',
  'CCC/C': '#ef4444',
  CCC: '#ef4444',
  D: '#991b1b',
  Unrated: '#94a3b8',
};

export const TrendDownIcon = TrendingDown;

export function ratingPillClass(rating: string): string {
  if (['AAA', 'AA', 'A'].includes(rating)) {
    return 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200';
  }
  if (rating === 'BBB') {
    return 'border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-200';
  }
  return 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200';
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
): void {
  const escape = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface RiskTooltipPayloadEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
}

export function RiskChartTooltip({
  active,
  payload,
  label,
  isCurrency = false,
  suffix = '',
}: {
  active?: boolean;
  payload?: RiskTooltipPayloadEntry[];
  label?: string | number;
  isCurrency?: boolean;
  suffix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-ink/[0.08] bg-white px-3 py-2 text-xs text-ink shadow-md dark:border-ink/15 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="mb-1 font-semibold text-emerald-900 dark:text-emerald-300">{String(label ?? '')}</div>
      <div className="space-y-0.5 font-mono">
        {payload.map((entry, idx) => {
          const n = Number(entry.value ?? 0);
          const formatted = isCurrency
            ? `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}${suffix}`
            : typeof entry.value === 'number'
              ? `${entry.value.toFixed(2)}${suffix}`
              : `${String(entry.value ?? '')}${suffix}`;
          return (
            <div key={`${String(entry.name)}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-ink/75 dark:text-zinc-300">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color ?? '#059669' }} />
                {String(entry.name ?? '')}
              </span>
              <span className="font-semibold tabular-nums text-ink dark:text-zinc-100">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function QuickTipBanner({ tip }: { tip: string }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-ink/[0.08] bg-white px-3 py-2 text-[11px] text-ink/75 shadow-xs dark:bg-zinc-900 dark:text-zinc-300">
      <span>
        <strong className="font-medium text-ink/80">Tip:</strong> {tip}
      </span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss tip"
        className="rounded px-1.5 py-0.5 text-ink/45 transition hover:bg-ink/10 hover:text-ink"
      >
        ×
      </button>
    </div>
  );
}
