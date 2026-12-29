'use client';

import { AlertTriangle } from 'lucide-react';
import { disclaimer, type DisclaimerId } from '@/lib/disclaimers';
import { cn } from '@/lib/utils';

export function RiskDisclaimerBanner({
  id,
  className,
}: {
  id: DisclaimerId;
  className?: string;
}) {
  const item = disclaimer(id);
  return (
    <div
      role="note"
      aria-label={`${item.label} disclaimer`}
      data-disclaimer-id={id}
      className={cn(
        'flex items-start gap-2.5 rounded-xl border border-ink/[0.08] border-l-4 border-l-emerald-900 bg-white px-4 py-2.5 text-xs leading-relaxed text-ink/85 shadow-xs dark:border-l-emerald-500 dark:bg-zinc-900 dark:text-zinc-200',
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-900 dark:text-emerald-400" aria-hidden />
      <p className="min-w-0">
        <span className="mr-1.5 inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-900 border border-emerald-900/20 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
          {item.label}
        </span>
        {item.text}
      </p>
    </div>
  );
}
