'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export type DataFreshness = 'live' | 'delayed' | 'stale' | 'simulated' | 'historical';

export interface DataFreshnessBadgeProps {
  status: DataFreshness;
  label?: string;
  asOf?: string;
  className?: string;
}

const STYLES: Record<DataFreshness, { dot: string; pill: string; defaultLabel: string }> = {
  live: {
    dot: 'bg-emerald-400',
    pill: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
    defaultLabel: 'Live',
  },
  delayed: {
    dot: 'bg-sky-400',
    pill: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
    defaultLabel: 'Delayed',
  },
  stale: {
    dot: 'bg-amber-400',
    pill: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
    defaultLabel: 'Stale',
  },
  simulated: {
    dot: 'bg-violet-400',
    pill: 'border-violet-500/25 bg-violet-500/10 text-violet-300',
    defaultLabel: 'Simulated',
  },
  historical: {
    dot: 'bg-ink/40',
    pill: 'border-ink/15 bg-ink/[0.04] text-ink/70',
    defaultLabel: 'Historical',
  },
};

export function DataFreshnessBadge({ status, label, asOf, className }: DataFreshnessBadgeProps) {
  const s = STYLES[status];
  const text = label ?? s.defaultLabel;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium tracking-wide',
        s.pill,
        className,
      )}
      title={asOf ? `${text} · as of ${asOf}` : text}
      aria-label={asOf ? `Data status: ${text}, as of ${asOf}` : `Data status: ${text}`}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
