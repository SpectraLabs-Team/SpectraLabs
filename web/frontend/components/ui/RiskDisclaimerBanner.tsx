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
        'flex items-center gap-2.5 rounded-xl border border-ink/[0.08] bg-white px-4 py-2 text-[11.5px] leading-snug text-ink/60 shadow-xs dark:bg-zinc-900',
        className,
      )}
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-ink/45" aria-hidden />
      <p className="min-w-0">
        <span className="mr-2 inline-flex items-center rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-ink/70 dark:bg-zinc-800">
          {item.label}
        </span>
        {item.text}
      </p>
    </div>
  );
}
