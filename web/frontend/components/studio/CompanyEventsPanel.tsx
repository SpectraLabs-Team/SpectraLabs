'use client';

import { useEffect, useState } from 'react';
import { Calendar, ExternalLink, Newspaper, TrendingDown, TrendingUp, Sparkles } from 'lucide-react';
import { API_BASE } from '@/lib/api';

interface CompanyEventItem {
  id: string;
  date: string;
  category: 'earnings' | 'corporate_action' | 'news' | string;
  title: string;
  summary: string;
  source: string;
  url?: string | null;
  return_1d?: number | null;
  rel_volume?: number | null;
}

interface EventsResponse {
  symbol: string;
  as_of: string;
  events: CompanyEventItem[];
}

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All',
  price_catalyst: 'Price Catalysts',
  earnings: 'Earnings',
  corporate_action: 'Corporate Actions',
  news: 'News',
};

const HORIZONS = [
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: '6m', label: '6M' },
  { id: '1y', label: '1Y' },
  { id: '3y', label: '3Y' },
  { id: '5y', label: '5Y' },
] as const;

const PAGE_SIZE = 10;

export function CompanyEventsPanel({ symbol, asOf }: { symbol: string; asOf?: string }) {
  const [events, setEvents] = useState<CompanyEventItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<string>('all');
  const [range, setRange] = useState<string>('1m');
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    setPage(1);
  }, [symbol, asOf, range, filter]);

  useEffect(() => {
    if (!symbol) return;
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams({ symbol, range });
    if (asOf) qs.set('as_of', asOf);
    fetch(`${API_BASE}/api/v1/fundamentals/events?${qs.toString()}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: EventsResponse | null) => {
        if (!cancelled && data?.events) {
          setEvents(data.events);
        }
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, asOf, range]);

  const filtered = filter === 'all' ? events : events.filter((e) => e.category === filter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedEvents = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-canvas">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-900 dark:text-emerald-400">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-ink">Events &amp; Price Catalysts</h3>
            <p className="text-[11px] text-ink/55">
              News, earnings, and corporate actions for {symbol} {asOf ? `as of ${asOf}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-ink/10 bg-ink/[0.02] p-0.5">
            {HORIZONS.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setRange(h.id)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                  range === h.id
                    ? 'bg-ink text-canvas'
                    : 'text-ink/60 hover:text-ink'
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'price_catalyst', 'earnings', 'corporate_action', 'news'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  filter === cat
                    ? 'bg-ink text-canvas'
                    : 'bg-ink/[0.04] text-ink/65 hover:bg-ink/[0.08] hover:text-ink'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-ink/50">Loading events for {symbol}...</div>
      ) : filtered.length === 0 ? (
        <div className="py-8 text-center text-xs text-ink/50">
          No events found for {symbol} in this category.
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
            {pagedEvents.map((ev) => {
            const ret = ev.return_1d;
            const hasRet = typeof ret === 'number' && Number.isFinite(ret);
            const isPos = hasRet && ret >= 0;
            return (
              <div
                key={ev.id}
                className={`rounded-xl border p-4 flex items-start justify-between gap-4 transition ${
                  hasRet
                    ? isPos
                      ? 'border-emerald-300/70 bg-emerald-100/55 hover:bg-emerald-100/80 dark:bg-emerald-500/[0.06]'
                      : 'border-rose-300/70 bg-rose-100/55 hover:bg-rose-100/80 dark:bg-rose-500/[0.06]'
                    : 'border-stone-200/80 bg-stone-100/90 hover:bg-stone-200/60 dark:bg-ink/[0.04]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink/55">
                      <Calendar className="h-3 w-3" />
                      {ev.date}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        ev.category === 'price_catalyst'
                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          : ev.category === 'earnings'
                          ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                          : ev.category === 'corporate_action'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-ink/[0.06] text-ink/70'
                      }`}
                    >
                      {CATEGORY_LABELS[ev.category] ?? ev.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink/50">
                      <Newspaper className="h-3 w-3" />
                      {ev.source}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-ink leading-snug">
                    {ev.url ? (
                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline decoration-ink/30 underline-offset-2 hover:decoration-ink inline-flex items-center gap-1"
                      >
                        <span>{ev.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </a>
                    ) : (
                      ev.title
                    )}
                  </div>
                  {ev.summary && (
                    <p className="text-[11px] text-ink/55 mt-0.5 line-clamp-2">{ev.summary}</p>
                  )}
                </div>

                {(hasRet || (typeof ev.rel_volume === 'number' && ev.rel_volume >= 1.2)) && (
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    {hasRet && (
                      <div
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[11px] font-semibold ${
                          isPos
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        }`}
                        title="1-day stock return on event date"
                      >
                        {isPos ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {isPos ? '+' : ''}
                        {ret.toFixed(2)}%
                      </div>
                    )}
                    {typeof ev.rel_volume === 'number' && ev.rel_volume >= 1.2 && (
                      <span
                        className="font-mono text-[10px] text-ink/55"
                        title="Trading volume relative to 1Y average"
                      >
                        {ev.rel_volume.toFixed(1)}x vol
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          </div>

          <div className="mt-4 pt-3 border-t border-ink/[0.06] flex items-center justify-between text-[11px] text-ink/60">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-ink/10 bg-ink/[0.03] font-medium text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-ink/[0.08]"
              >
                Prev
              </button>
              <span className="font-mono">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-ink/10 bg-ink/[0.03] font-medium text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-ink/[0.08]"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
