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
        'flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink/80',
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <p className="min-w-0">
        <span className="mr-2 inline-flex items-center rounded border border-amber-600/30 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-900 dark:border-amber-400/30 dark:text-amber-300">
          {item.label}
        </span>
        {item.text}
      </p>
    </div>
  );
}
