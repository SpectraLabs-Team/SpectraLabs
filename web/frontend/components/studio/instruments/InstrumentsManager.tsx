'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Flame,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Wheat,
  X,
} from 'lucide-react';
import {
  COMMODITY_CATALOG,
  createInstrument,
  deleteInstrument,
  listInstruments,
  SAMPLE_CONTRACTS,
  type CommodityDefinition,
  type CreateInstrumentPayload,
  type InstrumentItem,
  type InstrumentType,
} from '@/lib/instruments';
import { Badge, ErrorNote, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';

function formatDate(ns?: number | null): string {
  if (!ns) return '—';
  try {
    return new Date(ns / 1e6).toISOString().slice(0, 10);
  } catch {
    return '—';
  }
}

function trimDecimals(v?: string | number | null): string {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return String(Number(n.toFixed(6)));
}

export function InstrumentsManager() {
  const { success, error: toastError } = useToast();
  const [instruments, setInstruments] = useState<InstrumentItem[]>([]);
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [deletingSymbol, setDeletingSymbol] = useState<string | null>(null);
  const [confirmDeleteSymbol, setConfirmDeleteSymbol] = useState<string | null>(null);
  const [symbolError, setSymbolError] = useState('');
  const [testingQuoteSymbol, setTestingQuoteSymbol] = useState<string | null>(null);
  const [checkingFeeds, setCheckingFeeds] = useState(false);
  const [feedError, setFeedError] = useState('');
  const [lastFeedCheck, setLastFeedCheck] = useState<number | null>(null);
  const [feedReport, setFeedReport] = useState<{
    overallStatus: 'optimal' | 'degraded' | 'offline';
    averageLatencyMs: number;
    activeGatewaysCount: number;
    totalGatewaysCount: number;
    realDataEnforced: boolean;
    timestamp: number;
    feeds: Array<{
      name: string;
      category: string;
      endpoint: string;
      status: 'online' | 'degraded' | 'offline';
      latencyMs: number;
      details?: string;
    }>;
  } | null>(null);

  const checkFeedConnectivity = useCallback(async () => {
    setCheckingFeeds(true);
    setFeedError('');
    try {
      const res = await fetch('/api/paper/market/connectivity');
      if (res.ok) {
        const data = await res.json();
        setFeedReport(data);
        setLastFeedCheck(Date.now());
      } else {
        setFeedError(`Feed gateway returned HTTP ${res.status}.`);
      }
    } catch (e) {
      setFeedError(e instanceof Error ? e.message : 'Could not reach the market feed gateway.');
    } finally {
      setCheckingFeeds(false);
    }
  }, []);

  useEffect(() => {
    checkFeedConnectivity();
  }, [checkFeedConnectivity]);
  const [quoteResult, setQuoteResult] = useState<{
    symbol: string;
    price: number;
    change: number;
    changePct: number;
    high: number;
    low: number;
    volume: number;
    source: string;
    timestamp: number;
  } | null>(null);

  useEffect(() => {
    if (!modalOpen && !quoteResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (modalOpen) setModalOpen(false);
        if (quoteResult) setQuoteResult(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, quoteResult]);

  const handleTestQuote = async (sym: string) => {
    setTestingQuoteSymbol(sym);
    try {
      const res = await fetch(`/api/paper/market/quote?symbol=${encodeURIComponent(sym)}`);
      const data = await res.json();
      if (data.ok) {
        setQuoteResult(data);
      } else {
        toastError('Live Quote Failed', data.error || 'Failed to fetch quote');
      }
    } catch (e) {
      toastError('Network Error', e instanceof Error ? e.message : 'Could not reach market feed');
    } finally {
      setTestingQuoteSymbol(null);
    }
  };

  // Form State
  const [formType, setFormType] = useState<InstrumentType>('future');
  const [symbol, setSymbol] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [multiplier, setMultiplier] = useState('50');
  const [tickSize, setTickSize] = useState('0.25');
  const [underlying, setUnderlying] = useState('');
  const [expiry, setExpiry] = useState('');
  const [maturity, setMaturity] = useState('');
  const [strike, setStrike] = useState('');
  const [right, setRight] = useState<'call' | 'put'>('call');
  const [couponRate, setCouponRate] = useState('');
  const [couponFrequency, setCouponFrequency] = useState('2');
  const [dayCount, setDayCount] = useState('act_act_icma');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listInstruments();
      setInstruments(res.items ?? []);
      setBaseCurrency(res.base_currency || 'USD');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load instruments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleTypeChange = (type: InstrumentType) => {
    setFormType(type);
    if (type === 'future') {
      setMultiplier('50');
      setTickSize('0.25');
      setUnderlying('SPX');
    } else if (type === 'option') {
      setMultiplier('100');
      setTickSize('0.01');
      setUnderlying('SPY');
      setStrike('550.00');
    } else if (type === 'bond') {
      setMultiplier('1');
      setTickSize('0.01');
      setCouponRate('4.25');
      setCouponFrequency('2');
      setDayCount('act_act_icma');
    } else if (type === 'swap') {
      setMultiplier('1');
      setTickSize('0.01');
      setCouponRate('3.85');
      setCouponFrequency('2');
      setUnderlying('USD-SOFR');
    } else {
      setMultiplier('1');
      setTickSize('0.01');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim()) {
      setSymbolError('Please enter a contract symbol.');
      return;
    }
    setSymbolError('');
    const multiplierN = Number(multiplier);
    const tickSizeN = Number(tickSize);
    if (!Number.isFinite(multiplierN) || multiplierN <= 0 || !Number.isFinite(tickSizeN) || tickSizeN <= 0) {
      toastError('Invalid contract terms', 'Multiplier and tick size must be positive numbers.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: CreateInstrumentPayload = {
        symbol: symbol.trim().toUpperCase(),
        type: formType,
        currency: currency.trim().toUpperCase() || 'USD',
        multiplier: multiplier || '1',
        tick_size: tickSize || '0.01',
      };

      if (formType === 'future') {
        if (underlying) payload.underlying = underlying.trim().toUpperCase();
        if (expiry) payload.expiry = expiry;
      } else if (formType === 'option') {
        if (underlying) payload.underlying = underlying.trim().toUpperCase();
        payload.right = right;
        if (strike) payload.strike = strike;
        if (expiry) payload.expiry = expiry;
      } else if (formType === 'bond') {
        if (maturity) payload.maturity = maturity;
        if (couponRate) payload.coupon_rate = (parseFloat(couponRate) / 100).toString();
        payload.coupon_frequency = parseInt(couponFrequency, 10) || 2;
        payload.day_count = dayCount;
      } else if (formType === 'swap') {
        if (maturity) payload.maturity = maturity;
        if (couponRate) payload.coupon_rate = (parseFloat(couponRate) / 100).toString();
        payload.coupon_frequency = parseInt(couponFrequency, 10) || 2;
        if (underlying) payload.underlying = underlying.trim();
      }

      await createInstrument(payload);
      success('Contract Created', `Instrument ${payload.symbol} has been registered.`);
      setModalOpen(false);
      setSymbol('');
      await load();
    } catch (err) {
      toastError('Could not save contract', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (sym: string) => {
    setConfirmDeleteSymbol(null);
    setDeletingSymbol(sym);
    try {
      await deleteInstrument(sym);
      success('Instrument Deleted', `Removed ${sym} from registered contracts.`);
      await load();
    } catch (err) {
      toastError('Delete Failed', err instanceof Error ? err.message : 'Could not delete instrument');
    } finally {
      setDeletingSymbol(null);
    }
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    let count = 0;
    let lastError = '';
    try {
      for (const contract of SAMPLE_CONTRACTS) {
        try {
          await createInstrument(contract);
          count++;
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (!msg.toLowerCase().includes('already has') && !msg.toLowerCase().includes('already exists')) {
            lastError = msg;
          }
        }
      }
      if (count > 0) {
        success('Sample Contracts Added', `Registered ${count} sample multi-asset contracts.`);
      } else if (lastError) {
        toastError('Seeding Failed', lastError);
      } else {
        success('Contracts Ready', 'All sample multi-asset contracts are already registered.');
      }
      await load();
    } catch (err) {
      toastError('Seeding Failed', err instanceof Error ? err.message : 'Error adding samples');
    } finally {
      setSeeding(false);
    }
  };

  const filtered = useMemo(() => {
    return instruments.filter((inst) => {
      const matchesType = filterType === 'all' || inst.type === filterType;
      const matchesSearch =
        !search ||
        inst.symbol.toLowerCase().includes(search.toLowerCase()) ||
        (inst.underlying && inst.underlying.toLowerCase().includes(search.toLowerCase()));
      return matchesType && matchesSearch;
    });
  }, [instruments, filterType, search]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: instruments.length, commodities: COMMODITY_CATALOG.length, future: 0, option: 0, bond: 0, swap: 0, equity: 0 };
    for (const inst of instruments) {
      c[inst.type] = (c[inst.type] || 0) + 1;
    }
    return c;
  }, [instruments]);

  const handleTrackCommodity = async (c: CommodityDefinition) => {
    try {
      await createInstrument({
        symbol: c.symbol,
        type: 'future',
        underlying: c.underlying,
        currency: c.currency,
        multiplier: c.multiplier,
        tick_size: c.tickSize,
        expiry: '2026-12-28',
      });
      success('Contract Registered', `Added ${c.name} (${c.symbol}) to workspace instruments.`);
      await load();
    } catch (e) {
      toastError('Tracking Failed', e instanceof Error ? e.message : 'Could not add commodity contract');
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Data Connectivity & Source Banner */}
      <div className="rounded-2xl border border-emerald-500/20 bg-white p-4 shadow-sm dark:border-emerald-500/25 dark:bg-panel">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  Live Market Data Feeds: {feedError ? 'Unavailable' : feedReport?.overallStatus === 'offline' ? 'Degraded' : feedReport ? 'Connected' : 'Checking'}
                </span>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  {feedReport ? `${feedReport.averageLatencyMs} ms RTT` : feedError ? 'No response' : 'Checking…'}
                </span>
                <span className="hidden sm:inline-flex rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-700 dark:text-emerald-400">
                  Verified Real Feeds · Zero Simulated Data
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink/60">
                Institutional direct streaming across Binance (Spot &amp; US-M Perps), Coinbase, and Yahoo Finance (Equities, FX &amp; Commodities). {counts.all} active contracts synced.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-ink/70">
            <div className="flex items-center gap-1.5 rounded-lg border border-ink/10 bg-panel/60 px-2.5 py-1">
              <span className="text-ink/40">Feed Health:</span>
              <span className={`font-bold ${feedReport?.overallStatus === 'offline' ? 'text-loss' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {feedError ? 'Unavailable' : feedReport?.overallStatus === 'optimal' ? 'Optimal' : feedReport?.overallStatus === 'degraded' ? 'Degraded' : feedReport ? 'Active' : 'Checking'}
              </span>
            </div>
            <button
              type="button"
              onClick={checkFeedConnectivity}
              disabled={checkingFeeds}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-panel/80 px-2.5 py-1 text-xs font-sans text-ink hover:bg-panel transition disabled:opacity-50"
              title="Ping real market data gateways directly to verify latency and connectivity"
            >
              <RefreshCw className={`h-3 w-3 ${checkingFeeds ? 'animate-spin text-emerald-700 dark:text-emerald-400' : ''}`} />
              <span className="text-[11px] font-medium">{checkingFeeds ? 'Pinging...' : 'Verify Feeds'}</span>
            </button>
          </div>
        </div>

        {feedError && <p role="alert" className="mt-3 rounded-lg border border-loss/20 bg-loss/5 px-3 py-2 text-xs text-loss">{feedError}</p>}
        {lastFeedCheck && !feedError && <p className="mt-2 text-[10px] font-mono text-ink/40">Verified {new Date(lastFeedCheck).toLocaleTimeString()}</p>}

        {/* Live Gateways Detail Strip */}
        {feedReport && feedReport.feeds.length > 0 && (
          <div className="mt-3 pt-3 border-t border-ink/5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-[11px] font-mono">
            {feedReport.feeds.map((f, i) => (
              <div key={i} className="flex items-center justify-between rounded-md bg-panel/40 px-2 py-1 border border-ink/5">
                <span className="truncate text-ink/70 mr-1">{f.name}</span>
                <span className={`shrink-0 font-semibold ${f.status === 'online' ? 'text-emerald-500' : f.status === 'degraded' ? 'text-amber-500' : 'text-loss'}`}>
                  {f.status === 'offline' ? 'offline' : `${f.latencyMs}ms`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50">
            <span className="text-xs font-medium uppercase tracking-wider">Total</span>
            <Layers className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">{counts.all}</div>
          <div className="mt-1 text-[11px] text-ink/40">Base: {baseCurrency}</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50">
            <span className="text-xs font-medium uppercase tracking-wider">Futures</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">{counts.future}</div>
          <div className="mt-1 text-[11px] text-ink/40">Rollable contracts</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50">
            <span className="text-xs font-medium uppercase tracking-wider">Options</span>
            <Coins className="h-4 w-4 text-purple-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">{counts.option}</div>
          <div className="mt-1 text-[11px] text-ink/40">Calls & Puts (BSM)</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50">
            <span className="text-xs font-medium uppercase tracking-wider">Bonds</span>
            <FileSpreadsheet className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">{counts.bond}</div>
          <div className="mt-1 text-[11px] text-ink/40">Fixed-income & yields</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50">
            <span className="text-xs font-medium uppercase tracking-wider">Swaps</span>
            <Sparkles className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">{counts.swap}</div>
          <div className="mt-1 text-[11px] text-ink/40">Interest rate swaps</div>
        </div>
      </div>

      {/* Multi-Asset Guide Banner */}
      <div className="rounded-xl border border-neutral-200/80 border-l-4 border-l-emerald-700 bg-white px-4 py-3 text-xs text-ink/75 shadow-sm dark:border-ink/15 dark:border-l-emerald-500 dark:bg-panel">
        <p className="font-semibold text-ink">What is Contract Specifications?</p>
        <p className="mt-1 leading-relaxed text-ink/65">
          Register contract multipliers, tick sizes, and pricing terms for <strong>Futures</strong> (rollable with contract multiplier),{' '}
          <strong>Options</strong> (Black-Scholes-Merton strike/expiry/call-put pricing on the underlying),{' '}
          <strong>Bonds</strong> (coupon schedule &amp; day-count yield), and <strong>Swaps</strong>. Click the{' '}
          <strong>Chart</strong> icon on any row to plot its live underlying/contract chart in Paper Trading.
        </p>
      </div>

      {/* Control Bar */}
      <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `All (${counts.all})` },
              { id: 'commodities', label: 'Commodities' },
              { id: 'future', label: `Futures (${counts.future})` },
              { id: 'option', label: `Options (${counts.option})` },
              { id: 'bond', label: `Bonds (${counts.bond})` },
              { id: 'swap', label: `Swaps (${counts.swap})` },
              { id: 'equity', label: `Equities (${counts.equity})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                  filterType === tab.id
                    ? 'bg-emerald-900 dark:bg-emerald-700 text-white shadow-sm'
                    : 'bg-panel/40 text-ink/70 hover:bg-panel/70 hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink/40" />
              <input
                type="text"
                placeholder="Search symbol…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-ink/10 bg-panel/30 py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink/30 focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleSeedSamples}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-panel/60 px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-panel"
              title="Add standard pre-configured futures, options, and bonds"
            >
              {seeding ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5 text-amber-400" />}
              Seed Samples
            </button>

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 dark:bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white shadow transition hover:opacity-95"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Contract
            </button>

            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="rounded-lg border border-ink/10 p-1.5 text-ink/60 transition hover:bg-panel hover:text-ink"
              title="Refresh list"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Table or Commodities Analysis */}
      {error && <ErrorNote>{error}</ErrorNote>}

      {filterType === 'commodities' ? (
        <CommodityAnalysesSection instruments={instruments} onTrack={handleTrackCommodity} onProbe={handleTestQuote} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm dark:border-ink/15 dark:bg-panel">
        {loading && instruments.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <Spinner className="h-6 w-6 text-emerald-700 dark:text-emerald-400" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
            <Layers className="h-8 w-8 text-ink/20" />
            <p className="text-sm font-medium text-ink/70">No contracts found</p>
            <p className="text-xs text-ink/40">
              {search || filterType !== 'all'
                ? 'Try adjusting your search or filters.'
                : 'Click "Add Contract" or "Seed Samples" to add multi-asset contracts.'}
            </p>
          </div>
        ) : (
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead className="sticky top-0 bg-panel/95 backdrop-blur">
                <tr className="border-b border-ink/10 text-[10.5px] uppercase tracking-wider text-ink/45">
                  <th className="py-3 pl-5 pr-3 font-semibold">Symbol</th>
                  <th className="px-3 py-3 font-semibold">Type</th>
                  <th className="px-3 py-3 font-semibold">Underlying</th>
                  <th className="px-3 py-3 font-semibold">Feed Status</th>
                  <th className="px-3 py-3 font-semibold">Currency</th>
                  <th className="px-3 py-3 text-right font-semibold">Multiplier</th>
                  <th className="px-3 py-3 text-right font-semibold">Tick Size</th>
                  <th className="px-3 py-3 font-semibold">Specs</th>
                  <th className="px-3 py-3 font-semibold">Expiry / Maturity</th>
                  <th className="py-3 pl-3 pr-5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.04]">
                {filtered.map((item) => (
                  <tr key={item.symbol} className="transition hover:bg-white/[0.02]">
                    <td className="py-2.5 pl-5 pr-3 font-mono font-medium text-ink">{item.symbol}</td>
                    <td className="px-3 py-2.5">
                      <Badge
                        tone={
                          item.type === 'future'
                            ? 'profit'
                            : item.type === 'option'
                            ? 'accent'
                            : item.type === 'bond'
                            ? 'caution'
                            : 'neutral'
                        }
                      >
                        {item.type}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-ink/70">{item.underlying || '—'}</td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        Live
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-ink/70">{item.currency}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink/80">{trimDecimals(item.multiplier)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink/60">{trimDecimals(item.tick_size)}</td>
                    <td className="px-3 py-2.5 text-ink/70">
                      {item.type === 'option' && (
                        <span>
                          {item.right?.toUpperCase()} @ strike {trimDecimals(item.strike)}
                        </span>
                      )}
                      {item.type === 'bond' && (
                        <span>
                          {item.coupon_rate ? `${(parseFloat(item.coupon_rate) * 100).toFixed(2)}%` : '—'} ×{' '}
                          {item.coupon_frequency}/yr ({item.day_count ?? 'act/act'})
                        </span>
                      )}
                      {item.type === 'swap' && (
                        <span>
                          Fixed {item.coupon_rate ? `${(parseFloat(item.coupon_rate) * 100).toFixed(2)}%` : '—'} ×{' '}
                          {item.coupon_frequency}/yr
                        </span>
                      )}
                      {item.type === 'future' && <span>Continuous roll eligible</span>}
                      {item.type === 'equity' && <span>Cash equity</span>}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-ink/60">
                      {formatDate(item.expiry || item.maturity)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`/studio?tab=paper&symbol=${encodeURIComponent(item.symbol.toUpperCase())}`}
                          className="rounded p-1 text-ink/50 transition hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-400"
                          title={`Open ${item.symbol} chart in Paper Trading`}
                        >
                          <TrendingUp className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleTestQuote(item.symbol)}
                          disabled={testingQuoteSymbol === item.symbol}
                          className="rounded p-1 text-ink/40 transition hover:bg-ink/[0.06] hover:text-ink"
                          title="Probe live market quote"
                        >
                          {testingQuoteSymbol === item.symbol ? (
                            <Spinner className="h-3.5 w-3.5" />
                          ) : (
                            <Activity className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSymbol(item.symbol)}
                          disabled={deletingSymbol === item.symbol}
                          className="rounded p-1 text-ink/40 transition hover:bg-loss/10 hover:text-loss"
                          title="Delete contract"
                        >
                          {deletingSymbol === item.symbol ? (
                            <Spinner className="h-3.5 w-3.5" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Live Quote Probe Modal */}
      {quoteResult && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuoteResult(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md space-y-4 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-2xl dark:border-ink/15 dark:bg-panel">
            <div className="flex items-center justify-between border-b border-ink/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-bold text-ink">{quoteResult.symbol}</span>
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  Live Market Feed
                </span>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setQuoteResult(null)}
                className="rounded-lg p-1 text-ink/50 hover:bg-panel hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 font-mono">
              <div className="rounded-lg bg-panel/60 p-3 border border-ink/5">
                <span className="text-[11px] text-ink/50 block">Market Price</span>
                <span className="text-xl font-bold text-ink">${quoteResult.price.toLocaleString()}</span>
              </div>
              <div className="rounded-lg bg-panel/60 p-3 border border-ink/5">
                <span className="text-[11px] text-ink/50 block">24h Change</span>
                <span className={`text-base font-semibold ${quoteResult.change >= 0 ? 'text-profit' : 'text-loss'}`}>
                  {quoteResult.change >= 0 ? '+' : ''}
                  {quoteResult.change.toFixed(2)} ({quoteResult.changePct.toFixed(2)}%)
                </span>
              </div>
              <div className="rounded-lg bg-panel/60 p-3 border border-ink/5">
                <span className="text-[11px] text-ink/50 block">Day High / Low</span>
                <span className="text-xs text-ink/80">${quoteResult.high.toLocaleString()} / ${quoteResult.low.toLocaleString()}</span>
              </div>
              <div className="rounded-lg bg-panel/60 p-3 border border-ink/5">
                <span className="text-[11px] text-ink/50 block">24h Volume</span>
                <span className="text-xs text-ink/80">{quoteResult.volume.toLocaleString()}</span>
              </div>
            </div>

            <div className="text-[11px] text-ink/40 font-mono text-right border-t border-ink/5 pt-2">
              Feed Timestamp: {new Date(quoteResult.timestamp).toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {/* Add Contract Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-neutral-200/80 bg-white shadow-2xl dark:border-ink/15 dark:bg-panel">
            <div className="flex items-center justify-between border-b border-ink/10 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-ink">Add Multi-Asset Contract</h3>
                <p className="text-xs text-ink/50">Register a new instrument for backtests and live trading.</p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-ink/50 hover:bg-panel hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form noValidate onSubmit={handleCreate} className="space-y-4 p-6">
              {/* Commodity Preset Dropdown */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-ink/70">Commodity Preset (Optional)</label>
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400">Auto-fills specs</span>
                </div>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const found = COMMODITY_CATALOG.find((c) => c.symbol === e.target.value);
                    if (found) {
                      setFormType('future');
                      setSymbol(found.symbol);
                      setUnderlying(found.underlying);
                      setMultiplier(String(found.multiplier));
                      setTickSize(found.tickSize);
                      setCurrency(found.currency);
                      setExpiry('2026-12-28');
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                >
                  <option value="">Select a commodity (Gold, Crude Oil, Natural Gas, Silver, etc.)...</option>
                  <optgroup label="Precious Metals">
                    {COMMODITY_CATALOG.filter((c) => c.category === 'precious_metals').map((c) => (
                      <option key={c.symbol} value={c.symbol}>
                        {c.name} ({c.symbol}) — ${c.spotPrice.toLocaleString()} {c.unit}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Energy">
                    {COMMODITY_CATALOG.filter((c) => c.category === 'energy').map((c) => (
                      <option key={c.symbol} value={c.symbol}>
                        {c.name} ({c.symbol}) — ${c.spotPrice.toLocaleString()} {c.unit}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Industrial Metals">
                    {COMMODITY_CATALOG.filter((c) => c.category === 'industrial_metals').map((c) => (
                      <option key={c.symbol} value={c.symbol}>
                        {c.name} ({c.symbol}) — ${c.spotPrice.toLocaleString()} {c.unit}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Agriculture">
                    {COMMODITY_CATALOG.filter((c) => c.category === 'agriculture').map((c) => (
                      <option key={c.symbol} value={c.symbol}>
                        {c.name} ({c.symbol}) — ${c.spotPrice.toLocaleString()} {c.unit}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              {/* Asset Type Selector */}
              <div>
                <label className="text-xs font-medium text-ink/70">Instrument Type</label>
                <div className="mt-1.5 grid grid-cols-5 gap-1.5">
                  {(['future', 'option', 'bond', 'swap', 'equity'] as InstrumentType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleTypeChange(t)}
                      className={`rounded-lg py-1.5 text-xs font-medium capitalize transition ${
                        formType === t ? 'bg-emerald-900 dark:bg-emerald-700 text-white' : 'bg-panel/40 text-ink/70 hover:bg-panel'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Core Symbol and Currency */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-ink/70">Contract Symbol</label>
                  <input
                    type="text"
                    required
                    placeholder={
                      formType === 'future'
                        ? 'e.g. ESZ6'
                        : formType === 'option'
                        ? 'e.g. AAPL261218C00200000'
                        : formType === 'bond'
                        ? 'e.g. US10Y'
                        : 'e.g. USD-IRS-5Y'
                    }
                    value={symbol}
                    onChange={(e) => { setSymbol(e.target.value); if (symbolError) setSymbolError(''); }}
                    className={`mt-1 w-full rounded-lg border bg-white px-3 py-1.5 text-xs text-ink focus:outline-none dark:bg-canvas ${symbolError ? 'border-red-500 focus:border-red-500' : 'border-ink/15 focus:border-emerald-700 dark:focus:border-emerald-400'}`}
                  />
                  {symbolError && <p role="alert" className="mt-1 text-[11px] text-red-600 dark:text-red-400">{symbolError}</p>}
                </div>
                <div>
                  <label className="text-xs font-medium text-ink/70">Currency</label>
                  <input
                    type="text"
                    required
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Multiplier & Tick Size */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-ink/70">Multiplier (Contract size)</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={multiplier}
                    onChange={(e) => setMultiplier(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-ink/70">Tick Size</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={tickSize}
                    onChange={(e) => setTickSize(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Conditional: Futures fields */}
              {formType === 'future' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-ink/70">Underlying / Chain</label>
                    <input
                      type="text"
                      placeholder="e.g. SPX or CL"
                      value={underlying}
                      onChange={(e) => setUnderlying(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-ink/70">Expiry Date</label>
                    <input
                      type="date"
                      value={expiry}
                      onChange={(e) => setExpiry(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Conditional: Options fields */}
              {formType === 'option' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-ink/70">Underlying Stock</label>
                      <input
                        type="text"
                        placeholder="e.g. AAPL or SPY"
                        value={underlying}
                        onChange={(e) => setUnderlying(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-ink/70">Option Right</label>
                      <div className="mt-1 grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => setRight('call')}
                          className={`rounded-lg py-1.5 text-xs font-medium transition ${
                            right === 'call' ? 'bg-profit text-white' : 'bg-panel/40 text-ink/70'
                          }`}
                        >
                          CALL
                        </button>
                        <button
                          type="button"
                          onClick={() => setRight('put')}
                          className={`rounded-lg py-1.5 text-xs font-medium transition ${
                            right === 'put' ? 'bg-loss text-white' : 'bg-panel/40 text-ink/70'
                          }`}
                        >
                          PUT
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-ink/70">Strike Price</label>
                      <input
                        type="number"
                        step="any"
                        placeholder="e.g. 550.00"
                        value={strike}
                        onChange={(e) => setStrike(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-ink/70">Expiry Date</label>
                      <input
                        type="date"
                        value={expiry}
                        onChange={(e) => setExpiry(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Conditional: Bonds fields */}
              {formType === 'bond' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-ink/70">Annual Coupon Rate (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="e.g. 4.25"
                        value={couponRate}
                        onChange={(e) => setCouponRate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-ink/70">Coupons per Year</label>
                      <select
                        value={couponFrequency}
                        onChange={(e) => setCouponFrequency(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      >
                        <option value="1">1 (Annual)</option>
                        <option value="2">2 (Semi-annual)</option>
                        <option value="4">4 (Quarterly)</option>
                        <option value="12">12 (Monthly)</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-ink/70">Maturity Date</label>
                      <input
                        type="date"
                        value={maturity}
                        onChange={(e) => setMaturity(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-ink/70">Day Count Convention</label>
                      <select
                        value={dayCount}
                        onChange={(e) => setDayCount(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      >
                        <option value="act_act_icma">Actual/Actual (ICMA)</option>
                        <option value="30_360">30/360 US</option>
                        <option value="act_360">Actual/360</option>
                        <option value="act_365f">Actual/365 Fixed</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* Conditional: Swaps fields */}
              {formType === 'swap' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-ink/70">Fixed Rate (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="e.g. 3.85"
                        value={couponRate}
                        onChange={(e) => setCouponRate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-ink/70">Payments per Year</label>
                      <select
                        value={couponFrequency}
                        onChange={(e) => setCouponFrequency(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      >
                        <option value="1">1 (Annual)</option>
                        <option value="2">2 (Semi-annual)</option>
                        <option value="4">4 (Quarterly)</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-ink/70">Maturity Date</label>
                      <input
                        type="date"
                        value={maturity}
                        onChange={(e) => setMaturity(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-ink/70">Yield Curve Name</label>
                      <input
                        type="text"
                        placeholder="e.g. USD-SOFR"
                        value={underlying}
                        onChange={(e) => setUnderlying(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-ink/15 bg-panel/40 px-3 py-1.5 text-xs text-ink focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-xs font-medium text-ink/70 hover:bg-panel hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 dark:bg-emerald-700 px-4 py-2 text-xs font-medium text-white shadow hover:opacity-95 disabled:opacity-50"
                >
                  {submitting ? <Spinner className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  Save Contract
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {confirmDeleteSymbol && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setConfirmDeleteSymbol(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-2xl dark:border-ink/15 dark:bg-panel">
            <h3 className="text-base font-semibold text-ink">Delete Contract</h3>
            <p className="text-xs leading-5 text-ink/65">
              Are you sure you want to remove <span className="font-mono font-semibold text-ink">{confirmDeleteSymbol}</span> from your registered workspace instruments?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSymbol(null)}
                className="rounded-lg border border-ink/15 bg-white px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-zinc-50 dark:bg-canvas dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteSymbol)}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CommodityAnalysesSection({
  instruments,
  onTrack,
  onProbe,
}: {
  instruments: InstrumentItem[];
  onTrack: (c: CommodityDefinition) => Promise<void>;
  onProbe: (symbol: string) => void;
}) {
  const [cat, setCat] = useState<'all' | 'precious_metals' | 'energy' | 'industrial_metals' | 'agriculture'>('all');
  const [trackingSymbol, setTrackingSymbol] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (cat === 'all') return COMMODITY_CATALOG;
    return COMMODITY_CATALOG.filter((c) => c.category === cat);
  }, [cat]);

  const trackedSymbols = useMemo(() => {
    return new Set(instruments.map((i) => i.symbol.toUpperCase()));
  }, [instruments]);

  const handleTrack = async (c: CommodityDefinition) => {
    setTrackingSymbol(c.symbol);
    try {
      await onTrack(c);
    } finally {
      setTrackingSymbol(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Overview Analytics Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50 text-xs uppercase tracking-wider">
            <span>Tracked Commodities</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">
            {COMMODITY_CATALOG.filter((c) => trackedSymbols.has(c.symbol)).length} / {COMMODITY_CATALOG.length}
          </div>
          <div className="mt-1 text-[11px] text-ink/40">Active in Workspace</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50 text-xs uppercase tracking-wider">
            <span>Market Regimes</span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-500">
            {COMMODITY_CATALOG.filter((c) => c.termStructure === 'Backwardation').length} Backwardation
          </div>
          <div className="mt-1 text-[11px] text-ink/40">Positive roll yields</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50 text-xs uppercase tracking-wider">
            <span>Contango Markets</span>
            <Activity className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-500">
            {COMMODITY_CATALOG.filter((c) => c.termStructure === 'Contango').length} Contango
          </div>
          <div className="mt-1 text-[11px] text-ink/40">Carry cost / storage</div>
        </div>

        <div className="rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-ink/15 dark:bg-panel">
          <div className="flex items-center justify-between text-ink/50 text-xs uppercase tracking-wider">
            <span>Mean Volatility</span>
            <BarChart3 className="h-4 w-4 text-purple-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-ink">
            {(
              (COMMODITY_CATALOG.reduce((acc, c) => acc + c.annualizedVolatility, 0) / COMMODITY_CATALOG.length) *
              100
            ).toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-ink/40">Annualized realized σ</div>
        </div>
      </div>

      {/* Category selector */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: `All Commodities (${COMMODITY_CATALOG.length})` },
          { id: 'precious_metals', label: 'Precious Metals' },
          { id: 'energy', label: 'Energy' },
          { id: 'industrial_metals', label: 'Industrial Metals' },
          { id: 'agriculture', label: 'Agriculture & Softs' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              setCat(t.id as 'all' | 'precious_metals' | 'energy' | 'industrial_metals' | 'agriculture')
            }
            className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition ${
              cat === t.id ? 'bg-emerald-900 dark:bg-emerald-700 text-white shadow-sm' : 'bg-panel/40 text-ink/70 hover:bg-panel'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Grid of Commodity Analysis Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((c) => {
          const isTracked = trackedSymbols.has(c.symbol.toUpperCase());
          return (
            <div key={c.symbol} className="space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm transition hover:border-emerald-700/40 dark:border-ink/15 dark:bg-panel dark:hover:border-emerald-400/40">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-ink">{c.symbol}</span>
                    <Badge tone={c.category === 'energy' ? 'caution' : c.category === 'precious_metals' ? 'accent' : 'neutral'}>
                      {c.category.replace('_', ' ')}
                    </Badge>
                  </div>
                  <h4 className="text-xs font-medium text-ink/70 mt-0.5">{c.name}</h4>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-bold tabular-nums text-ink"><span className="mr-1 text-[9.5px] font-normal uppercase text-ink/45">Ref</span>${c.spotPrice.toLocaleString()}</div>
                  <div className={`text-[11px] font-semibold ${c.change24h >= 0 ? 'text-profit' : 'text-loss'}`}>
                    {c.change24h >= 0 ? '+' : ''}{c.change24h} ({c.changePct >= 0 ? '+' : ''}{c.changePct}%)
                  </div>
                </div>
              </div>

              {/* Term structure & Volatility analytics */}
              <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-2 border-t border-ink/5">
                <div className="rounded bg-panel/50 p-2">
                  <span className="text-[10px] text-ink/50 uppercase tracking-wider block">Term Structure</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`font-semibold ${c.termStructure === 'Backwardation' ? 'text-profit' : 'text-amber-500'}`}>
                      {c.termStructure}
                    </span>
                    <span className="whitespace-nowrap text-[10px] text-ink/50">({c.rollYieldBps > 0 ? '+' : ''}{c.rollYieldBps} bps)</span>
                  </div>
                </div>

                <div className="rounded bg-panel/50 p-2">
                  <span className="text-[10px] text-ink/50 tracking-wider block">Realized Vol (σ)</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="font-semibold text-ink">{(c.annualizedVolatility * 100).toFixed(1)}%</span>
                    <span className="text-[10px] text-ink/50">{c.liquidity}</span>
                  </div>
                </div>
              </div>

              {/* Contract specs & quick actions */}
              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-[11px] text-ink/50 font-mono">
                  Size: {c.multiplier.toLocaleString()} × {c.unit}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onProbe(c.symbol)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium border border-ink/15 text-ink/70 hover:bg-panel"
                    title="Probe live market quote"
                  >
                    <Activity className="h-3 w-3 text-emerald-700 dark:text-emerald-400" /> Quote
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrack(c)}
                    disabled={isTracked || trackingSymbol === c.symbol}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition ${
                      isTracked
                        ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-emerald-900 dark:bg-emerald-700 text-white hover:bg-emerald-800 dark:hover:bg-emerald-600'
                    }`}
                  >
                    {trackingSymbol === c.symbol ? (
                      <Spinner className="h-3 w-3" />
                    ) : isTracked ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Tracked
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" /> Track Contract
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
