'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ExternalLink,
  Flame,
  Newspaper,
  RefreshCw,
  Search,
  Server,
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
import { cn } from '@/lib/utils';
import { CorporateEventsSection } from './data/CorporateEventsSection';
import { ProvidersStatusSection } from './data/ProvidersStatusSection';
import { PulseSidebar } from './data/PulseSidebar';
import { CompanyIntelligenceSection } from './data/CompanyIntelligenceSection';
import type { StudioTab } from './StudioShell';

type IntelArea = 'pulse' | 'company' | 'providers';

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
  const [category] = useState('All');
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'positive' | 'neutral' | 'negative' | 'saved'>('all');
  const [page, setPage] = useState(1);
  const [companyPage, setCompanyPage] = useState(1);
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

  // Stocks in News state
  const [stockSort] = useState<'mentions' | 'positive' | 'negative'>('mentions');
  const [showAllMovers, setShowAllMovers] = useState(false);
  const [stocks, setStocks] = useState<StockInNewsRow[]>([]);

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
          <PulseSidebar
            articles={articles}
            stocks={stocks}
            sentimentStats={sentimentStats}
            sentimentSparkline={sentimentSparkline}
            briefCopied={briefCopied}
            onCopyBrief={() => {
              const topMovers = stocks.slice(0, 3).map((s) => `${s.symbol} (${s.mentions})`).join(', ') || 'None';
              const topHeadlines = articles.slice(0, 5).map((a) => `- [${a.title}](${a.url}) (${a.source})`).join('\n');
              const trendPct = `${sentimentSparkline.latestScore > 0 ? '+' : ''}${Math.round(sentimentSparkline.latestScore * 100)}%`;
              const md = `## Market Intelligence Brief\n- **Sentiment**: +${sentimentStats.positive} Pos / ${sentimentStats.neutral} Neu / -${sentimentStats.negative} Neg (${sentimentStats.total} articles)\n- **7-Day Trend**: ${trendPct}\n- **Top Movers**: ${topMovers}\n\n### Top Headlines\n${topHeadlines}`;
              void navigator.clipboard?.writeText(md);
              setBriefCopied(true);
              setTimeout(() => setBriefCopied(false), 2000);
            }}
            showAllMovers={showAllMovers}
            onToggleShowAllMovers={() => setShowAllMovers((prev) => !prev)}
            watchedSymbols={watchedSymbols}
            onToggleWatch={(symbol) => {
              setWatchedSymbols((prev) => {
                const next = prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol];
                try {
                  window.localStorage.setItem('mathvest_intel_watched', JSON.stringify(next));
                  window.dispatchEvent(new CustomEvent('mathvest:watchlist-updated', { detail: { symbol } }));
                } catch {}
                return next;
              });
            }}
            onDrillToCompany={drillToCompany}
          />
        </div>
      )}

      {/* 3. COMPANY NEWS & MARKET MOVEMENT CORRELATION */}
      {area === 'company' && (
        <CompanyIntelligenceSection
          companySymbol={companySymbol}
          companyInput={companyInput}
          companySearchResults={companySearchResults}
          companyData={companyData}
          companyPage={companyPage}
          onCompanyInputChange={setCompanyInput}
          onSelectQuickTicker={(sym) => {
            setCompanySymbol(sym);
            setCompanyInput(sym);
            setSearchResults([]);
            setEvents([]);
          }}
          onDrillToCompany={drillToCompany}
          onClearSearchResults={() => setCompanySearchResults([])}
          onCompanyPageChange={setCompanyPage}
          onSelectPeer={(sym) => {
            setCompanySymbol(sym);
            setCompanyInput(sym);
          }}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* 5. CORPORATE EVENTS */}
      {area === 'company' && (
        <CorporateEventsSection
          eventsSymbol={eventsSymbol}
          onEventsSymbolChange={setEventsSymbol}
          events={events}
          loading={loading}
          onLoadEvents={(sym) => void loadEvents(sym)}
        />
      )}

      {/* 6. PROVIDERS & ARCHITECTURE */}
      {area === 'providers' && <ProvidersStatusSection providers={providers} />}
    </div>
  );
}
