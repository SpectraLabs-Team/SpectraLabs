'use client';

import { Activity, ExternalLink } from 'lucide-react';
import type { CompanyIntelligenceResponse, SentimentLabel } from '@/lib/intelligence';
import { cn, formatCurrency } from '@/lib/utils';
import type { StudioTab } from '../StudioShell';

const QUICK_TICKERS = ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS'];
const COMPANY_PAGE_SIZE = 10;

function SentimentBadge({ label }: { label: SentimentLabel; confidence?: number }) {
  const cls =
    label === 'positive'
      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
      : label === 'negative'
        ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300'
        : 'border-ink/20 bg-ink/5 text-ink/70';
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] capitalize', cls)}>
      {label}
    </span>
  );
}

interface CompanyIntelligenceSectionProps {
  companySymbol: string;
  companyInput: string;
  companySearchResults: { symbol: string; name?: string; exchange?: string }[];
  companyData: CompanyIntelligenceResponse | null;
  companyPage: number;
  onCompanyInputChange: (val: string) => void;
  onSelectQuickTicker: (sym: string) => void;
  onDrillToCompany: (sym: string) => void;
  onClearSearchResults: () => void;
  onCompanyPageChange: (page: number) => void;
  onSelectPeer: (sym: string) => void;
  onNavigateTab?: (tab: StudioTab) => void;
}

export function CompanyIntelligenceSection({
  companySymbol,
  companyInput,
  companySearchResults,
  companyData,
  companyPage,
  onCompanyInputChange,
  onSelectQuickTicker,
  onDrillToCompany,
  onClearSearchResults,
  onCompanyPageChange,
  onSelectPeer,
  onNavigateTab,
}: CompanyIntelligenceSectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white p-3 text-xs shadow-sm dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_TICKERS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => onSelectQuickTicker(sym)}
              className={cn(
                'rounded-lg border px-2.5 py-1 font-mono text-[11px] transition',
                companySymbol === sym
                  ? 'border-emerald-700/50 bg-emerald-100 text-emerald-950 dark:border-emerald-400/50 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'border-ink/10 text-ink/65 hover:text-ink',
              )}
            >
              {sym}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const next = companyInput.trim().toUpperCase();
              if (next) {
                onClearSearchResults();
                onDrillToCompany(next);
              }
            }}
            className="relative flex flex-wrap items-center gap-2"
          >
            <div className="relative">
              <input
                value={companyInput}
                onChange={(e) => onCompanyInputChange(e.target.value.toUpperCase())}
                placeholder="Ticker (e.g. AAPL, TCS.NS)"
                className="w-52 rounded-lg border border-[#DDE5DF] bg-white px-3 py-1.5 font-mono text-xs text-ink dark:border-ink/15 dark:bg-zinc-900"
              />
              {companySearchResults.length > 0 && (
                <div className="absolute left-0 top-full z-20 mt-1 w-72 rounded-xl border border-[#DDE5DF] bg-white p-1 shadow-lg dark:border-ink/15 dark:bg-zinc-900">
                  {companySearchResults.map((m) => (
                    <button
                      key={m.symbol}
                      type="button"
                      onClick={() => {
                        onClearSearchResults();
                        onDrillToCompany(m.symbol);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-ink/[0.05]"
                    >
                      <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">{m.symbol}</span>
                      <span className="truncate text-[11px] text-ink/70">{m.name ?? m.symbol}</span>
                      {m.exchange && (
                        <span className="shrink-0 rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-ink/60">
                          {m.exchange}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="submit" className="rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition hover:opacity-90">
              Search
            </button>
          </form>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('research')}
              className="rounded-lg border border-ink/15 px-3 py-1 text-xs text-ink hover:border-emerald-500/40"
            >
              Open Company Research →
            </button>
          )}
        </div>
      </div>

      {companyData && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="text-[11px] text-ink/70">Company</div>
              <div className="mt-1 text-sm font-semibold text-ink">{companyData.company_name}</div>
              <div className="font-mono text-[11px] text-emerald-900 dark:text-emerald-400">
                {companyData.symbol} · {companyData.exchange}
              </div>
            </div>
            <div className="rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="flex items-center gap-1.5 text-[11px] text-ink/70">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                Market Snapshot · Yahoo Quote
              </div>
              <div className="mt-1 font-mono text-base font-semibold text-ink">
                {companyData.snapshot?.price !== null && companyData.snapshot?.price !== undefined
                  ? companyData.snapshot.currency === 'INR'
                    ? `₹${companyData.snapshot.price.toLocaleString('en-IN')}`
                    : formatCurrency(companyData.snapshot.price)
                  : 'Unavailable'}
              </div>
              {companyData.snapshot?.change_pct !== null && companyData.snapshot?.change_pct !== undefined && (
                <div
                  className={cn(
                    'font-mono text-xs',
                    companyData.snapshot.change_pct >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400',
                  )}
                >
                  {companyData.snapshot.change_pct >= 0 ? '+' : ''}
                  {companyData.snapshot.change_pct.toFixed(2)}%
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="text-[11px] text-ink/70">Sentiment Coverage</div>
              <div className="mt-1 font-mono text-sm font-semibold text-ink">
                <span className="text-emerald-700 dark:text-emerald-400">{companyData.sentiment_summary.positive} Pos</span>
                {' · '}
                <span className="text-ink/70">{companyData.sentiment_summary.neutral} Neu</span>
                {' · '}
                <span className="text-rose-700 dark:text-rose-400">{companyData.sentiment_summary.negative} Neg</span>
              </div>
              <div className="text-[11px] text-ink/70">{companyData.sentiment_summary.total} recent articles</div>
            </div>
            <div className="rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="text-[11px] text-ink/70">Co-Mentioned Peers</div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {companyData.related_companies.length === 0 ? (
                  <span className="text-xs text-ink/65">None detected</span>
                ) : (
                  companyData.related_companies.slice(0, 4).map((r) => {
                    const peerArts = companyData.articles.filter((a) =>
                      a.entities.some((e) => e.symbol === r.symbol),
                    );
                    const posCount = peerArts.filter((a) => a.sentiment.label === 'positive').length;
                    const posPct = peerArts.length > 0 ? Math.round((posCount / peerArts.length) * 100) : null;
                    return (
                      <button
                        key={r.symbol}
                        type="button"
                        onClick={() => onSelectPeer(r.symbol)}
                        className="rounded border border-ink/15 px-1.5 py-0.5 font-mono text-[10px] text-ink/75 hover:border-emerald-500/40"
                      >
                        {r.symbol} ({r.mentions})
                        {posPct !== null && (
                          <span className={posPct >= 50 ? 'ml-1 text-emerald-700 dark:text-emerald-400' : 'ml-1 text-ink/55'}>
                            · {posPct}% Pos
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Activity className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
              Price &amp; Volume Window Around Recent News
            </div>
            <p className="text-[11px] text-ink/60">{companyData.correlation_disclaimer}</p>
            {companyData.impact_windows.length === 0 ? (
              <div className="text-xs text-ink/70">No overlapping market window bars available for this symbol.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-ink/10 font-mono text-[10px] uppercase text-ink/70">
                    <tr>
                      <th className="py-2 pr-3">Headline</th>
                      <th className="py-2 pr-3">Sentiment</th>
                      <th className="py-2 pr-3 text-right">Prior Close</th>
                      <th className="py-2 pr-3 text-right">Post Close</th>
                      <th className="py-2 pr-3 text-right">Window Return</th>
                      <th className="py-2 text-right">Volume Ratio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/[0.06]">
                    {companyData.impact_windows.map((w) => (
                      <tr key={w.article_id}>
                        <td className="max-w-md truncate py-2.5 pr-3 text-ink">{w.title}</td>
                        <td className="py-2.5 pr-3">
                          <SentimentBadge label={w.sentiment} />
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-ink/75">{w.close_before ?? '—'}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-ink/75">{w.close_after ?? '—'}</td>
                        <td className="py-2.5 pr-3 text-right font-mono">
                          {w.window_return_pct !== null ? (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold',
                                w.window_return_pct >= 0
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
                              )}
                            >
                              {w.window_return_pct >= 0 ? '▲ +' : '▼ '}
                              {w.window_return_pct.toFixed(2)}%
                            </span>
                          ) : (
                            '—'
                          )}
                          {w.window_return_pct !== null && w.sentiment !== 'neutral' && (
                            <span
                              className={cn(
                                'ml-1.5 rounded px-1 py-0.5 text-[9.5px] font-medium',
                                (w.sentiment === 'positive' && w.window_return_pct >= 0) ||
                                  (w.sentiment === 'negative' && w.window_return_pct < 0)
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
                              )}
                            >
                              {(w.sentiment === 'positive' && w.window_return_pct >= 0) ||
                              (w.sentiment === 'negative' && w.window_return_pct < 0)
                                ? 'Aligned'
                                : 'Divergent'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-mono text-ink/75">
                          {w.volume_ratio !== null ? `${w.volume_ratio.toFixed(2)}x` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {companyData.articles.length === 0 && (
            <div className="rounded-xl border border-dashed border-ink/15 p-6 text-center text-xs text-ink/70">
              No recent articles found for {companyData.symbol}.
            </div>
          )}
          {companyData.articles.length > 0 && (
            <div className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="grid gap-3 md:grid-cols-2">
                {companyData.articles
                  .slice((companyPage - 1) * COMPANY_PAGE_SIZE, companyPage * COMPANY_PAGE_SIZE)
                  .map((art) => (
                    <div
                      key={art.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-stone-100/90 p-4 text-xs transition hover:bg-stone-200/60 dark:border-ink/10 dark:bg-ink/[0.04]"
                    >
                      <div className="min-w-[240px] flex-1 space-y-1">
                        <div className="flex items-center gap-2 text-[11px] text-ink/70">
                          <span className="font-semibold text-emerald-900 dark:text-emerald-400">{art.source}</span>
                          <span>· {new Date(art.published_at).toLocaleString('en-US')}</span>
                          <SentimentBadge label={art.sentiment.label} confidence={art.sentiment.confidence} />
                        </div>
                        <div className="font-medium text-ink">{art.title}</div>
                      </div>
                      <a
                        href={art.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Open article"
                        className="shrink-0 rounded p-1 text-ink/50 transition hover:bg-ink/[0.06] hover:text-emerald-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50 dark:hover:text-emerald-400"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  ))}
              </div>
            </div>
          )}
          {companyData.articles.length > COMPANY_PAGE_SIZE && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-[#DDE5DF] bg-white px-4 py-2 text-xs dark:bg-zinc-900">
              <span className="font-mono text-ink/70">
                Page {companyPage} of {Math.ceil(companyData.articles.length / COMPANY_PAGE_SIZE)} · {companyData.articles.length} articles
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={companyPage <= 1}
                  onClick={() => onCompanyPageChange(Math.max(1, companyPage - 1))}
                  className="rounded-lg border border-ink/15 px-3 py-1 font-medium text-ink transition hover:bg-ink/[0.05] disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={companyPage >= Math.ceil(companyData.articles.length / COMPANY_PAGE_SIZE)}
                  onClick={() =>
                    onCompanyPageChange(Math.min(Math.ceil(companyData.articles.length / COMPANY_PAGE_SIZE), companyPage + 1))
                  }
                  className="rounded-lg border border-ink/15 px-3 py-1 font-medium text-ink transition hover:bg-ink/[0.05] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
