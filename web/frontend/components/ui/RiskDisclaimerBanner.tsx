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
        'flex items-start gap-2 px-1 py-0.5 text-[11px] leading-relaxed text-ink/55',
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-900/70 dark:text-emerald-400/80" aria-hidden />
      <p className="min-w-0">
        <span className="mr-1.5 inline-flex items-center rounded bg-emerald-900/[0.08] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-400">
          {item.label}
        </span>
        {item.text}
      </p>
    </div>
  );
}
