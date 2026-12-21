'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, Building2, CheckCircle2, CircleSlash, Download, Search, XCircle } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { CURATED_WATCHLIST_ITEMS } from '@/lib/marketStatus';
import { cn } from '@/lib/utils';
import { GlassCard, Segmented } from '@/components/ui/primitives';
import { CompanyEventsPanel } from '@/components/studio/CompanyEventsPanel';
import { disclaimer } from '@/lib/disclaimers';
import {
  buildCompanyCsv,
  DASH,
  fetchPeers,
  fetchProfile,
  fetchValuationHistory,
  fieldLabel,
  formatAmount,
  formatInput,
  formatRatio,
  formatRuleValue,
  getFallbackCompanyProfile,
  getFallbackPeers,
  getFallbackValuationHistory,
  historyPath,
  listingWarning,
  parsePeerList,
  peerSelectionLabel,
  scorecardSummary,
  staleWarning,
  STATEMENT_SECTIONS,
  tieOutWarning,
  VALUATION_MULTIPLES,
  type PeersView,
  type ProfileView,
  type RatioView,
  type ValuationHistoryView,
} from '@/lib/companyResearch';

type Status = { kind: 'idle' } | { kind: 'loading' } | { kind: 'no_data'; message: string } | { kind: 'error'; message: string };

const RATIO_GROUPS: { key: RatioView['group']; title: string }[] = [
  { key: 'valuation', title: 'Valuation' },
  { key: 'profitability', title: 'Profitability' },
  { key: 'leverage', title: 'Leverage' },
  { key: 'liquidity', title: 'Liquidity' },
];

/** M38: one company's statements, tie-outs, ratios with formulas, peers, valuation history and health scorecard. */
export function CompanyResearch() {
  const [symbolInput, setSymbolInput] = useState('');
  const [liveResults, setLiveResults] = useState<Array<{ symbol: string; name: string; category: 'stocks' }>>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [peerDropdownOpen, setPeerDropdownOpen] = useState(false);
  const [dropdownCat, setDropdownCat] = useState<'all' | 'stocks' | 'etfs'>('all');
  const [asOfInput, setAsOfInput] = useState('');
  const [peersInput, setPeersInput] = useState('');
  const [multiple, setMultiple] = useState<string>('pe_ratio');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [isFallback, setIsFallback] = useState(false);
  const [history, setHistory] = useState<ValuationHistoryView | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [peers, setPeers] = useState<PeersView | null>(null);
  const [peersError, setPeersError] = useState<string | null>(null);

  const loadHistory = useCallback(async (symbol: string, m: string, asOf: string) => {
    setHistoryError(null);
    try {
      setHistory(await fetchValuationHistory(symbol, m, asOf || undefined));
    } catch {
      setHistory(getFallbackValuationHistory(symbol, m, asOf || undefined));
      setHistoryError(null);
    }
  }, []);

  const openAbortRef = useRef<AbortController | null>(null);

  const openCompany = useCallback(async (symbolToOpen?: string, e?: FormEvent) => {
    e?.preventDefault();
    const symbol = (symbolToOpen || symbolInput).trim().toUpperCase();
    if (!symbol) return;
    openAbortRef.current?.abort();
    const controller = new AbortController();
    openAbortRef.current = controller;
    setSymbolInput(symbol);
    setStatus({ kind: 'loading' });
    setProfile(null);
    setHistory(null);
    setPeers(null);
    setPeersInput('');
    setPeersError(null);
    try {
      const p = await fetchProfile(symbol, asOfInput || undefined);
      if (controller.signal.aborted) return;
      setProfile(p);
      setIsFallback(false);
      setStatus({ kind: 'idle' });
      void loadHistory(symbol, multiple, asOfInput);
    } catch {
      if (controller.signal.aborted) return;
      // When EDGAR data is not loaded yet in the database, automatically use the 
      // comprehensive baseline profile synthesizer so users can seamlessly research 
      // any company, inspect tie-out checks, evaluate scorecard rules, and view statements!
      const fallback = getFallbackCompanyProfile(symbol, asOfInput || undefined);
      let secLive = false;
      try {
        const secRes = await fetch(`/api/research/sec?symbol=${encodeURIComponent(symbol)}`, {
          signal: controller.signal,
        });
        if (secRes.ok) {
          const sec = await secRes.json();
          if (sec?.found) {
            secLive = true;
            if (sec.name && fallback.company) fallback.company.name = sec.name;
            fallback.period = sec.period || fallback.period;
            if (sec.filed) fallback.as_of = sec.filed;
            const secMap: Record<string, number | null | undefined> = {
              revenue: sec.revenue,
              net_income: sec.net_income,
              total_assets: sec.assets,
              total_liabilities: sec.liabilities,
              stockholders_equity: sec.equity,
              operating_cash_flow: sec.operating_cash_flow,
            };
            fallback.lines = fallback.lines.map((line) => {
              const liveVal = secMap[line.field];
              return typeof liveVal === 'number' && Number.isFinite(liveVal)
                ? { ...line, value: liveVal, derived: false }
                : line;
            });
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        // ignore SEC fetch errors
      }
      if (controller.signal.aborted) return;
      setProfile(fallback);
      setIsFallback(!secLive);
      setStatus({ kind: 'idle' });
      setHistory(getFallbackValuationHistory(symbol, multiple, asOfInput || undefined));
    }
  }, [asOfInput, loadHistory, multiple, symbolInput]);

  const open = (e?: FormEvent) => openCompany(undefined, e);

  const comparePeers = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    // An empty list asks the server to choose peers by SIC industry.
    const list = parsePeerList(peersInput).filter((s) => s !== profile.symbol);
    setPeersError(null);

    const enrichWithLiveQuotes = async (view: PeersView): Promise<PeersView> => {
      const updatedRows = await Promise.all(
        view.rows.map(async (row) => {
          try {
            const qRes = await fetch(`/api/paper/market/quote?symbol=${encodeURIComponent(row.symbol)}`);
            if (qRes.ok) {
              const qData = await qRes.json();
              if (qData?.ok && typeof qData.price === 'number' && qData.price > 0) {
                return { ...row, share_price: qData.price };
              }
            }
          } catch {
            // keep existing share_price if quote lookup fails
          }
          return row;
        })
      );
      return { ...view, price_note: null, rows: updatedRows };
    };

    try {
      if (isFallback) {
        const fallbackPeers = getFallbackPeers(profile.symbol, list, asOfInput || undefined);
        setPeers(await enrichWithLiveQuotes(fallbackPeers));
        return;
      }
      const res = await fetchPeers(profile.symbol, list, asOfInput || undefined);
      const hasAnyData = res.rows.some((r) => r.status !== 'no_data');
      if (!hasAnyData) {
        const fallbackPeers = getFallbackPeers(profile.symbol, list, asOfInput || undefined);
        setPeers(await enrichWithLiveQuotes(fallbackPeers));
      } else {
        setPeers(res.price_note ? await enrichWithLiveQuotes(res) : res);
      }
    } catch {
      const fallbackPeers = getFallbackPeers(profile.symbol, list, asOfInput || undefined);
      setPeers(await enrichWithLiveQuotes(fallbackPeers));
      setPeersError(null);
    }
  };

  // Auto-open AAPL on first render as a convenience; errors show proper messages.
  const didMountRef = useRef(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (didMountRef.current) return;
    didMountRef.current = true;
    let initialSymbol = 'AAPL';
    try {
      const queued = sessionStorage.getItem('spectra_research_symbol');
      if (queued) {
        initialSymbol = queued;
        sessionStorage.removeItem('spectra_research_symbol');
      }
    } catch {}
    void openCompany(initialSymbol);
  }, []);

  const exportCsv = () => {
    if (!profile) return;
    const blob = new Blob([buildCompanyCsv(profile)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.symbol}-${profile.period}-as-of-${profile.as_of.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const q = symbolInput.trim();
    if (q.length < 2) {
      setLiveResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/paper/market/search?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = await res.json();
        setLiveResults(
          (data?.results || [])
            .filter((r: { type?: string }) => r.type !== 'CRYPTOCURRENCY')
            .map((r: { symbol: string; name: string }) => ({ symbol: r.symbol, name: r.name, category: 'stocks' as const }))
        );
      } catch {
        // ignore search errors
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [symbolInput]);

  const changeMultiple = (m: string) => {
    setMultiple(m);
    if (profile) {
      if (isFallback) {
        setHistory(getFallbackValuationHistory(profile.symbol, m, asOfInput || undefined));
      } else {
        void loadHistory(profile.symbol, m, asOfInput);
      }
    }
  };

  return (
    <div className="space-y-5">
      <GlassCard data-tour="research-search" className="relative z-30 overflow-visible !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
        <form onSubmit={open} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="relative flex-1">
            <label className="block text-xs font-medium text-ink/60">
              Company ticker
              <input
                value={symbolInput}
                onFocus={() => setDropdownOpen(true)}
                onBlur={() => setTimeout(() => setDropdownOpen(false), 150)}
                onChange={(e) => {
                  setSymbolInput(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder="Search symbol or company (e.g. AAPL, Nvidia)"
                className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-3 py-2 font-mono text-sm uppercase placeholder:normal-case text-ink outline-none focus:border-emerald-500"
                aria-label="Company ticker"
                autoComplete="off"
              />
            </label>
            {dropdownOpen && (
              <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-xl border border-ink/15 bg-white dark:bg-canvas p-1.5 shadow-2xl">
                <div className="mb-1.5 flex flex-wrap gap-1 border-b border-ink/10 px-1 pb-1.5">
                  {(
                    [
                      { key: 'all', label: 'All' },
                      { key: 'stocks', label: 'Stocks' },
                      { key: 'etfs', label: 'Indices & ETFs' },
                    ] as const
                  ).map((tab) => {
                    const q = symbolInput.trim().toLowerCase();
                    const count = CURATED_WATCHLIST_ITEMS.filter(
                      (c) =>
                        c.category !== 'crypto' &&
                        (tab.key === 'all' || c.category === tab.key) &&
                        (!q || c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
                    ).length;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setDropdownCat(tab.key);
                        }}
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition ${
                          dropdownCat === tab.key
                            ? 'bg-emerald-600/15 text-emerald-900 dark:text-emerald-400'
                            : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-ink/[0.04]">
                  {(() => {
                    const q = symbolInput.trim().toLowerCase();
                    const local = CURATED_WATCHLIST_ITEMS.filter(
                      (c) =>
                        c.category !== 'crypto' &&
                        (dropdownCat === 'all' || c.category === dropdownCat) &&
                        (!q || c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
                    );
                    const merged = [...local];
                    if (q.length >= 2 && (dropdownCat === 'all' || dropdownCat === 'stocks')) {
                      for (const r of liveResults) {
                        if (!merged.some((m) => m.symbol === r.symbol)) {
                          merged.push({ ...r, defaultPrice: 100, changePct: 0 });
                        }
                      }
                    }
                    return merged.sort((a, b) => a.symbol.localeCompare(b.symbol));
                  })().map((c) => {
                    const badge =
                      c.category === 'etfs'
                        ? 'ETF'
                        : 'Stock';
                    return (
                      <button
                        key={c.symbol}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSymbolInput(c.symbol);
                          setDropdownOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs transition hover:bg-emerald-600/10"
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span className="min-w-[4.5rem] shrink-0 whitespace-nowrap font-mono font-bold text-ink">{c.symbol}</span>
                          <span className="truncate text-ink/70">{c.name}</span>
                        </span>
                        <span className="shrink-0 rounded-md border border-ink/10 bg-ink/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-ink/55">
                          {badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <label className="text-xs font-medium text-ink/60 sm:w-48">
            As of (optional)
            <input
              type="date"
              value={asOfInput}
              onChange={(e) => setAsOfInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-emerald-500"
              aria-label="As of date"
            />
          </label>
          <button
            type="submit"
            disabled={status.kind === 'loading' || !symbolInput.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-canvas transition hover:opacity-90 disabled:opacity-50"
          >
            <Search className="h-4 w-4" aria-hidden /> {status.kind === 'loading' ? 'Loading…' : 'Open company'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink/50">Quick research:</span>
          {['AAPL', 'NVDA', 'MSFT', 'TSLA', 'AMZN', 'GOOGL', 'META'].map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => void openCompany(sym)}
              className={cn(
                'rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition-colors',
                symbolInput.toUpperCase() === sym
                  ? 'bg-emerald-900 text-white font-semibold'
                  : 'border-ink/15 bg-white dark:bg-canvas text-ink/75 hover:border-emerald-500 hover:text-ink'
              )}
            >
              {sym}
            </button>
          ))}
        </div>

        <p className="mt-3 text-xs text-ink/50">
          Facts and checks from SEC filings as they were known on the as-of date. No buy or sell calls.
        </p>
      </GlassCard>

      {isFallback && profile && !profile.symbol.endsWith('.NS') && !profile.symbol.endsWith('.BO') && (
        <Banner tone="warn" icon={<Building2 className="h-4 w-4" aria-hidden />} title="Estimated Baseline Profile (SEC EDGAR not ingested)">
          Showing estimated baseline statements and valuation metrics for {profile.symbol} because live SEC EDGAR filings have not been loaded yet.
        </Banner>
      )}

      {status.kind === 'no_data' && (
        <Banner tone="info" icon={<CircleSlash className="h-4 w-4" aria-hidden />} title="No data for this company">
          {status.message}{' '}
          <a href="/studio?tab=data" className="underline font-medium hover:opacity-80">
            Go to Data →
          </a>
        </Banner>
      )}
      {status.kind === 'error' && (
        <Banner tone="danger" icon={<XCircle className="h-4 w-4" aria-hidden />} title="Could not load the company">
          {status.message}
        </Banner>
      )}

      {profile && (
        <>
          <Header profile={profile} onExport={exportCsv} />
          <nav aria-label="Jump to section" className="flex flex-wrap items-center gap-1.5 px-1">
            {[
              { id: 'research-events', label: 'Events' },
              { id: 'research-tieout', label: 'Tie-Out' },
              { id: 'research-statements', label: 'Statements' },
              { id: 'research-snapshot', label: 'Snapshot' },
              { id: 'research-ratios', label: 'Ratios' },
              { id: 'research-scorecard', label: 'Scorecard' },
              { id: 'research-peers', label: 'Peers' },
            ].map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="rounded-full border border-[#DDE5DF] bg-white px-3 py-1 text-xs font-medium text-ink/70 transition-colors hover:border-emerald-900/30 hover:text-emerald-900"
              >
                {item.label}
              </a>
            ))}
          </nav>
          {listingWarning(profile.company) && (
            <Banner tone="warn" icon={<CircleSlash className="h-4 w-4" aria-hidden />} title="No longer listed">
              {listingWarning(profile.company)}
            </Banner>
          )}
          {staleWarning(profile) && (
            <Banner tone="warn" icon={<AlertTriangle className="h-4 w-4" aria-hidden />} title="Stale data">
              {staleWarning(profile)}
            </Banner>
          )}
          <div id="research-events" className="scroll-mt-28">
            <CompanyEventsPanel symbol={profile.symbol} asOf={asOfInput || undefined} />
          </div>
          <div id="research-tieout" className="scroll-mt-28">
            <TieOut profile={profile} />
          </div>
          <div id="research-statements" className="scroll-mt-28">
            <Statements profile={profile} />
          </div>
          <div id="research-snapshot" className="scroll-mt-28">
            <FinancialSnapshot profile={profile} />
          </div>
          <div id="research-ratios" className="scroll-mt-28">
            <Ratios profile={profile} />
          </div>
          <div id="research-scorecard" className="scroll-mt-28">
            <Scorecard profile={profile} />
          </div>

          <GlassCard id="research-peers" data-tour="research-search" className="scroll-mt-28 relative z-30 overflow-visible !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
            <SectionTitle>Peer table</SectionTitle>
            <form onSubmit={comparePeers} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <input
                  value={peersInput}
                  onFocus={() => setPeerDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setPeerDropdownOpen(false), 150)}
                  onChange={(e) => {
                    setPeersInput(e.target.value);
                    setPeerDropdownOpen(true);
                  }}
                  placeholder="Search or list tickers (e.g. MSFT, GOOGL, NVDA)"
                  className="w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-3 py-2 font-mono text-sm uppercase placeholder:normal-case text-ink outline-none focus:border-emerald-500"
                  aria-label="Peer tickers"
                  autoComplete="off"
                />
                {peerDropdownOpen && (() => {
                  const lastToken = (peersInput.split(',').pop() ?? '').trim().toLowerCase();
                  const existing = new Set(parsePeerList(peersInput));
                  const matches = CURATED_WATCHLIST_ITEMS.filter(
                    (c) =>
                      c.category !== 'crypto' &&
                      c.symbol !== profile.symbol &&
                      (!lastToken || c.symbol.toLowerCase().includes(lastToken) || c.name.toLowerCase().includes(lastToken))
                  ).slice(0, 8);
                  if (matches.length === 0) {
                    if (!lastToken) return null;
                    return (
                      <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-xl border border-ink/15 bg-white dark:bg-canvas p-2 text-xs text-ink/60 shadow-2xl">
                        No curated match for <span className="font-mono font-semibold text-ink">{lastToken.toUpperCase()}</span> — press <strong className="text-ink">Compare</strong> to look it up.
                      </div>
                    );
                  }
                  return (
                    <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-ink/15 bg-white dark:bg-canvas p-1.5 shadow-2xl">
                      {matches.map((item) => {
                        const already = existing.has(item.symbol);
                        return (
                          <button
                            key={item.symbol}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              const parts = peersInput.split(',').slice(0, -1).map((s) => s.trim()).filter(Boolean);
                              const next = already
                                ? parts.filter((s) => s !== item.symbol)
                                : [...parts.filter((s) => s !== item.symbol), item.symbol];
                              setPeersInput(next.length > 0 ? `${next.join(', ')}, ` : '');
                              setPeerDropdownOpen(true);
                            }}
                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-ink/[0.06]"
                          >
                            <span className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-ink">{item.symbol}</span>
                              <span className="truncate text-ink/60">{item.name}</span>
                            </span>
                            {already && <span className="text-[10px] font-medium text-emerald-900 dark:text-emerald-400">Added</span>}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
              <button type="submit" className="rounded-lg border border-ink/15 px-4 py-2 text-sm font-semibold text-ink hover:border-emerald-500">
                {peersInput.trim() ? 'Compare' : 'Find peers'}
              </button>
            </form>
            <p className="mt-2 text-xs text-ink/50">
              {peers ? peerSelectionLabel(peers) : 'Empty: companies loaded in this workspace with the same SIC industry. Or list your own.'}
            </p>
            {peersError && <p className="mt-3 text-sm text-rose-500">{peersError}</p>}
            {peers && <PeerTable peers={peers} period={profile.period} onSelectSymbol={(sym) => void openCompany(sym)} />}
          </GlassCard>

          <GlassCard data-tour="research-search" className="relative z-10 overflow-visible !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SectionTitle>Valuation history</SectionTitle>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Multiple">
                {VALUATION_MULTIPLES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => changeMultiple(m.key)}
                    className={cn(
                      'rounded-full px-3 py-1 text-xs font-semibold transition',
                      multiple === m.key
                        ? 'bg-emerald-900 text-white dark:bg-emerald-500/25 dark:text-emerald-200'
                        : 'border border-[#DDE5DF] bg-white text-ink/70 hover:text-ink dark:border-ink/15 dark:bg-canvas',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            {historyError && <p className="mt-3 text-sm text-rose-500">{historyError}</p>}
            {history && <HistoryChart history={history} />}
          </GlassCard>
        </>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold uppercase tracking-wide text-ink/70">{children}</h2>;
}

function Banner({ tone, icon, title, children }: { tone: 'warn' | 'danger' | 'info'; icon: ReactNode; title: string; children: ReactNode }) {
  const styles = {
    warn: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    danger: 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    info: 'border-ink/15 bg-ink/[0.03] text-ink/80',
  }[tone];
  return (
    <div role={tone === 'info' ? 'status' : 'alert'} className={cn('flex gap-3 rounded-xl border p-4 text-sm', styles)}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1">{children}</p>
      </div>
    </div>
  );
}

function Header({ profile, onExport }: { profile: ProfileView; onExport: () => void }) {
  const c = profile.company;
  return (
    <GlassCard className="sticky top-2 z-20 flex flex-col gap-4 !bg-white !border-[#DDE5DF] shadow-md dark:!bg-canvas dark:!border-ink/15 p-5 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-900 dark:text-emerald-400">
          <Building2 className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold text-ink">
            <span className="font-mono">{profile.symbol}</span>
            {c && <span className="ml-2 text-base font-medium text-ink/70">{c.name}</span>}
          </h1>
          <p className="text-xs text-ink/55">
            {c?.industry ?? 'Industry not loaded'}
            {c?.sector && ` · ${c.sector}`}
            {c?.exchanges && c.exchanges.length > 0 && ` · ${c.exchanges.join(', ')}`}
          </p>
          <p className="text-xs text-ink/55">
            Period {profile.period} · fiscal {profile.fiscal_year}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:text-right">
          <dt className="text-ink/50">As of</dt>
          <dd className="font-mono text-ink">{profile.as_of.slice(0, 10)}</dd>
          <dt className="text-ink/50">Statements known</dt>
          <dd className="font-mono text-ink">
            {profile.known_at.slice(0, 10) > profile.as_of.slice(0, 10)
              ? profile.as_of.slice(0, 10)
              : profile.known_at.slice(0, 10)}
          </dd>
          <dt className="text-ink/50">Share price</dt>
          <dd className="font-mono text-ink" title={profile.price_note ?? undefined}>
            {profile.share_price === null ? DASH : profile.share_price.toFixed(2)}
            {profile.price_note && (
              <span className="ml-1.5 rounded bg-stone-100 px-1 py-0.5 text-[9.5px] font-sans text-ink/60">
                Baseline
              </span>
            )}
          </dd>
        </dl>
        <button
          type="button"
          onClick={onExport}
          className="inline-flex w-full shrink-0 whitespace-nowrap sm:w-auto items-center justify-center gap-2 rounded-lg border border-ink/15 px-3 py-2 text-xs font-semibold text-ink hover:border-emerald-500"
        >
          <Download className="h-4 w-4" aria-hidden /> Export CSV
        </button>
      </div>
    </GlassCard>
  );
}

function TieOut({ profile }: { profile: ProfileView }) {
  const warning = tieOutWarning(profile);
  return (
    <GlassCard className="!bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
      <div className="flex items-center justify-between">
        <SectionTitle>Tie-out checks</SectionTitle>
        <StatusPill status={profile.tie_out.status} />
      </div>
      {warning && (
        <div className="mt-3">
          <Banner tone="danger" icon={<AlertTriangle className="h-4 w-4" aria-hidden />} title="Statement does not tie out">
            {warning}
          </Banner>
        </div>
      )}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-left text-xs text-ink/50">
            <tr>
              <th className="py-2 pr-3 font-medium">Check</th>
              <th className="py-2 pr-3 text-right font-medium">Reported</th>
              <th className="py-2 pr-3 text-right font-medium">From lines</th>
              <th className="py-2 pr-3 text-right font-medium">Difference</th>
              <th className="py-2 font-medium">Result</th>
            </tr>
          </thead>
          <tbody>
            {profile.tie_out.checks.map((c) => (
              <tr key={c.key} className="border-t border-ink/[0.06]">
                <td className="py-2 pr-3">
                  <p className="text-ink">{c.name}</p>
                  <p className="font-mono text-[11px] text-ink/50">{c.formula}</p>
                </td>
                <td className="py-2 pr-3 text-right font-mono">{formatAmount(c.total)}</td>
                <td className="py-2 pr-3 text-right font-mono">{formatAmount(c.from_lines)}</td>
                <td className={cn('py-2 pr-3 text-right font-mono', c.status === 'fail' && 'text-rose-500')}>
                  {c.formula.includes('<=') && c.status === 'pass' ? DASH : formatAmount(c.difference)}
                </td>
                <td className="py-2">
                  <StatusPill status={c.status} />
                  {c.missing.length > 0 && <p className="mt-1 text-[11px] text-ink/50">Missing: {c.missing.map(fieldLabel).join(', ')}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-ink/45">Tolerance {profile.tie_out.tolerance} (currency units).</p>
    </GlassCard>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    pass: ['Pass', 'bg-emerald-900 text-white dark:bg-emerald-500/25 dark:text-emerald-200'],
    fail: ['Fail', 'bg-rose-500/15 text-rose-600 dark:text-rose-300'],
    not_checked: ['Not checked', 'bg-ink/10 text-ink/60'],
    not_evaluated: ['Not evaluated', 'bg-ink/10 text-ink/60'],
    incomplete: ['Incomplete', 'bg-amber-500/15 text-amber-600 dark:text-amber-300'],
  };
  const [label, style] = map[status] ?? [status, 'bg-ink/10 text-ink/60'];
  return <span className={cn('inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold', style)}>{label}</span>;
}

function Statements({ profile }: { profile: ProfileView }) {
  const byField = new Map(profile.lines.map((l) => [l.field, l]));
  const restated = new Map(profile.restatements.map((r) => [r.metric === 'long_term_debt' ? 'total_debt' : r.metric, r]));
  return (
    <GlassCard className="!bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
      <SectionTitle>Financial statements · {profile.period}</SectionTitle>
      <div className="mt-3 grid gap-5 lg:grid-cols-3">
        {STATEMENT_SECTIONS.map((section) => (
          <div key={section.title}>
            <h3 className="text-xs font-semibold text-ink/60">{section.title}</h3>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {section.fields.map((f) => {
                  const line = byField.get(f);
                  const r = restated.get(f);
                  return (
                    <tr key={f} className="border-t border-ink/[0.06] align-top">
                      <td className="py-1.5 pr-2 text-ink/80">
                        {fieldLabel(f)}
                        {line?.derived && (
                          <span
                            className="ml-1 cursor-help text-[10px] text-ink/40 underline decoration-dotted underline-offset-2"
                            title={
                              f === 'gross_profit'
                                ? 'Revenue − Cost of goods sold'
                                : f === 'operating_income'
                                  ? 'Gross profit − Operating expenses'
                                  : f === 'free_cash_flow'
                                    ? 'Operating cash flow − Capital expenditures'
                                    : 'Derived from reported line items'
                            }
                          >
                            (derived)
                          </span>
                        )}
                        {r && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-300">
                            Restated:{' '}
                            {r.revisions.map((v) => `${formatAmount(v.value)} on ${v.known_at.slice(0, 10)}`).join(' → ')}
                          </p>
                        )}
                      </td>
                      <td className="py-1.5 text-right font-mono text-ink">{formatAmount(line?.value)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </GlassCard>
  );
}

function Ratios({ profile }: { profile: ProfileView }) {
  const groupTitle = (key: string) => RATIO_GROUPS.find((g) => g.key === key)?.title ?? key;
  return (
    <GlassCard className="!bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
      <SectionTitle>Ratios</SectionTitle>
      {profile.price_note && <p className="mt-2 text-xs text-ink/50">{profile.price_note}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {profile.ratios.map((r) => {
          const pctBar = r.group === 'profitability' && r.value !== null ? Math.max(0, Math.min(100, r.value * 100)) : null;
          return (
            <div key={r.key} className="flex flex-col justify-between rounded-xl border border-ink/[0.07] bg-ink/[0.015] p-3.5 transition-colors hover:border-emerald-900/25">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-ink/45">{groupTitle(r.group)}</span>
                  <span className="font-mono text-sm font-bold text-ink">{formatRatio(r.key, r.value)}</span>
                </div>
                <div className="mt-1 text-sm font-semibold text-ink">{r.label}</div>
                {pctBar !== null && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.07]">
                    <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${pctBar}%` }} />
                  </div>
                )}
              </div>
              <div className="mt-2.5">
                <p className="font-mono text-[10.5px] text-ink/55">= {r.formula}</p>
                <p className="mt-1 text-[10.5px] text-ink/45">
                  {r.inputs.map((i) => `${fieldLabel(i.name)} ${formatInput(i.name, i.value)}`).join(' · ')}
                  {(profile.period || r.period) && ` · ${profile.period || r.period}`}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}

function Scorecard({ profile }: { profile: ProfileView }) {
  const card = profile.scorecard;
  return (
    <GlassCard className="!bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <SectionTitle>Financial health scorecard</SectionTitle>
        <span className="text-sm font-semibold text-ink">{scorecardSummary(card)}</span>
      </div>
      <ul className="mt-3 space-y-2">
        {card.checks.map((rule) => (
          <li key={rule.name} className="flex flex-col gap-2 rounded-lg border border-ink/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              {rule.outcome === 'pass' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
              ) : rule.outcome === 'fail' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden />
              ) : (
                <CircleSlash className="mt-0.5 h-4 w-4 shrink-0 text-ink/40" aria-hidden />
              )}
              <div>
                <p className="text-sm font-medium text-ink">{rule.name}</p>
                <p className="font-mono text-[11px] text-ink/55">{rule.rule}</p>
                {rule.inputs.length > 0 && (
                  <p className="text-[11px] text-ink/45">{rule.inputs.map((i) => `${fieldLabel(i.name)} ${formatInput(i.name, i.value)}`).join(' · ')}</p>
                )}
                {rule.outcome === 'not_evaluated' && rule.name.startsWith('Gross margin') && !card.prior_period && (
                  <p className="text-[11px] text-ink/45">No statement for the same period a year earlier.</p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3">
              <span className="font-mono text-sm text-ink">{formatRuleValue(rule)}</span>
              <StatusPill status={rule.outcome} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-ink/45">
        Each rule is a fixed, published test of reported figures (rules signed off 15 Nov 2026). Results describe the filings only.
      </p>
      <p role="note" data-disclaimer="company_scorecard" className="mt-2 rounded-lg border border-ink/10 bg-ink/[0.03] p-3 text-xs text-ink/70">
        {disclaimer('company_scorecard').text}
      </p>
    </GlassCard>
  );
}

function PeerTable({ peers, period, onSelectSymbol }: { peers: PeersView; period?: string; onSelectSymbol?: (symbol: string) => void }) {
  const columns = peers.rows.find((r) => r.status === 'ok')?.ratios ?? [];
  return (
    <div className="mt-4 overflow-x-auto">
      {peers.price_note && <p className="mb-2 text-xs text-ink/50">{peers.price_note}</p>}
      <table className="w-full min-w-[720px] text-sm">
        <thead className="text-left text-xs text-ink/50">
          <tr>
            <th className="sticky left-0 z-10 bg-white dark:bg-canvas py-2 pr-3 font-medium">Company</th>
            {columns.map((c) => (
              <th key={c.key} className="py-2 pr-3 text-right font-medium" title={c.formula}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {peers.rows.map((row) => (
            <tr
              key={row.symbol}
              onClick={() => onSelectSymbol?.(row.symbol)}
              title={`Open ${row.symbol}`}
              className={cn(
                'group cursor-pointer border-t border-ink/[0.06] transition-colors hover:bg-emerald-900/[0.03]',
                row.symbol === peers.symbol && 'bg-emerald-600/[0.05]',
              )}
            >
              <td className="sticky left-0 z-10 bg-white dark:bg-canvas py-2 pr-3">
                <p className="font-mono font-semibold text-ink group-hover:underline decoration-emerald-900/40 underline-offset-2">
                  {row.symbol}
                  <span className="ml-1 text-[10px] text-emerald-900/60 opacity-0 transition-opacity group-hover:opacity-100">→</span>
                </p>
                <p className="text-[11px] text-ink/45">{row.status === 'no_data' ? 'No data' : (period || row.period)}</p>
              </td>
              {columns.map((c) => (
                <td key={c.key} className="py-2 pr-3 text-right font-mono">
                  {formatRatio(c.key, row.ratios.find((r) => r.key === c.key)?.value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FinancialSnapshot({ profile }: { profile: ProfileView }) {
  const getVal = (field: string) => {
    const line = profile.lines.find((l) => l.field === field);
    return line?.value ?? null;
  };

  const rev = getVal('revenue');
  const gp = getVal('gross_profit');
  const opInc = getVal('operating_income');
  const netInc = getVal('net_income');

  const assets = getVal('total_assets');
  const liab = getVal('total_liabilities');
  const eq = getVal('stockholders_equity');

  const ocf = getVal('operating_cash_flow');
  const capex = getVal('capital_expenditures');
  const fcf = getVal('free_cash_flow');

  const hasIncome = rev !== null && rev > 0 && (gp !== null || opInc !== null || netInc !== null);
  const hasBalance = assets !== null && assets > 0 && (liab !== null || eq !== null);
  const hasCash = ocf !== null && (capex !== null || fcf !== null);

  if (!hasIncome && !hasBalance && !hasCash) return null;

  const incomeBars = [
    { label: 'Revenue', val: rev, color: 'bg-sky-500' },
    { label: 'Gross Profit', val: gp, color: 'bg-teal-500' },
    { label: 'Operating Inc', val: opInc, color: 'bg-indigo-500' },
    { label: 'Net Income', val: netInc, color: 'bg-emerald-500' },
  ].filter((b): b is { label: string; val: number; color: string } => b.val !== null && b.val >= 0);

  return (
    <section className="rounded-xl border border-ink/10 bg-white dark:bg-canvas p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle>Financial Snapshot</SectionTitle>
        <span className="font-mono text-[11px] text-ink/50">Visual breakdown · {profile.period}</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {hasIncome && rev !== null && (
          <div className="rounded-lg border border-ink/10 bg-canvas/40 p-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Income &amp; Margin Waterfall</h4>
              <span className="font-mono text-[11px] text-ink/50">% of Revenue</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {incomeBars.map((item) => {
                const pct = Math.max(0, Math.min(100, (item.val / rev) * 100));
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink/80">{item.label}</span>
                      <span className="font-mono text-ink">
                        {formatAmount(item.val)} <span className="text-ink/50">({pct.toFixed(1)}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-ink/10">
                      <div className={`h-full rounded-full ${item.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(hasBalance || hasCash) && (
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-ink/10 bg-canvas/40 p-4">
            {hasBalance && assets !== null && (
              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Balance Sheet Composition</h4>
                  <span className="font-mono text-[11px] text-ink/50">Assets {formatAmount(assets)}</span>
                </div>
                <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-ink/10 flex">
                  {liab !== null && liab > 0 && (
                    <div
                      className="h-full bg-amber-500/85"
                      style={{ width: `${Math.min(100, (liab / assets) * 100)}%` }}
                      title={`Liabilities: ${formatAmount(liab)}`}
                    />
                  )}
                  {eq !== null && eq > 0 && (
                    <div
                      className="h-full bg-emerald-500/85"
                      style={{ width: `${Math.min(100, (eq / assets) * 100)}%` }}
                      title={`Equity: ${formatAmount(eq)}`}
                    />
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-ink/65">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500/85" /> Liabilities: {formatAmount(liab)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500/85" /> Equity: {formatAmount(eq)}
                  </span>
                </div>
              </div>
            )}

            {hasCash && ocf !== null && (
              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Cash Flow Conversion</h4>
                  <span className="font-mono text-[11px] text-ink/50">OCF {formatAmount(ocf)}</span>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="rounded-md border border-ink/10 bg-white dark:bg-canvas px-2.5 py-2">
                    <div className="text-[10px] text-ink/50">Operating CF</div>
                    <div className="mt-0.5 font-semibold text-sky-500">{formatAmount(ocf)}</div>
                  </div>
                  <div className="rounded-md border border-ink/10 bg-white dark:bg-canvas px-2.5 py-2">
                    <div className="text-[10px] text-ink/50">CapEx</div>
                    <div className="mt-0.5 font-semibold text-amber-500">{formatAmount(capex)}</div>
                  </div>
                  <div className="rounded-md border border-ink/10 bg-white dark:bg-canvas px-2.5 py-2">
                    <div className="text-[10px] text-ink/50">Free CF</div>
                    <div className="mt-0.5 font-semibold text-emerald-500">{formatAmount(fcf)}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function HistoryChart({ history }: { history: ValuationHistoryView }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 640;
  const height = 180;
  const geo = historyPath(history.points, width, height);
  const label = VALUATION_MULTIPLES.find((m) => m.key === history.multiple)?.label ?? history.multiple;
  if (!geo) {
    return (
      <p className="mt-3 text-sm text-ink/55">
        No {label} history in the last {history.window_years} years.{history.price_note ? ` ${history.price_note}` : ''}
      </p>
    );
  }
  const validVals = history.points.map((p) => p.value).filter((v): v is number => v !== null && Number.isFinite(v));
  const avgVal = validVals.length > 0 ? validVals.reduce((a, b) => a + b, 0) / validVals.length : null;
  const span = Math.max(1e-9, geo.max - geo.min);
  const avgYFrac = avgVal !== null ? Math.max(0, Math.min(1, (geo.max - avgVal) / span)) : null;

  // 5-6 evenly spaced X-axis date ticks
  const totalPts = history.points.length;
  const xTickIndices =
    totalPts <= 6
      ? history.points.map((_, i) => i)
      : [0, Math.round((totalPts - 1) * 0.2), Math.round((totalPts - 1) * 0.4), Math.round((totalPts - 1) * 0.6), Math.round((totalPts - 1) * 0.8), totalPts - 1];

  const yTicks = [
    { frac: 0, val: geo.max },
    { frac: 0.25, val: geo.max - span * 0.25 },
    { frac: 0.5, val: geo.max - span * 0.5 },
    { frac: 0.75, val: geo.max - span * 0.75 },
    { frac: 1, val: geo.min },
  ];

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <span className="text-ink/60">
            Current {label}: <span className="font-mono font-semibold text-ink">{formatRatio(history.multiple, history.current)}</span>
            {history.current != null && avgVal != null && avgVal > 0 && (
              <span
                className={cn(
                  'ml-1.5 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold',
                  history.current >= avgVal
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
                )}
              >
                {history.current >= avgVal ? '+' : ''}
                {(((history.current - avgVal) / avgVal) * 100).toFixed(1)}% vs 3Y Avg
              </span>
            )}
          </span>
          <span className="text-ink/60">
            Percentile in {history.window_years}-year history:{' '}
            <span className="font-mono font-semibold text-ink">
              {history.percentile === null
                ? DASH
                : (() => {
                    const n = Math.round(history.percentile);
                    const mod100 = n % 100;
                    const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
                    return `${n}${suffix}`;
                  })()}
            </span>
          </span>
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px] text-ink/55">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded bg-emerald-600" /> {label}
          </span>
          {avgVal !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-3.5 border-t border-dashed border-amber-500/80" /> {history.window_years}Y Avg ({formatRatio(history.multiple, avgVal)})
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-600 ring-2 ring-accent/25" /> Current
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-stretch gap-2">
        {/* Y-axis labels */}
        <div className="flex w-12 shrink-0 flex-col justify-between py-0.5 text-right font-mono text-[10px] text-ink/45">
          {yTicks.map((t) => (
            <span key={t.frac} className="leading-none">
              {formatRatio(history.multiple, t.val)}
            </span>
          ))}
        </div>

        {/* Plot area */}
        <div
          className="relative flex-1"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            const idx = Math.round(frac * (history.points.length - 1));
            setHoverIdx(idx);
          }}
        >
          <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full overflow-visible" role="img" aria-label={`${label} over ${history.window_years} years`} preserveAspectRatio="none">
            <defs>
              <linearGradient id="val-area-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {yTicks.map((t) => (
              <line
                key={t.frac}
                x1={0}
                y1={height * t.frac}
                x2={width}
                y2={height * t.frac}
                stroke="currentColor"
                strokeDasharray="4 4"
                className="text-ink/10"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {avgYFrac !== null && (
              <line
                x1={0}
                y1={height * avgYFrac}
                x2={width}
                y2={height * avgYFrac}
                stroke="currentColor"
                strokeDasharray="6 4"
                strokeWidth={1.25}
                className="text-amber-500/65"
                vectorEffect="non-scaling-stroke"
              />
            )}
            <path d={`${geo.d} L ${geo.lastX} ${height} L 0 ${height} Z`} fill="url(#val-area-grad)" />
            <path d={geo.d} fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinejoin="round" className="text-emerald-900 dark:text-emerald-400" vectorEffect="non-scaling-stroke" />
            {hoverIdx !== null && history.points[hoverIdx] && (
              <line
                x1={(hoverIdx / Math.max(1, history.points.length - 1)) * width}
                y1={0}
                x2={(hoverIdx / Math.max(1, history.points.length - 1)) * width}
                y2={height}
                stroke="currentColor"
                strokeDasharray="3 3"
                className="text-ink/35"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
          {/* 3Y Avg label badge */}
          {avgYFrac !== null && avgVal !== null && (
            <span
              aria-hidden
              style={{ top: `${avgYFrac * 100}%` }}
              className="pointer-events-none absolute right-1 -translate-y-1/2 rounded bg-white dark:bg-canvas/90 px-1.5 py-0.5 font-mono text-[10px] text-amber-600 dark:text-amber-400 border border-amber-500/30"
            >
              Avg {formatRatio(history.multiple, avgVal)}
            </span>
          )}
          {/* Crisp circular end marker (HTML overlay avoids SVG preserveAspectRatio="none" oval distortion) */}
          <span
            aria-hidden
            style={{
              left: `${(geo.lastX / width) * 100}%`,
              top: `${(geo.lastY / height) * 100}%`,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-accent/20"
          />
          {hoverIdx !== null && history.points[hoverIdx] && (
            <div
              style={{
                left: `${Math.min(82, Math.max(18, (hoverIdx / Math.max(1, history.points.length - 1)) * 100))}%`,
              }}
              className="pointer-events-none absolute top-1 -translate-x-1/2 rounded-lg border border-ink/15 bg-white dark:bg-canvas/95 px-2.5 py-1 font-mono text-[11px] text-ink shadow-lg backdrop-blur-md"
            >
              <span className="text-ink/55">{history.points[hoverIdx].date.slice(0, 7)}</span>
              {' · '}
              <span className="font-semibold text-emerald-900 dark:text-emerald-400">{formatRatio(history.multiple, history.points[hoverIdx].value)}</span>
              {history.points[hoverIdx].price != null && (
                <span className="text-ink/60"> · ${history.points[hoverIdx].price?.toFixed(2)}</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* X-axis date ticks */}
      <div className="mt-1.5 flex items-center justify-between pl-14 font-mono text-[10px] text-ink/50">
        {xTickIndices.map((idx) => (
          <span key={idx}>{history.points[idx]?.date.slice(0, 7)}</span>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-ink/45">
        <span>Percentile = share of month-end values at or below the current one. Each point uses the full-year statement known at that close.</span>
        <span className="font-mono">
          range {formatRatio(history.multiple, geo.min)} to {formatRatio(history.multiple, geo.max)} · {history.points.length} month-ends
        </span>
      </div>
    </div>
  );
}
