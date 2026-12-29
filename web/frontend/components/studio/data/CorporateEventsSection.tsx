'use client';

import { ExternalLink } from 'lucide-react';
import type { CorporateEventItem } from '@/lib/intelligence';

interface CorporateEventsSectionProps {
  eventsSymbol: string;
  onEventsSymbolChange: (symbol: string) => void;
  events: CorporateEventItem[];
  loading: boolean;
  onLoadEvents: (symbol: string) => void;
}

export function CorporateEventsSection({
  eventsSymbol,
  onEventsSymbolChange,
  events,
  loading,
  onLoadEvents,
}: CorporateEventsSectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white p-3 pr-12 text-xs shadow-sm dark:border-ink/15 dark:bg-zinc-900">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-ink/65">US Issuer Filing Lookup (SEC EDGAR):</span>
            <input
              value={eventsSymbol}
              onChange={(e) => onEventsSymbolChange(e.target.value.toUpperCase())}
              className="w-32 rounded-lg border border-ink/15 bg-white px-2.5 py-1 font-mono text-xs text-ink dark:bg-zinc-900"
            />
            <button
              type="button"
              onClick={() => onLoadEvents(eventsSymbol)}
              className="rounded-lg bg-emerald-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90 dark:bg-emerald-700"
            >
              Fetch Filings
            </button>
          </div>
          <p className="mt-1 text-[11px] text-ink/60">Covers 8-K, 10-K, 10-Q, Form 4, DEF 14A via SEC EDGAR</p>
        </div>
      </div>

      {events.length === 0 && !loading ? (
        <div className="rounded-xl border border-dashed border-ink/15 p-6 text-center text-xs text-ink/70">
          No SEC EDGAR filings returned for {eventsSymbol}. (Indian NSE/BSE corporate filing adapters require exchange-licensed feed configuration.)
        </div>
      ) : (
        <div className="space-y-2.5">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white p-3.5 text-xs shadow-sm dark:border-ink/15 dark:bg-zinc-900"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-emerald-600/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-900 dark:text-emerald-400">
                    {ev.event_type}
                  </span>
                  <span className="font-semibold text-ink">
                    {ev.company_name} ({ev.symbol})
                  </span>
                  <span className="font-mono text-[11px] text-ink/70">{ev.filing_date}</span>
                </div>
                <div className="mt-1 text-ink/70">{ev.title}</div>
              </div>
              <a
                href={ev.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-ink/15 px-2.5 py-1 text-[11px] text-ink hover:border-emerald-500/40"
              >
                SEC Filing <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
