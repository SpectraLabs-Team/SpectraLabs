'use client';

import type { ProvidersStatusResponse } from '@/lib/intelligence';
import { cn } from '@/lib/utils';

interface ProvidersStatusSectionProps {
  providers: ProvidersStatusResponse | null;
}

export function ProvidersStatusSection({ providers }: ProvidersStatusSectionProps) {
  return (
    <div className="space-y-4 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
      <div>
        <div className="text-sm font-semibold text-ink">Financial News &amp; Corporate Filing Providers</div>
        <p className="mt-0.5 text-xs text-ink/60">
          All API credentials are managed strictly on the backend. Unconfigured commercial feeds display their true status rather than fabricating data.
        </p>
      </div>
      {providers ? (
        <div className="space-y-2.5">
          {providers.providers.map((p) => (
            <div
              key={p.id}
              className={cn(
                'flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 text-xs shadow-sm dark:bg-zinc-900',
                p.status === 'active'
                  ? 'border-emerald-300/70 bg-emerald-100/55 dark:border-emerald-500/30 dark:bg-emerald-500/[0.06]'
                  : 'border-stone-200/80 bg-stone-100/90 dark:border-ink/15',
              )}
            >
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  {(p as { last_fetch_ok?: boolean }).last_fetch_ok !== undefined && (
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full',
                        (p as { last_fetch_ok?: boolean }).last_fetch_ok ? 'bg-emerald-500' : 'bg-amber-500',
                      )}
                      title={(p as { last_fetch_ok?: boolean }).last_fetch_ok ? 'Last fetch succeeded' : 'No cached fetch yet'}
                    />
                  )}
                  {p.name}
                </div>
                <div className="mt-0.5 text-[11px] text-ink/60">{p.note}</div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {p.coverage.map((c) => (
                    <span key={c} className="rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-ink/70">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 font-mono text-[10.5px]',
                  p.status === 'active' || p.status === 'configured'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-300'
                    : 'border-ink/20 bg-white text-ink/60',
                )}
              >
                {p.status === 'active'
                  ? 'Active'
                  : p.status === 'configured'
                    ? 'Configured'
                    : 'API Key Required'}{' '}
                ·{' '}
                {p.id.includes('edgar')
                  ? 'On-Demand'
                  : p.status === 'not_configured'
                    ? 'Optional'
                    : 'Live Polling'}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-xs text-ink/70">Loading provider readiness…</div>
      )}
    </div>
  );
}
