'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  ExternalLink,
  Flame,
  Newspaper,
  RefreshCw,
  Search,
  Server,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  fetchCompanyIntelligence,
  fetchCorporateEvents,
  fetchIntelligenceProviders,
  fetchStocksInNews,
  fetchTrendingNews,
  type CompanyIntelligenceResponse,
  type CorporateEventItem,
  type NewsArticle,
  type ProvidersStatusResponse,
  type SentimentLabel,
  type StockInNewsRow,
} from '@/lib/intelligence';
import { cn, formatCurrency } from '@/lib/utils';
import type { StudioTab } from './StudioShell';

type IntelArea = 'pulse' | 'company' | 'providers';

const CATEGORIES = [
  'All',
  'Equities',
  'Earnings',
  'Macroeconomics',
  'Central Bank Decisions',
  'Mergers and Acquisitions',
  'Corporate Announcements',
  'Regulation and Policy',
  'Commodities and Currencies',
];

const QUICK_TICKERS = ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS'];

function SentimentBadge({ label, confidence }: { label: SentimentLabel; confidence?: number }) {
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

export function MarketIntelligence({ onNavigateTab }: { onNavigateTab?: (tab: StudioTab) => void }) {
  const [area, setArea] = useState<IntelArea>('pulse');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Trending News state
  const [market, setMarket] = useState<'all' | 'us' | 'india' | 'global'>('all');
  const [category, setCategory] = useState('All');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'positive' | 'neutral' | 'negative' | 'saved'>('all');
  const [page, setPage] = useState(1);
  const [companyPage, setCompanyPage] = useState(1);
  const COMPANY_PAGE_SIZE = 10;
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [topicFilter, setTopicFilter] = useState<'all' | 'earnings' | 'ai' | 'macro' | 'ma'>('all');
  const [briefCopied, setBriefCopied] = useState(false);
  const [activeArticleIdx, setActiveArticleIdx] = useState<number>(-1);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [sentimentHistory, setSentimentHistory] = useState<
    { date: string; positive: number; neutral: number; negative: number; total: number; net_score: number }[]
  >([]);
  const [searchResults, setSearchResults] = useState<{ symbol: string; name?: string; exchange?: string }[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('mathvest_intel_saved');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [watchedSymbols, setWatchedSymbols] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('mathvest_intel_watched');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchQueryRef = useRef('');
  const trendingReqRef = useRef(0);
  const companyReqRef = useRef(0);
  const PAGE_SIZE = 10;
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);
  const [articles, setArticles] = useState<NewsArticle[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || area !== 'pulse') return;
      if (e.key === 'j') {
        setActiveArticleIdx((prev) => Math.min(prev + 1, Math.min(9, articles.length - 1)));
      } else if (e.key === 'k') {
        setActiveArticleIdx((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 's' && activeArticleIdx >= 0) {
        const target = articles[(page - 1) * 10 + activeArticleIdx];
        if (target?.id) {
          setSavedIds((prev) => (prev.includes(target.id) ? prev.filter((id) => id !== target.id) : [...prev, target.id]));
        }
      } else if (e.key === 'Enter' && activeArticleIdx >= 0) {
        const target = articles[(page - 1) * 10 + activeArticleIdx];
        if (target?.url) window.open(target.url, '_blank', 'noopener,noreferrer');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [area, articles, activeArticleIdx, page]);
  const [retrievedAt, setRetrievedAt] = useState<string | null>(null);
  const [dedupedRemoved, setDedupedRemoved] = useState(0);

  // Stocks in News state
  const [stockSort, setStockSort] = useState<'mentions' | 'positive' | 'negative'>('mentions');
  const [showAllMovers, setShowAllMovers] = useState(false);
  const [stocks, setStocks] = useState<StockInNewsRow[]>([]);
  const [stocksDisclaimer, setStocksDisclaimer] = useState('');

  // Company News & Impact state
  const [companySymbol, setCompanySymbol] = useState('AAPL');

  useEffect(() => {
    setEvents([]);
  }, [companySymbol]);
  const [companyInput, setCompanyInput] = useState('AAPL');
  const [companySearchResults, setCompanySearchResults] = useState<{ symbol: string; name?: string; exchange?: string }[]>([]);
  const [companyData, setCompanyData] = useState<CompanyIntelligenceResponse | null>(null);

  useEffect(() => {
    if (!companyData?.snapshot || companyData.snapshot.price == null) return;
    try {
      window.dispatchEvent(
        new CustomEvent('mathvest:quote-updated', {
          detail: {
            symbol: companyData.symbol,
            price: companyData.snapshot.price,
            change_pct: companyData.snapshot.change_pct,
          },
        }),
      );
    } catch {}
    setStocks((prev) =>
      prev.map((s) =>
        s.symbol === companyData.symbol
          ? {
              ...s,
              price: companyData.snapshot?.price ?? s.price,
              change_pct: companyData.snapshot?.change_pct ?? s.change_pct,
            }
          : s,
      ),
    );
  }, [companyData]);

  // Corporate Events state
  const [eventsSymbol, setEventsSymbol] = useState('AAPL');
  const [events, setEvents] = useState<CorporateEventItem[]>([]);

  // Providers state
  const [providers, setProviders] = useState<ProvidersStatusResponse | null>(null);

  const loadTrending = useCallback(async () => {
    const reqId = ++trendingReqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchTrendingNews({ market, category, q: searchQueryRef.current });
      if (reqId !== trendingReqRef.current) return;
      setArticles(res.articles);
      setLastUpdated(new Date());
      if (Array.isArray((res as unknown as { sentiment_history?: unknown[] }).sentiment_history)) {
        setSentimentHistory(
          (res as unknown as {
            sentiment_history: { date: string; positive: number; neutral: number; negative: number; total: number; net_score: number }[];
          }).sentiment_history,
        );
      }
      setRetrievedAt(res.retrieved_at);
      setDedupedRemoved(res.deduped_removed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load trending financial news.');
    } finally {
      setLoading(false);
    }
  }, [market, category]);

  const loadStocks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchStocksInNews({ market, sort: stockSort });
      setStocks(res.stocks);
      setStocksDisclaimer(res.disclaimer);
      setRetrievedAt(res.retrieved_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Stocks in News.');
    } finally {
      setLoading(false);
    }
  }, [market, stockSort]);

  const loadCompany = useCallback(async (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    const reqId = ++companyReqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCompanyIntelligence(clean);
      if (reqId !== companyReqRef.current) return;
      setCompanyData(res);
      setRetrievedAt(res.retrieved_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to load intelligence for ${clean}.`);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadEvents = useCallback(async (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCorporateEvents(clean);
      setEvents(res.events);
      setRetrievedAt(res.retrieved_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to load corporate events for ${clean}.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchIntelligenceProviders().then(setProviders).catch(() => {});
  }, []);

  useEffect(() => {
    if (area === 'pulse') {
      void loadTrending();
      void loadStocks();
    } else if (area === 'company') {
      void loadCompany(companySymbol);
    }
  }, [area, loadTrending, loadStocks, loadCompany, loadEvents, companySymbol]);

  useEffect(() => {
    if (!autoRefresh || area !== 'pulse') return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadTrending();
      void loadStocks();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, area, loadTrending, loadStocks]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/paper/market/search?q=${encodeURIComponent(q)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { results?: { symbol: string; name?: string; exchange?: string }[] };
        if (!cancelled) setSearchResults((data.results ?? []).slice(0, 8));
      } catch {
        // ignore search errors
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    const q = companyInput.trim();
    if (!q || q.toUpperCase() === companySymbol) {
      setCompanySearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/paper/market/search?q=${encodeURIComponent(q)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { results?: { symbol: string; name?: string; exchange?: string }[] };
        if (!cancelled) setCompanySearchResults((data.results ?? []).slice(0, 8));
      } catch {
        // ignore
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [companyInput, companySymbol]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName ?? '')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const sentimentStats = useMemo(() => {
    let positive = 0;
    let negative = 0;
    let neutral = 0;
    const byScope: Record<string, number> = {};
    for (const a of articles) {
      if (a.sentiment.label === 'positive') positive += 1;
      else if (a.sentiment.label === 'negative') negative += 1;
      else neutral += 1;
      byScope[a.sentiment.scope] = (byScope[a.sentiment.scope] || 0) + 1;
    }
    return { positive, negative, neutral, total: articles.length, byScope };
  }, [articles]);

  const sentimentSparkline = useMemo(() => {
    if (sentimentHistory.length > 0) {
      const len = sentimentHistory.length;
      const points = sentimentHistory.map((h, idx) => {
        const x = len > 1 ? (idx / (len - 1)) * 120 : 60;
        const y = 16 - h.net_score * 12;
        return { key: h.date, score: h.net_score, total: h.total, x, y };
      });
      const hasData = points.some((p) => p.total > 0);
      const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const latestScore = points[points.length - 1]?.score ?? 0;
      return { points, polyline, hasData, latestScore };
    }
    const days = 7;
    const now = new Date();
    const dayKeys: string[] = [];
    const buckets: Record<string, { pos: number; neg: number; total: number }> = {};

    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dayKeys.push(key);
      buckets[key] = { pos: 0, neg: 0, total: 0 };
    }

    for (const a of articles) {
      if (!a.published_at) continue;
      const parsed = new Date(a.published_at);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = parsed.toISOString().slice(0, 10);
      if (!buckets[key]) continue;
      buckets[key].total += 1;
      if (a.sentiment.label === 'positive') buckets[key].pos += 1;
      else if (a.sentiment.label === 'negative') buckets[key].neg += 1;
    }

    const points = dayKeys.map((key, idx) => {
      const b = buckets[key];
      const score = b.total > 0 ? (b.pos - b.neg) / b.total : 0; // -1 to +1
      const x = (idx / (days - 1)) * 120;
      const y = 16 - score * 12; // 4 (top, +1) to 28 (bottom, -1), 16 is neutral
      return { key, score, total: b.total, x, y };
    });

    const hasData = points.some((p) => p.total > 0);
    const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const latestScore = points[points.length - 1]?.score ?? 0;
    return { points, polyline, hasData, latestScore };
  }, [articles, sentimentHistory]);

  const matchesTopic = (a: NewsArticle) => {
    if (topicFilter === 'all') return true;
    const text = `${a.title} ${a.summary}`.toLowerCase();
    if (topicFilter === 'earnings') return /\b(earnings|eps|revenue|q[1-4]|guidance|profit|quarter)\b/.test(text);
    if (topicFilter === 'ai') return /\b(ai|artificial intelligence|nvidia|nvda|chip|semiconductor|gpu|llm|openai)\b/.test(text);
    if (topicFilter === 'macro') return /\b(fed|fomc|inflation|cpi|rate|treasury|gdp|rbi|central bank|macro)\b/.test(text);
    if (topicFilter === 'ma') return /\b(acquire|acquisition|merger|buyout|deal|stake|m&a)\b/.test(text);
    return true;
  };

  const drillToCompany = (sym: string) => {
    setSearchResults([]);
    setCompanySymbol(sym);
    setCompanyInput(sym);
    setCompanyPage(1);
    setEventsSymbol(sym);
    setArea('company');
  };

  const tabs: { id: IntelArea; label: string; icon: typeof Newspaper }[] = [
    { id: 'pulse', label: 'Live Market Pulse', icon: Flame },
    { id: 'company', label: 'Company Deep-Dive', icon: Building2 },
    { id: 'providers', label: 'Data Sources', icon: Server },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-900 dark:text-emerald-400">
              <Newspaper className="h-3.5 w-3.5" />
              Market Intelligence · Live Polling Feeds
            </div>
            <h1 className="mt-1 text-xl font-semibold text-ink">Financial News, Stocks in News &amp; Events</h1>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-ink/60">
              Deduplicated market coverage across US, Indian (NSE/BSE), and global equities with entity resolution, contextual sentiment scoring, SEC EDGAR filings, and news-window market movement context.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink/70">
            {retrievedAt && <span>Updated: {new Date(retrievedAt).toLocaleTimeString()}</span>}
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition',
                autoRefresh
                  ? 'bg-ink text-canvas'
                  : 'border-ink/15 text-ink/70 hover:border-ink/30',
              )}
              title="Toggle 60s auto-refresh"
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', autoRefresh ? 'animate-pulse bg-emerald-500' : 'bg-ink/35')} />
              Live 60s
            </button>
            <button
              type="button"
              onClick={() => {
                if (area === 'pulse') {
                  void loadTrending();
                  void loadStocks();
                } else if (area === 'company') {
                  void loadCompany(companySymbol);
                  void loadEvents(companySymbol);
                } else if (area === 'providers') {
                  void fetchIntelligenceProviders().then(setProviders).catch(() => {});
                }
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-ink hover:border-emerald-500/40 disabled:opacity-50"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Refresh
            </button>
            {lastUpdated && (
              <span className="font-mono text-[11px] text-ink/55">
                Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink/[0.07] pt-3" role="tablist" aria-label="Market Intelligence sections">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={area === t.id}
                onClick={() => setArea(t.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition',
                  area === t.id
                    ? 'bg-ink text-canvas shadow-sm'
                    : 'border border-ink/15 bg-stone-100/60 text-ink/75 hover:bg-ink/[0.06] hover:text-ink dark:bg-ink/[0.04]',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 1. TRENDING NEWS */}
      {area === 'pulse' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-3 text-xs">
            <div className="flex items-center gap-1.5">
              {(['all', 'us', 'india', 'global'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMarket(m)}
                  className={cn(
                    'whitespace-nowrap rounded-lg px-2.5 py-1 capitalize transition',
                    market === m ? 'bg-ink font-semibold text-canvas' : 'border border-ink/15 bg-stone-100/60 text-ink/75 hover:bg-ink/[0.06] hover:text-ink dark:bg-ink/[0.04]',
                  )}
                >
                  {m === 'all' ? 'All Markets' : m === 'us' ? 'US Markets' : m === 'india' ? 'Indian Markets' : 'Others (Macro & FX)'}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadTrending();
              }}
              className="ml-auto flex shrink-0 items-center gap-2"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink/50" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ticker or topic… ( / )"
                  className="w-44 rounded-lg border border-[#DDE5DF] bg-white py-1.5 pl-8 pr-7 text-xs text-ink placeholder:text-ink/45 focus:border-sky-500/60 focus:outline-none dark:border-ink/15 dark:bg-zinc-900 lg:w-52"
                />
                {searchQuery.trim().length > 0 && searchResults.length > 0 && (
                  <div className="absolute left-0 top-full z-20 mt-1 w-72 rounded-xl border border-[#DDE5DF] bg-white p-1 shadow-lg dark:border-ink/15 dark:bg-zinc-900">
                    {searchResults.map((m) => (
                      <button
                        key={m.symbol}
                        type="button"
                        onClick={() => {
                          setSearchQuery(m.symbol);
                          setSearchResults([]);
                          setPage(1);
                          drillToCompany(m.symbol);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-ink/[0.05]"
                      >
                        <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">{m.symbol}</span>
                        <span className="truncate text-[11px] text-ink/70">{m.name ?? m.symbol}</span>
                        {m.exchange && <span className="shrink-0 rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-ink/60">{m.exchange}</span>}
                      </button>
                    ))}
                  </div>
                )}
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1.5 text-xs text-ink/50 hover:text-ink"
                  >
                    ×
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition hover:opacity-90"
              >
                Search
              </button>
            </form>
          </div>


          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'positive', 'neutral', 'negative', 'saved'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSentimentFilter(s);
                  setPage(1);
                }}
                className={cn(
                  'rounded-full px-3 py-1 text-[11px] font-semibold capitalize transition',
                  sentimentFilter === s
                    ? s === 'positive'
                      ? 'border-emerald-500/40 bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-800 dark:text-emerald-300'
                      : s === 'negative'
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-800 dark:text-rose-300'
                        : 'bg-ink text-canvas'
                    : 'bg-ink/[0.05] text-ink/75 hover:bg-ink/[0.1] hover:text-ink',
                )}
              >
                {s === 'all' ? 'All Sentiment' : s === 'positive' ? 'Good (Positive)' : s === 'negative' ? 'Bad (Negative)' : s === 'saved' ? `Saved (${savedIds.length})` : 'Neutral'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'earnings', 'ai', 'macro', 'ma'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTopicFilter(t);
                  setPage(1);
                }}
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition',
                  topicFilter === t
                    ? 'bg-emerald-900 text-white dark:bg-emerald-500/25 dark:text-emerald-200'
                    : 'border border-ink/15 bg-white text-ink/65 hover:text-ink dark:bg-zinc-900',
                )}
              >
                {t === 'all' ? 'All Topics' : t === 'earnings' ? 'Earnings' : t === 'ai' ? 'AI & Semis' : t === 'macro' ? 'Macro / Fed' : 'M&A'}
              </button>
            ))}
          </div>

          {loading && articles.length === 0 ? (
            <div className="space-y-3 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-xl border border-ink/10 bg-ink/[0.04]" />
              ))}
            </div>
          ) : articles.filter((a) => (sentimentFilter === 'all' ? true : sentimentFilter === 'saved' ? savedIds.includes(a.id) : a.sentiment.label === sentimentFilter) && matchesTopic(a)).length === 0 && !loading ? (
            <div className="rounded-xl border border-dashed border-ink/15 p-8 text-center text-xs text-ink/70">
              No articles matched your current filters. Try clearing the search query or selecting All Markets.
            </div>
          ) : (
            <div className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="space-y-3">
              {articles
                .filter((a) => (sentimentFilter === 'all' ? true : sentimentFilter === 'saved' ? savedIds.includes(a.id) : a.sentiment.label === sentimentFilter) && matchesTopic(a))
                .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                .map((art, idx) => (
                <article
                  key={art.id}
                  className={cn(
                    'rounded-xl border p-4 transition dark:border-ink/10',
                    activeArticleIdx === idx && 'ring-2 ring-emerald-500/40',
                    art.sentiment.label === 'positive'
                      ? 'border-emerald-300/70 bg-emerald-100/55 hover:bg-emerald-100/80 dark:bg-emerald-500/[0.06]'
                      : art.sentiment.label === 'negative'
                        ? 'border-rose-300/70 bg-rose-100/55 hover:bg-rose-100/80 dark:bg-rose-500/[0.06]'
                        : 'border-stone-200/80 bg-stone-100/90 hover:bg-stone-200/60 dark:bg-ink/[0.04]',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-2 flex-1 min-w-[240px]">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-2 text-ink/60">
                          <span className="font-semibold text-emerald-900 dark:text-emerald-400">{art.source}</span>
                          <span>·</span>
                          <span>{new Date(art.published_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {Date.now() - new Date(art.published_at).getTime() < 7_200_000 && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9.5px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">Breaking</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSavedIds((prev) => {
                                const next = prev.includes(art.id) ? prev.filter((id) => id !== art.id) : [...prev, art.id];
                                try { window.localStorage.setItem('mathvest_intel_saved', JSON.stringify(next)); } catch {}
                                return next;
                              });
                            }}
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-[10px] font-medium transition',
                              savedIds.includes(art.id)
                                ? 'border-ink bg-ink text-canvas'
                                : 'border-ink/15 text-ink/60 hover:border-ink/30 hover:text-ink',
                            )}
                          >
                            {savedIds.includes(art.id) ? 'Saved' : 'Save'}
                          </button>
                          <SentimentBadge label={art.sentiment.label} confidence={art.sentiment.confidence} />
                        </div>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="select-text text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink hover:underline decoration-ink/25 underline-offset-4">
                          {art.title}
                        </h3>
                        <a
                          href={art.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open article"
                          className="mt-0.5 shrink-0 rounded p-1 text-ink/50 transition hover:bg-ink/[0.06] hover:text-emerald-900 dark:hover:text-emerald-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                      {art.summary && <p className="text-xs leading-5 text-ink/65 line-clamp-2">{art.summary}</p>}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/[0.06] pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {Array.from(new Map(art.entities.map((e) => [e.symbol, e])).values()).slice(0, 5).map((ent, idx) => (
                        <button
                          key={`${art.id}-${ent.symbol}-${idx}`}
                          type="button"
                          onClick={() => drillToCompany(ent.symbol)}
                          title={`${ent.company_name} (${ent.exchange}) · ${ent.role}`}
                          className="rounded-full border border-ink/15 bg-ink/[0.05] px-2 py-0.5 font-mono text-[10px] text-ink/75 transition hover:bg-ink/[0.1]"
                        >
                          {ent.symbol}
                        </button>
                      ))}
                    </div>

                  </div>
                </article>
              ))}
              </div>
              {(() => {
                const filteredCount = articles.filter((a) => (sentimentFilter === 'all' ? true : sentimentFilter === 'saved' ? savedIds.includes(a.id) : a.sentiment.label === sentimentFilter) && matchesTopic(a)).length;
                const totalPages = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));
                if (totalPages <= 1) return null;
                return (
                  <div className="flex items-center justify-between rounded-xl border border-[#DDE5DF] bg-white dark:bg-zinc-900 px-4 py-2.5 text-xs">
                    <span className="font-mono text-ink/70">
                      Page {page} of {totalPages} · {filteredCount} articles
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => { setPage((p) => Math.max(1, p - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        className="rounded-lg border border-ink/15 px-3 py-1 font-medium text-ink transition hover:bg-ink/[0.05] disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => { setPage((p) => Math.min(totalPages, p + 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        className="rounded-lg border border-ink/15 px-3 py-1 font-medium text-ink transition hover:bg-ink/[0.05] disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
          </div>

          {/* Right Sidebar: Sentiment Distribution + Top Mentioned Movers */}
          <aside className="space-y-4 lg:sticky lg:top-4 lg:col-span-4 lg:self-start">
            <div className="rounded-xl border border-[#DDE5DF] bg-white dark:bg-zinc-900 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Market Sentiment</h3>
                <div className="flex items-center gap-2">
                  {sentimentStats.total > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const topMovers = stocks.slice(0, 3).map((s) => `${s.symbol} (${s.mentions})`).join(', ') || 'None';
                        const topHeadlines = articles.slice(0, 5).map((a) => `- [${a.title}](${a.url}) (${a.source})`).join('\n');
                        const trendPct = `${sentimentSparkline.latestScore > 0 ? '+' : ''}${Math.round(sentimentSparkline.latestScore * 100)}%`;
                        const md = `## Market Intelligence Brief\n- **Sentiment**: +${sentimentStats.positive} Pos / ${sentimentStats.neutral} Neu / -${sentimentStats.negative} Neg (${sentimentStats.total} articles)\n- **7-Day Trend**: ${trendPct}\n- **Top Movers**: ${topMovers}\n\n### Top Headlines\n${topHeadlines}`;
                        void navigator.clipboard?.writeText(md);
                        setBriefCopied(true);
                        setTimeout(() => setBriefCopied(false), 2000);
                      }}
                      className="rounded border border-ink/15 px-1.5 py-0.5 text-[10px] font-medium text-ink/70 transition hover:bg-ink/[0.04] hover:text-ink"
                    >
                      {briefCopied ? '✓ Copied' : 'Copy Brief'}
                    </button>
                  )}
                  <span className="font-mono text-[11px] text-ink/65">{sentimentStats.total} articles</span>
                </div>
              </div>
              {sentimentStats.total > 0 ? (
                <>
                  <p className="mt-2 text-xs text-ink/75">
                    {sentimentStats.positive > sentimentStats.negative
                      ? `Bullish tilt · ${Math.round((sentimentStats.positive / sentimentStats.total) * 100)}% positive`
                      : sentimentStats.negative > sentimentStats.positive
                        ? `Bearish tilt · ${Math.round((sentimentStats.negative / sentimentStats.total) * 100)}% negative`
                        : `Balanced / Neutral · ${Math.round((sentimentStats.neutral / sentimentStats.total) * 100)}% neutral`}
                    <span className="ml-1.5 text-[11px] text-ink/55">
                      (
                      {sentimentStats.total >= 30 && Math.abs(sentimentStats.positive - sentimentStats.negative) / sentimentStats.total >= 0.2
                        ? 'Strong signal'
                        : sentimentStats.total >= 10
                          ? 'Moderate signal'
                          : 'Low signal'}
                      )
                    </span>
                  </p>
                  <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-ink/10">
                    <div
                      className="bg-emerald-500 transition-all"
                      style={{ width: `${(sentimentStats.positive / sentimentStats.total) * 100}%` }}
                      title={`Positive: ${sentimentStats.positive}`}
                    />
                    <div
                      className="bg-ink/30 transition-all"
                      style={{ width: `${(sentimentStats.neutral / sentimentStats.total) * 100}%` }}
                      title={`Neutral: ${sentimentStats.neutral}`}
                    />
                    <div
                      className="bg-rose-500 transition-all"
                      style={{ width: `${(sentimentStats.negative / sentimentStats.total) * 100}%` }}
                      title={`Negative: ${sentimentStats.negative}`}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-emerald-700 dark:text-emerald-400">+{sentimentStats.positive} Pos</span>
                    <span className="text-ink/70">{sentimentStats.neutral} Neu</span>
                    <span className="text-rose-700 dark:text-rose-400">-{sentimentStats.negative} Neg</span>
                  </div>
                  {sentimentSparkline.hasData && (
                    <div className="mt-3 border-t border-ink/10 pt-2.5">
                      <div className="flex items-center justify-between text-[11px] text-ink/60">
                        <span>7-Day Sentiment Trend</span>
                        <span className="font-mono">
                          {sentimentSparkline.latestScore > 0
                            ? `+${Math.round(sentimentSparkline.latestScore * 100)}%`
                            : `${Math.round(sentimentSparkline.latestScore * 100)}%`}
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 120 32"
                        className="mt-1.5 h-8 w-full overflow-visible"
                        role="img"
                        aria-label="7-day sentiment sparkline"
                      >
                        <line
                          x1="0"
                          y1="16"
                          x2="120"
                          y2="16"
                          stroke="currentColor"
                          strokeOpacity="0.15"
                          strokeDasharray="2 2"
                        />
                        <polyline
                          fill="none"
                          stroke={sentimentSparkline.latestScore >= 0 ? '#059669' : '#e11d48'}
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={sentimentSparkline.polyline}
                        />
                        {sentimentSparkline.points.map((pt) =>
                          pt.total > 0 ? (
                            <circle
                              key={pt.key}
                              cx={pt.x}
                              cy={pt.y}
                              r="2.2"
                              fill={pt.score > 0 ? '#059669' : pt.score < 0 ? '#e11d48' : '#6b7280'}
                            >
                              <title>{`${pt.key}: ${pt.total} articles (net ${Math.round(pt.score * 100)}%)`}</title>
                            </circle>
                          ) : null,
                        )}
                      </svg>
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-2 text-xs text-ink/65">No articles loaded yet.</p>
              )}
            </div>

            <div className="rounded-xl border border-[#DDE5DF] bg-white dark:bg-zinc-900 p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Top Mentioned Movers</h3>
                <span className="font-mono text-[11px] text-ink/65">{stocks.length} tickers</span>
              </div>
              {stocks.length === 0 ? (
                <p className="mt-2 text-xs text-ink/65">No ticker mentions yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {(showAllMovers ? stocks : stocks.slice(0, 8)).map((row) => (
                    <div
                      key={row.symbol}
                      role="button"
                      tabIndex={0}
                      onClick={() => drillToCompany(row.symbol)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          drillToCompany(row.symbol);
                        }
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-ink/10 px-2.5 py-2 text-left text-xs transition hover:border-emerald-500/40 hover:bg-ink/[0.03]"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-ink">{row.symbol}</div>
                        <div className="truncate text-[11px] text-ink/65">{row.company_name}</div>
                      </div>
                      <div className="flex items-center gap-2 text-right font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setWatchedSymbols((prev) => {
                              const next = prev.includes(row.symbol) ? prev.filter((s) => s !== row.symbol) : [...prev, row.symbol];
                              try { window.localStorage.setItem('mathvest_intel_watched', JSON.stringify(next)); window.dispatchEvent(new CustomEvent('mathvest:watchlist-updated', { detail: { symbol: row.symbol } })); } catch {}
                              return next;
                            });
                          }}
                          className={cn(
                            'rounded border px-1.5 py-0.5 text-[10px] font-medium transition',
                            watchedSymbols.includes(row.symbol)
                              ? 'bg-ink text-canvas'
                              : 'border-ink/15 text-ink/65 hover:border-ink/30 hover:text-ink',
                          )}
                        >
                          {watchedSymbols.includes(row.symbol) ? '✓ Watching' : '+ Watch'}
                        </button>
                        <div>
                          <div className="text-ink/80">{row.mentions} {row.mentions === 1 ? 'mention' : 'mentions'}</div>
                          {row.change_pct != null && (
                            <div className={row.change_pct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                              {row.change_pct >= 0 ? '+' : ''}{row.change_pct.toFixed(2)}%
                            </div>
                          )}
                        </div>
                        <span className="text-ink/35">→</span>
                      </div>
                    </div>
                  ))}
                  {stocks.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllMovers((prev) => !prev)}
                      className="mt-1 w-full rounded-lg border border-ink/15 py-1.5 text-center text-[11px] font-medium text-ink/70 transition hover:bg-ink/[0.04] hover:text-ink"
                    >
                      {showAllMovers ? 'Show top 8' : `Show all (${stocks.length})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* 2. STOCKS IN NEWS */}
      {false && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'us', 'india'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMarket(m)}
                  className={cn(
                    'whitespace-nowrap rounded-lg px-2.5 py-1 capitalize transition',
                    market === m ? 'bg-ink font-semibold text-canvas' : 'text-ink/60 hover:text-ink',
                  )}
                >
                  {m === 'all' ? 'All Markets' : m === 'us' ? 'US' : 'India (NSE/BSE)'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-ink/70">Rank by:</span>
              {([
                { id: 'mentions', label: 'Most Mentioned' },
                { id: 'positive', label: 'Most Positive' },
                { id: 'negative', label: 'Most Negative' },
              ] as const).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStockSort(s.id)}
                  className={cn(
                    'rounded-lg px-2.5 py-1 transition',
                    stockSort === s.id ? 'bg-ink/10 font-semibold text-ink' : 'text-ink/60 hover:text-ink',
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {stocksDisclaimer && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-2 text-[11px] text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{stocksDisclaimer}</span>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 font-mono text-[10.5px] uppercase tracking-wider text-ink/70">
                <tr>
                  <th className="px-4 py-3">Company / Ticker</th>
                  <th className="px-4 py-3">Exchange</th>
                  <th className="px-4 py-3 text-right">Mentions</th>
                  <th className="px-4 py-3 text-right">Articles</th>
                  <th className="px-4 py-3">Sentiment Split (+ / ~ / -)</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Day Change</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06]">
                {stocks.map((row) => (
                  <tr key={row.symbol} className="hover:bg-ink/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{row.company_name}</div>
                      <div className="font-mono text-[10.5px] text-emerald-900 dark:text-emerald-400">{row.symbol}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-ink/70">{row.exchange}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-ink">{row.mentions}</td>
                    <td className="px-4 py-3 text-right font-mono text-ink/75">{row.distinct_articles}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <span className="text-emerald-700 dark:text-emerald-400">+{row.positive_count}</span>
                      {' / '}
                      <span className="text-ink/60">{row.neutral_count}</span>
                      {' / '}
                      <span className="text-rose-700 dark:text-rose-400">-{row.negative_count}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink">
                      {row.price !== null
                        ? row.currency === 'INR'
                          ? `₹${row.price.toLocaleString('en-IN')}`
                          : formatCurrency(row.price)
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {row.change_pct !== null ? (
                        <span className={row.change_pct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                          {row.change_pct >= 0 ? '+' : ''}{row.change_pct.toFixed(2)}%
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => drillToCompany(row.symbol)}
                        className="inline-flex items-center gap-1 rounded-lg border border-ink/15 px-2.5 py-1 text-[11px] text-ink hover:border-emerald-500/40 hover:text-emerald-900 dark:text-emerald-400"
                      >
                        Analyze <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. COMPANY NEWS & MARKET MOVEMENT CORRELATION */}
      {area === 'company' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_TICKERS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => {
                    setCompanySymbol(sym);
                    setCompanyInput(sym);
                    setSearchResults([]);
                    setEvents([]);
                  }}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 font-mono text-[11px] transition',
                    companySymbol === sym
                      ? 'border-accent bg-emerald-100 dark:bg-emerald-500/20 text-emerald-950 dark:text-emerald-300'
                      : 'border-ink/10 text-ink/65 hover:text-ink',
                  )}
                >
                  {sym}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = companyInput.trim().toUpperCase();
                  if (next) {
                    setCompanySearchResults([]);
                    drillToCompany(next);
                  }
                }}
                className="relative flex items-center gap-2"
              >
                <div className="relative">
                  <input
                    value={companyInput}
                    onChange={(e) => setCompanyInput(e.target.value.toUpperCase())}
                    placeholder="Ticker (e.g. AAPL, TCS.NS)"
                    className="w-52 rounded-lg border border-[#DDE5DF] bg-white px-3 py-1.5 dark:border-ink/15 dark:bg-zinc-900 font-mono text-xs text-ink"
                  />
                  {companySearchResults.length > 0 && (
                    <div className="absolute left-0 top-full z-20 mt-1 w-72 rounded-xl border border-[#DDE5DF] bg-white p-1 shadow-lg dark:border-ink/15 dark:bg-zinc-900">
                      {companySearchResults.map((m) => (
                        <button
                          key={m.symbol}
                          type="button"
                          onClick={() => {
                            setCompanySearchResults([]);
                            drillToCompany(m.symbol);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-ink/[0.05]"
                        >
                          <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">{m.symbol}</span>
                          <span className="truncate text-[11px] text-ink/70">{m.name ?? m.symbol}</span>
                          {m.exchange && <span className="shrink-0 rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-ink/60">{m.exchange}</span>}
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
                <>
                <button
                  type="button"
                  onClick={() => onNavigateTab('research')}
                  className="rounded-lg border border-ink/15 px-3 py-1 text-xs text-ink hover:border-emerald-500/40"
                >
                  Open Company Research →
                </button> </>
              )}
            </div>
          </div>

          {companyData && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-4">
                  <div className="text-[11px] text-ink/70">Company</div>
                  <div className="mt-1 text-sm font-semibold text-ink">{companyData.company_name}</div>
                  <div className="font-mono text-[11px] text-emerald-900 dark:text-emerald-400">{companyData.symbol} · {companyData.exchange}</div>
                </div>
                <div className="rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-4">
                  <div className="flex items-center gap-1.5 text-[11px] text-ink/70"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />Market Snapshot · Yahoo Quote</div>
                  <div className="mt-1 font-mono text-base font-semibold text-ink">
                    {companyData.snapshot?.price !== null && companyData.snapshot?.price !== undefined
                      ? companyData.snapshot.currency === 'INR'
                        ? `₹${companyData.snapshot.price.toLocaleString('en-IN')}`
                        : formatCurrency(companyData.snapshot.price)
                      : 'Unavailable'}
                  </div>
                  {companyData.snapshot?.change_pct !== null && companyData.snapshot?.change_pct !== undefined && (
                    <div className={cn('font-mono text-xs', companyData.snapshot.change_pct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')}>
                      {companyData.snapshot.change_pct >= 0 ? '+' : ''}{companyData.snapshot.change_pct.toFixed(2)}%
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-4">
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
                <div className="rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-4">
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
                            onClick={() => {
                              setCompanySymbol(r.symbol);
                              setCompanyInput(r.symbol);
                            }}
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

              {/* News & Market Movement Correlation Window */}
              <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5 space-y-3">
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
                            <td className="py-2.5 pr-3 max-w-md truncate text-ink">{w.title}</td>
                            <td className="py-2.5 pr-3"><SentimentBadge label={w.sentiment} /></td>
                            <td className="py-2.5 pr-3 text-right font-mono text-ink/75">{w.close_before ?? '—'}</td>
                            <td className="py-2.5 pr-3 text-right font-mono text-ink/75">{w.close_after ?? '—'}</td>
                            <td className="py-2.5 pr-3 text-right font-mono">
                              {w.window_return_pct !== null ? (
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold',
                                    w.window_return_pct >= 0
                                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
                                  )}
                                >
                                  {w.window_return_pct >= 0 ? '▲ +' : '▼ '}{w.window_return_pct.toFixed(2)}%
                                </span>
                              ) : '—'}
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

              {/* Company Headlines */}
              {companyData.articles.length === 0 && (
                <div className="rounded-xl border border-dashed border-ink/15 p-6 text-center text-xs text-ink/70">
                  No recent articles found for {companyData.symbol}.
                </div>
              )}
              {companyData.articles.length > 0 && (
              <div className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900">
              <div className="grid gap-3 md:grid-cols-2">
                {companyData.articles.slice((companyPage - 1) * COMPANY_PAGE_SIZE, companyPage * COMPANY_PAGE_SIZE).map((art) => (
                  <div key={art.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-stone-100/90 p-4 text-xs transition hover:bg-stone-200/60 dark:border-ink/10 dark:bg-ink/[0.04]">
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="flex items-center gap-2 text-[11px] text-ink/70">
                        <span className="font-semibold text-emerald-900 dark:text-emerald-400">{art.source}</span>
                        <span>· {new Date(art.published_at).toLocaleString('en-US')}</span>
                        <SentimentBadge label={art.sentiment.label} confidence={art.sentiment.confidence} />
                      </div>
                      <div className="font-medium text-ink">{art.title}</div>
                    </div>
                    <a href={art.url} target="_blank" rel="noopener noreferrer" aria-label="Open article" className="shrink-0 rounded p-1 text-ink/50 transition hover:bg-ink/[0.06] hover:text-emerald-900 dark:hover:text-emerald-400">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
              </div>
              )}
              {companyData.articles.length > COMPANY_PAGE_SIZE && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-[#DDE5DF] bg-white dark:bg-zinc-900 px-4 py-2 text-xs">
                  <span className="font-mono text-ink/70">
                    Page {companyPage} of {Math.ceil(companyData.articles.length / COMPANY_PAGE_SIZE)} · {companyData.articles.length} articles
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={companyPage <= 1}
                      onClick={() => setCompanyPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-ink/15 px-3 py-1 font-medium text-ink transition hover:bg-ink/[0.05] disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={companyPage >= Math.ceil(companyData.articles.length / COMPANY_PAGE_SIZE)}
                      onClick={() => setCompanyPage((p) => Math.min(Math.ceil(companyData.articles.length / COMPANY_PAGE_SIZE), p + 1))}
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
      )}

      {/* 4. MARKET SENTIMENT */}
      {false && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-4">
              <div className="text-xs text-ink/70">Analyzed Articles</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-ink">{sentimentStats.total}</div>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
              <div className="flex items-center gap-1.5 text-xs text-emerald-800 dark:text-emerald-300"><TrendingUp className="h-3.5 w-3.5" /> Positive</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-emerald-800 dark:text-emerald-300">{sentimentStats.positive}</div>
            </div>
            <div className="rounded-xl border border-ink/15 bg-ink/[0.03] p-4">
              <div className="text-xs text-ink/60">Neutral / Ambiguous</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-ink">{sentimentStats.neutral}</div>
            </div>
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.06] p-4">
              <div className="flex items-center gap-1.5 text-xs text-rose-800 dark:text-rose-300"><TrendingDown className="h-3.5 w-3.5" /> Negative</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-rose-800 dark:text-rose-300">{sentimentStats.negative}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5 text-xs space-y-2">
            <div className="font-semibold text-ink">Sentiment Methodology &amp; Limitations</div>
            <p className="text-ink/65 leading-5">
              Model: <span className="font-mono text-emerald-900 dark:text-emerald-400">{providers?.sentiment_model.id ?? 'mathvest-finlex-v1'}</span> —{' '}
              {providers?.sentiment_model.methodology ?? 'Contextual negated financial lexicon with company, macro, and market scope detection.'}
            </p>
            <p className="text-ink/70">
              Scope Breakdown:{' '}
              {Object.entries(sentimentStats.byScope).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'No articles loaded'}
            </p>
          </div>
        </div>
      )}

      {/* 5. CORPORATE EVENTS */}
      {area === 'company' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white p-3 pr-12 text-xs shadow-sm dark:border-ink/15 dark:bg-zinc-900">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink/65">US Issuer Filing Lookup (SEC EDGAR):</span>
                <input
                  value={eventsSymbol}
                  onChange={(e) => setEventsSymbol(e.target.value.toUpperCase())}
                  className="w-32 rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1 font-mono text-xs text-ink"
                />
                <button type="button" onClick={() => void loadEvents(eventsSymbol)} className="rounded-lg bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition hover:opacity-90">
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
                <div key={ev.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-3.5 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-emerald-600/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-900 dark:text-emerald-400">{ev.event_type}</span>
                      <span className="font-semibold text-ink">{ev.company_name} ({ev.symbol})</span>
                      <span className="font-mono text-[11px] text-ink/70">{ev.filing_date}</span>
                    </div>
                    <div className="mt-1 text-ink/70">{ev.title}</div>
                  </div>
                  <a href={ev.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-ink/15 px-2.5 py-1 text-[11px] text-ink hover:border-emerald-500/40">
                    SEC Filing <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. PROVIDERS & ARCHITECTURE */}
      {area === 'providers' && (
        <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5 space-y-4">
          <div>
            <div className="text-sm font-semibold text-ink">Financial News &amp; Corporate Filing Providers</div>
            <p className="mt-0.5 text-xs text-ink/60">
              All API credentials are managed strictly on the backend. Unconfigured commercial feeds display their true status rather than fabricating data.
            </p>
          </div>
          {providers ? (
            <div className="space-y-2.5">
              {providers.providers.map((p) => (
                <div key={p.id} className={cn('flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 text-xs shadow-sm dark:bg-zinc-900', p.status === 'active' ? 'border-emerald-300/70 bg-emerald-100/55 dark:border-emerald-500/30 dark:bg-emerald-500/[0.06]' : 'border-stone-200/80 bg-stone-100/90 dark:border-ink/15')}>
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
                        <span key={c} className="rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-ink/70">{c}</span>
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
      )}
    </div>
  );
}
