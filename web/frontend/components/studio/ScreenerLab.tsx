'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  Filter,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { cn, formatCompact, formatCurrency } from '@/lib/utils';
import { useToast } from '@/components/ui/StudioToast';
import { GlassCard, Segmented } from '@/components/ui/primitives';
import type { StudioTab } from './StudioShell';
import {
  buildScreenerCsv,
  createScreen,
  evaluateMockScreen,
  fetchScreens,
  formatMetric,
  isFundamentalsStale,
  runScreen,
  saveScreenVersion,
  type FundamentalFilter,
  type RankingWeight,
  type ScreenDefinition,
  type ScreenMatch,
  type ScreenResult,
  type ScreenView,
  type TechnicalFilter,
} from '@/lib/screener';
import {
  CURATED_WATCHLIST_ITEMS,
  WATCHLIST_CATEGORY_LABELS,
  getBaselineTickerPrice,
  type CuratedAsset,
} from '@/lib/marketStatus';
import {
  getUserState,
  readCache,
  StateSaver,
  writeCache,
  type StateEntry,
} from '@/lib/userState';

const DEFAULT_DEFINITION: ScreenDefinition = {
  name: 'Default Momentum & Quality Screen',
  technical_filters: [
    { type: 'MinPrice', value: 10.0 },
    { type: 'MinAvgVolume', min_vol: 500_000, period: 20 },
    { type: 'RsiRange', min: 30, max: 70, period: 14 },
  ],
  fundamental_filters: [
    { type: 'MinMarketCap', value: 1_000_000_000 },
    { type: 'MaxPe', value: 35.0 },
    { type: 'MinNetMargin', value: 0.1 },
  ],
  rankings: [
    { name: 'pe_ratio', weight: 0.4, ascending: true },
    { name: 'net_margin', weight: 0.4, ascending: false },
    { name: 'rsi_14', weight: 0.2, ascending: false },
  ],
};

const INITIAL_WATCHLIST = ['SOL/USD', 'AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY', 'AMZN', 'GOOGL', 'META'];

interface ScreenerLabProps {
  onNavigateTab?: (tab: StudioTab) => void;
}

export function ScreenerLab({ onNavigateTab }: ScreenerLabProps) {
  const { user } = useAuth();
  const { success, error: toastError, info } = useToast();
  const who = user?.email || 'guest';

  // Active view: 'screener' or 'watchlist'
  const [activeTab, setActiveTab] = useState<'screener' | 'watchlist'>('screener');

  // Watchlist state (Task 8: fully synced with userState['watchlist'] and PaperLab)
  const [watchlist, setWatchlist] = useState<string[]>(INITIAL_WATCHLIST);
  const [watchlistCategory, setWatchlistCategory] = useState<'my' | 'all' | 'stocks' | 'india' | 'crypto' | 'etfs' | 'commodities'>('my');
  const [watchlistSearch, setWatchlistSearch] = useState('');
  const [debouncedWatchlistSearch, setDebouncedWatchlistSearch] = useState('');
  const [liveWatchlistResults, setLiveWatchlistResults] = useState<CuratedAsset[]>([]);
  const [watchlistSort, setWatchlistSort] = useState<'default' | 'change' | 'price' | 'name'>('default');
  const [draggedSymbol, setDraggedSymbol] = useState<string | null>(null);
  const watchlistSaver = useRef<StateSaver<string[]> | null>(null);
  const syncedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedWatchlistSearch(watchlistSearch), 250);
    return () => window.clearTimeout(timer);
  }, [watchlistSearch]);

  // Screens and versions (Task 1 & 2)
  const [savedScreens, setSavedScreens] = useState<ScreenView[]>([]);
  const [selectedScreenId, setSelectedScreenId] = useState<string>('custom');
  const [definition, setDefinition] = useState<ScreenDefinition>(DEFAULT_DEFINITION);
  const [universeScope, setUniverseScope] = useState<'all' | 'watchlist' | 'stocks' | 'india' | 'crypto' | 'etfs'>('all');

  // Filter editing state (Task 5)
  const [minPrice, setMinPrice] = useState<string>('10');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minAvgVol, setMinAvgVol] = useState<string>('500000');
  const [excludePennyStocks, setExcludePennyStocks] = useState<boolean>(true);
  const [rsiMin, setRsiMin] = useState<string>('30');
  const [rsiMax, setRsiMax] = useState<string>('70');
  const [smaFilter, setSmaFilter] = useState<'none' | 'above20' | 'below20' | 'above50' | 'below50' | 'above200' | 'below200'>('none');
  const [highLowFilter, setHighLowFilter] = useState<'none' | 'newHigh' | 'newLow'>('none');

  const [minMarketCapM, setMinMarketCapM] = useState<string>('1000');
  const [minPe, setMinPe] = useState<string>('');
  const [maxPe, setMaxPe] = useState<string>('35');
  const [liveQuotes, setLiveQuotes] = useState<Record<string, { price: number; changePct?: number }>>({});
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [activeListName, setActiveListName] = useState<string>('My Watchlist');
  const [customLists, setCustomLists] = useState<Record<string, string[]>>(() => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('spectra_custom_watchlists') : null;
      return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    } catch {
      return {};
    }
  });
  const saveCustomLists = (next: Record<string, string[]>) => {
    setCustomLists(next);
    try { localStorage.setItem('spectra_custom_watchlists', JSON.stringify(next)); } catch {}
  };
  const createCustomList = () => {
    const name = typeof window !== 'undefined' ? window.prompt('New watchlist name:')?.trim() : '';
    if (!name || name === 'My Watchlist' || customLists[name]) return;
    saveCustomLists({ ...customLists, [name]: [] });
    setActiveListName(name);
    setWatchlistCategory('my');
  };

  useEffect(() => {
    if (activeTab !== 'watchlist' || watchlist.length === 0) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.allSettled(
        watchlist.slice(0, 24).map(async (sym) => {
          const res = await fetch(`/api/paper/market/quote?symbol=${encodeURIComponent(sym)}`);
          if (!res.ok) return null;
          const q = await res.json();
          const price = Number(q?.price ?? q?.last ?? q?.regularMarketPrice);
          const changePct = q?.changePct != null ? Number(q.changePct) : q?.regularMarketChangePercent != null ? Number(q.regularMarketChangePercent) : undefined;
          return Number.isFinite(price) && price > 0 ? { sym, price, changePct } : null;
        })
      );
      if (cancelled) return;
      const next: Record<string, { price: number; changePct?: number }> = {};
      for (const r of entries) {
        if (r.status === 'fulfilled' && r.value) {
          next[r.value.sym] = { price: r.value.price, changePct: r.value.changePct };
        }
      }
      if (Object.keys(next).length > 0) setLiveQuotes((prev) => ({ ...prev, ...next }));
    })();
    return () => { cancelled = true; };
  }, [activeTab, watchlist]);
  const [minMarginPct, setMinMarginPct] = useState<string>('10');

  // Ranking weights (Task 5)
  const [peWeight, setPeWeight] = useState<number>(0.4);
  const [marginWeight, setMarginWeight] = useState<number>(0.4);
  const [rsiWeight, setRsiWeight] = useState<number>(0.2);

  // Execution state (Task 3, 4, 6)
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [screenResult, setScreenResult] = useState<ScreenResult | null>(null);
  const filteredMatches = useMemo(() => {
    if (!screenResult) return [];
    const maxPeNum = parseFloat(maxPe);
    const rsiMinNum = parseFloat(rsiMin);
    const rsiMaxNum = parseFloat(rsiMax);
    return screenResult.matches.filter((m) => {
      if (!Number.isNaN(maxPeNum) && m.pe_ratio != null && m.pe_ratio > maxPeNum) return false;
      if (!Number.isNaN(rsiMinNum) && m.rsi_14 != null && m.rsi_14 < rsiMinNum) return false;
      if (!Number.isNaN(rsiMaxNum) && m.rsi_14 != null && m.rsi_14 > rsiMaxNum) return false;
      return true;
    });
  }, [screenResult, maxPe, rsiMin, rsiMax]);
  const [matchPage, setMatchPage] = useState(1);
  const MATCHES_PER_PAGE = 20;
  const [filterDrawerOpen, setFilterDrawerOpen] = useState<boolean>(true);
  const [screenNameInput, setScreenNameInput] = useState<string>('');
  const [isSavingModalOpen, setIsSavingModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isSavingModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSavingModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSavingModalOpen]);

  // 1. Load userState['watchlist'] (Task 8 backwards compatibility)
  useEffect(() => {
    let alive = true;
    const cachedWatch = readCache<string[]>(who, 'watchlist');
    if (cachedWatch && cachedWatch.length > 0) {
      setWatchlist(cachedWatch);
    }

    const watch = new StateSaver<string[]>('watchlist', (cur) => {
      setWatchlist(cur.value);
      writeCache(who, 'watchlist', cur.value);
    });
    watchlistSaver.current = watch;
    syncedRef.current = false;

    getUserState()
      .then((st) => {
        if (!alive) return;
        syncedRef.current = true;
        const wl = st.state.watchlist as StateEntry<unknown>;
        if (wl && wl.version === 0) {
          const list = cachedWatch && cachedWatch.length > 0 ? cachedWatch : INITIAL_WATCHLIST;
          setWatchlist(list);
          watch.baseline(0, null);
          watch.schedule(list, 0);
        } else if (wl && Array.isArray(wl.value)) {
          setWatchlist(wl.value as string[]);
          writeCache(who, 'watchlist', wl.value as string[]);
          watch.baseline(wl.version, wl.value as string[]);
        }
      })
      .catch(() => {
        // Fall back to local cache if network/API is offline
      });

    return () => {
      alive = false;
      syncedRef.current = false;
      watch.dispose();
    };
  }, [who]);

  const updateWatchlist = (newList: string[]) => {
    setWatchlist(newList);
    writeCache(who, 'watchlist', newList);
    if (syncedRef.current && watchlistSaver.current) {
      watchlistSaver.current.schedule(newList, 400);
    }
  };

  const toggleWatchlistSymbol = (symbol: string) => {
    const s = symbol.toUpperCase().trim();
    if (watchlist.includes(s)) {
      updateWatchlist(watchlist.filter((x) => x !== s));
      info('Removed from Watchlist', `${s} removed`);
    } else {
      updateWatchlist([...watchlist, s]);
      success('Added to Watchlist', `${s} added to your watchlist`);
    }
  };

  // 2. Load saved screens from API (Task 1 & 2)
  const refreshScreens = useCallback(async () => {
    try {
      const screens = await fetchScreens();
      setSavedScreens(screens);
    } catch {
      // Offline fallback
    }
  }, []);

  useEffect(() => {
    refreshScreens();
  }, [refreshScreens]);

  // Sync inputs to active definition
  const compileCurrentDefinition = (): ScreenDefinition => {
    const technical_filters: TechnicalFilter[] = [];
    const pennyFloor = universeScope === 'india' ? 50 : 5;
    const parsedMin = minPrice && !Number.isNaN(parseFloat(minPrice)) ? parseFloat(minPrice) : null;
    const effectiveMinPrice = excludePennyStocks ? Math.max(parsedMin ?? 0, pennyFloor) : parsedMin;
    if (effectiveMinPrice !== null) {
      technical_filters.push({ type: 'MinPrice', value: effectiveMinPrice });
    }
    if (maxPrice && !Number.isNaN(parseFloat(maxPrice))) {
      technical_filters.push({ type: 'MaxPrice', value: parseFloat(maxPrice) });
    }
    if (minAvgVol && !Number.isNaN(parseFloat(minAvgVol))) {
      technical_filters.push({
        type: 'MinAvgVolume',
        value: { min_vol: parseFloat(minAvgVol), period: 20 },
      });
    }
    if (rsiMin && rsiMax) {
      technical_filters.push({
        type: 'RsiRange',
        value: {
          min: parseFloat(rsiMin) || 0,
          max: parseFloat(rsiMax) || 100,
          period: 14,
        },
      });
    }
    if (smaFilter === 'above20') {
      technical_filters.push({ type: 'PriceAboveSma', value: { period: 20 } });
    } else if (smaFilter === 'below20') {
      technical_filters.push({ type: 'PriceBelowSma', value: { period: 20 } });
    } else if (smaFilter === 'above50') {
      technical_filters.push({ type: 'PriceAboveSma', value: { period: 50 } });
    } else if (smaFilter === 'below50') {
      technical_filters.push({ type: 'PriceBelowSma', value: { period: 50 } });
    } else if (smaFilter === 'above200') {
      technical_filters.push({ type: 'PriceAboveSma', value: { period: 200 } });
    } else if (smaFilter === 'below200') {
      technical_filters.push({ type: 'PriceBelowSma', value: { period: 200 } });
    }
    if (highLowFilter === 'newHigh') {
      technical_filters.push({ type: 'NewHigh', value: { period: 20 } });
    } else if (highLowFilter === 'newLow') {
      technical_filters.push({ type: 'NewLow', value: { period: 20 } });
    }

    const fundamental_filters: FundamentalFilter[] = [];
    if (minMarketCapM && !Number.isNaN(parseFloat(minMarketCapM))) {
      fundamental_filters.push({
        type: 'MinMarketCap',
        value: parseFloat(minMarketCapM) * 1_000_000,
      });
    }
    if (minPe && !Number.isNaN(parseFloat(minPe))) {
      fundamental_filters.push({ type: 'MinPe', value: parseFloat(minPe) });
    }
    if (maxPe && !Number.isNaN(parseFloat(maxPe))) {
      fundamental_filters.push({ type: 'MaxPe', value: parseFloat(maxPe) });
    }
    if (minMarginPct && !Number.isNaN(parseFloat(minMarginPct))) {
      fundamental_filters.push({
        type: 'MinNetMargin',
        value: parseFloat(minMarginPct) / 100,
      });
    }

    const rankings: RankingWeight[] = [
      { name: 'pe_ratio', weight: peWeight, ascending: true },
      { name: 'net_margin', weight: marginWeight, ascending: false },
      { name: 'rsi_14', weight: rsiWeight, ascending: false },
    ];

    return {
      name: definition.name || 'Custom Screen',
      technical_filters,
      fundamental_filters,
      rankings,
    };
  };

  // 3. Execute Screen Run (Task 3 & 4)
  const handleExecuteRun = async () => {
    const numericChecks: Array<[string, string, number]> = [
      ['Minimum price', minPrice, 0],
      ['Maximum price', maxPrice, 0],
      ['Minimum average volume', minAvgVol, 0],
      ['RSI minimum', rsiMin, 0],
      ['RSI maximum', rsiMax, 0],
    ];
    for (const [label, value, min] of numericChecks) {
      if (value && (!Number.isFinite(Number(value)) || Number(value) < min)) {
        toastError('Invalid filter', `${label} must be a valid non-negative number.`);
        return;
      }
    }
    if (rsiMin && rsiMax && Number(rsiMin) > Number(rsiMax)) {
      toastError('Invalid filter', 'RSI minimum cannot be greater than RSI maximum.');
      return;
    }
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
      toastError('Invalid filter', 'Minimum price cannot be greater than maximum price.');
      return;
    }
    setIsRunning(true);
    const def = compileCurrentDefinition();

    // Determine target universe symbols
    let targetSymbols: string[] | undefined = undefined;
    if (universeScope === 'watchlist') {
      targetSymbols = watchlist;
    } else if (universeScope !== 'all') {
      targetSymbols = CURATED_WATCHLIST_ITEMS.filter((i) => i.category === universeScope).map(
        (i) => i.symbol
      );
    }

    try {
      const isPresetOrCustom =
        !selectedScreenId ||
        selectedScreenId === 'custom' ||
        selectedScreenId.startsWith('preset:');
      if (!isPresetOrCustom) {
        const result = await runScreen(selectedScreenId, { universe: targetSymbols });
        setScreenResult(result);
        success('Screen Completed', `Found ${result.matches.length} matching candidates`);
      } else {
        // Fast client-side / mock run fallback
        const candidateUniverse =
          universeScope === 'watchlist'
            ? CURATED_WATCHLIST_ITEMS.filter((i) => watchlist.includes(i.symbol))
            : universeScope === 'all'
            ? CURATED_WATCHLIST_ITEMS
            : CURATED_WATCHLIST_ITEMS.filter((i) => i.category === universeScope);

        const result = evaluateMockScreen(def, candidateUniverse);
        setScreenResult(result);
        success(
          'Synthetic Preview Completed',
          `Simulated ${result.matches.length} sample matches (save screen to run against live backend)`,
        );
      }
    } catch (e: any) {
      toastError('Screen Execution Failed', e?.message || 'Failed to run screen');
    } finally {
      setIsRunning(false);
    }
  };

  // 4. Save Screen Definition (Task 1 & 2)
  const isSavedUserScreen =
    Boolean(selectedScreenId) &&
    selectedScreenId !== 'custom' &&
    !selectedScreenId.startsWith('preset:');

  const handleSaveScreen = async () => {
    const def = compileCurrentDefinition();
    try {
      if (isSavedUserScreen) {
        const updated = await saveScreenVersion(selectedScreenId, def);
        success(
          'New Version Saved',
          `Screen updated to immutable version ${updated.version || updated.latest_version}`
        );
        refreshScreens();
      } else {
        const name = screenNameInput.trim() || 'My Growth & Value Screen';
        def.name = name;
        const created = await createScreen(name, undefined, def);
        setSelectedScreenId(created.id);
        success('Screen Created', `Saved "${name}" as Version 1`);
        refreshScreens();
      }
      setIsSavingModalOpen(false);
    } catch (e: any) {
      toastError('Save Failed', e?.message || 'Could not save screen');
    }
  };

  // 5. CSV Export (Task 7)
  const handleExportCsv = () => {
    if (!screenResult || screenResult.matches.length === 0) {
      toastError('No Data', 'Run a screen first to export candidate matches');
      return;
    }

    const csvContent = buildScreenerCsv(screenResult.matches, {
      screenName: definition.name,
      screenVersion: screenResult.screen_version ?? 1,
      datasetVersion: screenResult.dataset_version_id,
      fundamentalsVersion: screenResult.fundamentals_version_id,
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `screener_results_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    success('CSV Exported', 'Downloaded formula-sanitized CSV export');
  };

  // Curated items filtered by active category and search
  const filteredCurated = useMemo((): CuratedAsset[] => {
    let baseList: CuratedAsset[] = CURATED_WATCHLIST_ITEMS;
    if (watchlistCategory === 'my') {
      const curatedMap = new Map(CURATED_WATCHLIST_ITEMS.map((c) => [c.symbol.toUpperCase(), c]));
      baseList = watchlist.map((sym) => {
        const found = curatedMap.get(sym.toUpperCase());
        if (found) return found;
        return {
          symbol: sym.toUpperCase(),
          name: `${sym.toUpperCase()} Stock`,
          category: 'stocks' as const,
          defaultPrice: getBaselineTickerPrice(sym),
          changePct: 0.0,
        };
      });
    } else if (watchlistCategory === 'all') {
      baseList = CURATED_WATCHLIST_ITEMS;
    } else {
      baseList = CURATED_WATCHLIST_ITEMS.filter((item) => item.category === watchlistCategory);
    }

    const q = debouncedWatchlistSearch.trim().toLowerCase();
    const filtered = !q ? baseList : baseList.filter(
      (item) => item.symbol.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
    );
    if (q.length >= 2) {
      for (const r of liveWatchlistResults) {
        if (!filtered.some((item) => item.symbol === r.symbol)) {
          filtered.push(r);
        }
      }
    }
    if (watchlistSort === 'change') return [...filtered].sort((a, b) => b.changePct - a.changePct);
    if (watchlistSort === 'price') {
      const toUsd = (a: CuratedAsset) => {
        const p = liveQuotes[a.symbol]?.price ?? a.defaultPrice;
        return a.symbol.endsWith('.NS') || a.symbol.endsWith('.BO') || a.symbol === '^NSEI' ? p / 85 : p;
      };
      return [...filtered].sort((a, b) => toUsd(b) - toUsd(a));
    }
    if (watchlistSort === 'name') return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    return filtered;
  }, [watchlistCategory, watchlist, debouncedWatchlistSearch, watchlistSort]);

  useEffect(() => {
    const q = debouncedWatchlistSearch.trim();
    if (q.length < 2) {
      setLiveWatchlistResults([]);
      setIsSearchingRemote(false);
      return;
    }
    const controller = new AbortController();
    setIsSearchingRemote(true);
    (async () => {
      try {
        const res = await fetch(`/api/paper/market/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok || controller.signal.aborted) return;
        const data = await res.json();
        if (controller.signal.aborted) return;
        setLiveWatchlistResults(
          (data?.results || []).map((r: { symbol: string; name: string; type?: string }) => ({
            symbol: r.symbol,
            name: r.name,
            category: r.type === 'CRYPTOCURRENCY' ? 'crypto' : r.symbol.endsWith('.NS') || r.symbol.endsWith('.BO') || r.symbol === '^NSEI' ? 'india' : 'stocks',
            defaultPrice: 0,
            changePct: 0,
          }))
        );
      } catch {
        // ignore search/abort errors
      } finally {
        if (!controller.signal.aborted) setIsSearchingRemote(false);
      }
    })();
    return () => { controller.abort(); };
  }, [debouncedWatchlistSearch]);

  const reorderWatchlist = (target: string) => {
    if (!draggedSymbol || draggedSymbol === target || watchlistCategory !== 'my') return;
    const next = [...watchlist];
    const from = next.indexOf(draggedSymbol);
    const to = next.indexOf(target);
    if (from < 0 || to < 0) return;
    next.splice(from, 1);
    next.splice(to, 0, draggedSymbol);
    updateWatchlist(next);
    setDraggedSymbol(null);
  };

  return (
    <div className="flex flex-col gap-5 p-3 md:p-6 text-ink max-w-[1600px] mx-auto min-h-screen">
      {/* Top Header & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <Compass className="h-6 w-6 text-emerald-900 dark:text-emerald-400" />
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Watchlists & Stock Screener</h1>
            <span className="rounded-full bg-emerald-900 border border-emerald-900 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-white">
              {activeTab === 'watchlist' ? 'Watchlist' : 'Screener'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-ink/60 mt-1">
            {activeTab === 'watchlist'
              ? 'Track, sort, and organize your saved symbols across global equities, crypto, ETFs, and commodities.'
              : 'Filter, rank, and export candidate symbols across multi-factor technicals and point-in-time fundamentals.'}
          </p>
        </div>

        {/* View Switcher Tabs */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-xl border border-[#DDE5DF] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab('screener')}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition',
                activeTab === 'screener' ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink'
              )}
            >
              <Sliders className="h-3.5 w-3.5" /> Screener
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('watchlist')}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition',
                activeTab === 'watchlist' ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink'
              )}
            >
              <Star className="h-3.5 w-3.5" /> Watchlist ({watchlist.length})
            </button>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('paper')}
              title="Open Paper Trading"
              className="hidden sm:flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 hover:text-ink hover:border-emerald-900/30 transition"
            >
              Paper Lab →
            </button>
          )}
        </div>
      </div>

      {/* Staleness Warning Banner (Task 6) */}
      {screenResult && isFundamentalsStale(screenResult.as_of_ts_ns, screenResult.stale_warning) && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
          <div className="flex-1">
            <span className="font-semibold text-amber-300">Data Staleness Warning: </span>
            {screenResult.stale_warning ||
              'Market fundamentals data is older than 24 hours. Screen results may not reflect recent financial filings.'}
            <div className="font-mono text-[11px] text-amber-300/70 mt-0.5">
              Dataset: {screenResult.dataset_version_id} | Fundamentals: {screenResult.fundamentals_version_id}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: STOCK SCREENER */}
      {activeTab === 'screener' && (
        <div className="flex flex-col lg:grid lg:grid-cols-[340px_1fr] gap-5 items-start">
          {/* LEFT COLUMN: FILTERS & RANKING SIDEBAR (Responsive drawer for mobile) */}
          <div className="w-full space-y-4">
            <GlassCard data-tour="screener-filters" className="p-4 rounded-2xl !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                  <span className="text-sm font-semibold">Screen Configuration</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFilterDrawerOpen(!filterDrawerOpen)}
                  className="lg:hidden p-1 text-ink/60 hover:text-ink"
                >
                  {filterDrawerOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
              </div>

              {/* Saved Screen & Preset Selector */}
              <div className="mb-4 space-y-1.5">
                <label className="text-[11px] font-mono uppercase tracking-wider text-ink/55">
                  Screen Template &amp; Saved Screens
                </label>
                <div className="flex items-center gap-2 min-w-0">
                  <select
                    value={selectedScreenId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedScreenId(val);
                      if (val === 'preset:momentum') {
                        setMinPrice('20');
                        setMaxPrice('');
                        setMinAvgVol('1000000');
                        setRsiMin('55');
                        setRsiMax('75');
                        setSmaFilter('above50');
                        setHighLowFilter('newHigh');
                        setMinMarketCapM('10000');
                        setMinPe('');
                        setMaxPe('');
                        setMinMarginPct('10');
                      } else if (val === 'preset:oversold') {
                        setMinPrice('10');
                        setMaxPrice('');
                        setMinAvgVol('500000');
                        setRsiMin('15');
                        setRsiMax('35');
                        setSmaFilter('below200');
                        setHighLowFilter('none');
                        setMinMarketCapM('2000');
                        setMinPe('');
                        setMaxPe('22');
                        setMinMarginPct('8');
                      } else if (val === 'preset:quality') {
                        setMinPrice('25');
                        setMaxPrice('');
                        setMinAvgVol('500000');
                        setRsiMin('35');
                        setRsiMax('68');
                        setSmaFilter('above200');
                        setHighLowFilter('none');
                        setMinMarketCapM('50000');
                        setMinPe('10');
                        setMaxPe('35');
                        setMinMarginPct('18');
                      } else {
                        const s = savedScreens.find((sc) => sc.id === val);
                        if (s) {
                          setDefinition(s.definition);
                        }
                      }
                    }}
                    className="min-w-0 flex-1 truncate rounded-xl border border-ink/10 bg-canvas/70 px-3 py-1.5 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  >
                    <option value="custom">Custom Filter Definition</option>
                    <optgroup label="Built-in Presets">
                      <option value="preset:momentum">Preset: Momentum Breakout (Above 50 SMA)</option>
                      <option value="preset:oversold">Preset: Oversold Value (RSI &lt; 35, P/E &lt; 22)</option>
                      <option value="preset:quality">Preset: Quality Compounders (Margin ≥ 18%)</option>
                    </optgroup>
                    {savedScreens.length > 0 && (
                      <optgroup label="Your Saved Screens">
                        {savedScreens.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} (v{s.latest_version})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setScreenNameInput(
                        isSavedUserScreen
                          ? savedScreens.find((s) => s.id === selectedScreenId)?.name || 'My Screen'
                          : 'My Custom Screen'
                      );
                      setIsSavingModalOpen(true);
                    }}
                    title={
                      isSavedUserScreen
                        ? 'Save updated filters as a new version of this screen'
                        : 'Save current filters as a new reusable screen in the dropdown'
                    }
                    className="shrink-0 whitespace-nowrap flex items-center gap-1 rounded-xl bg-emerald-900 border border-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{isSavedUserScreen ? 'Save Version' : 'Save as New'}</span>
                  </button>
                </div>
                <p className="text-[10.5px] text-ink/45">
                  Pick a preset or saved screen, or customize filters below and click <strong>Save as New</strong> to add it to this list.
                </p>
              </div>

              {/* Target Universe Scope */}
              <div className="mb-4 space-y-1.5">
                <label className="text-[11px] font-mono uppercase tracking-wider text-ink/55">Target Universe</label>
                <select
                  value={universeScope}
                  onChange={(e) =>
                    setUniverseScope(
                      e.target.value as 'all' | 'watchlist' | 'stocks' | 'india' | 'crypto' | 'etfs',
                    )
                  }
                  className="w-full rounded-xl border border-ink/10 bg-canvas/70 px-3 py-1.5 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-cyan-500"
                >
                  <option value="all">All Market Symbols</option>
                  <option value="watchlist">My Watchlist ({watchlist.length})</option>
                  <option value="stocks">US Stocks</option>
                  <option value="india">Indian Stocks</option>
                  <option value="crypto">Crypto 24/7</option>
                  <option value="etfs">Indices &amp; ETFs</option>
                </select>
              </div>

              {/* Collapsible Filters Container */}
              <div className={cn('space-y-4', !filterDrawerOpen && 'hidden lg:block')}>
                {/* 1. Technical Criteria */}
                <div className="space-y-2.5 border-t border-ink/10 pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ink/80 uppercase tracking-wider">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-900" /> Technical Criteria
                  </div>

                  {/* Price Min / Max */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-ink/60">Min Price</label>
                      <input
                        type="number"
                        placeholder="10"
                        value={minPrice}
                        onChange={(e) => setMinPrice(e.target.value)}
                        className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-ink/60">Max Price</label>
                      <input
                        type="number"
                        placeholder="Any"
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                      />
                    </div>
                  </div>

                  {/* Min Average Volume */}
                  <div>
                    <label className="text-[10px] text-ink/60">Min 20d Avg Volume</label>
                    <input
                      type="number"
                      placeholder="500000"
                      value={minAvgVol}
                      onChange={(e) => setMinAvgVol(e.target.value)}
                      className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                    />
                  </div>

                  {/* Penny Stock Guardrail */}
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#DDE5DF] bg-stone-50 px-2.5 py-1.5 text-[11px] text-ink/75">
                    <input
                      type="checkbox"
                      checked={excludePennyStocks}
                      onChange={(e) => setExcludePennyStocks(e.target.checked)}
                      className="rounded border-ink/20 accent-emerald-900 focus:ring-0"
                    />
                    <span>Exclude penny stocks (&lt; $5 / ₹50)</span>
                  </label>

                  {/* RSI Range */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-ink/60">RSI Min</label>
                      <input
                        type="number"
                        placeholder="30"
                        value={rsiMin}
                        onChange={(e) => setRsiMin(e.target.value)}
                        className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-ink/60">RSI Max</label>
                      <input
                        type="number"
                        placeholder="70"
                        value={rsiMax}
                        onChange={(e) => setRsiMax(e.target.value)}
                        className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                      />
                    </div>
                  </div>

                  {/* Moving Average */}
                  <div>
                    <label className="text-[10px] text-ink/60">Moving Average Condition</label>
                    <select
                      value={smaFilter}
                      onChange={(e) =>
                        setSmaFilter(
                          e.target.value as
                            | 'none'
                            | 'above20'
                            | 'below20'
                            | 'above50'
                            | 'below50'
                            | 'above200'
                            | 'below200',
                        )
                      }
                      className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                    >
                      <option value="none">No SMA Filter</option>
                      <option value="above20">Price Above SMA(20)</option>
                      <option value="below20">Price Below SMA(20)</option>
                      <option value="above50">Price Above SMA(50)</option>
                      <option value="below50">Price Below SMA(50)</option>
                      <option value="above200">Price Above SMA(200)</option>
                      <option value="below200">Price Below SMA(200)</option>
                    </select>
                  </div>

                  {/* New Highs / Lows */}
                  <div>
                    <label className="text-[10px] text-ink/60">Breakout & Range</label>
                    <select
                      value={highLowFilter}
                      onChange={(e) =>
                        setHighLowFilter(e.target.value as 'none' | 'newHigh' | 'newLow')
                      }
                      className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                    >
                      <option value="none">Standard Range</option>
                      <option value="newHigh">New 20-Day High (Breakout)</option>
                      <option value="newLow">New 20-Day Low</option>
                    </select>
                  </div>
                </div>

                {/* 2. Fundamental Criteria */}
                <div className="space-y-2.5 border-t border-ink/10 pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ink/80 uppercase tracking-wider">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Fundamental Criteria
                  </div>

                  {/* Market Cap */}
                  <div>
                    <label className="text-[10px] text-ink/60">Min Market Cap (M)</label>
                    <input
                      type="number"
                      placeholder="1000"
                      value={minMarketCapM}
                      onChange={(e) => setMinMarketCapM(e.target.value)}
                      className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                    />
                  </div>

                  {/* P/E Range */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-ink/60">Min P/E</label>
                      <input
                        type="number"
                        placeholder="Any"
                        value={minPe}
                        onChange={(e) => setMinPe(e.target.value)}
                        className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-ink/60">Max P/E</label>
                      <input
                        type="number"
                        placeholder="35"
                        value={maxPe}
                        onChange={(e) => setMaxPe(e.target.value)}
                        className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                      />
                    </div>
                  </div>

                  {/* Net Margin */}
                  <div>
                    <label className="text-[10px] text-ink/60">Min Net Profit Margin (%)</label>
                    <input
                      type="number"
                      placeholder="10"
                      value={minMarginPct}
                      onChange={(e) => setMinMarginPct(e.target.value)}
                      className="w-full rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-xs"
                    />
                  </div>
                </div>

                {/* 3. Ranking Weights */}
                <div className="space-y-2 border-t border-ink/10 pt-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ink/80 uppercase tracking-wider">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" /> Ranking Weights
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-[11px]">
                      <span>P/E Value (Low P/E preferred)</span>
                      <span className="font-mono text-emerald-900 dark:text-emerald-400">{(peWeight * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={peWeight}
                      onChange={(e) => setPeWeight(parseFloat(e.target.value))}
                      className="w-full accent-emerald-900"
                    />

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <span>Net Profit Margin</span>
                      <span className="font-mono text-emerald-900 dark:text-emerald-400">{(marginWeight * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={marginWeight}
                      onChange={(e) => setMarginWeight(parseFloat(e.target.value))}
                      className="w-full accent-emerald-900"
                    />

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <span>RSI Momentum</span>
                      <span className="font-mono text-emerald-900 dark:text-emerald-400">{(rsiWeight * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={rsiWeight}
                      onChange={(e) => setRsiWeight(parseFloat(e.target.value))}
                      className="w-full accent-emerald-900"
                    />
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="sticky bottom-2 mt-4 pt-3 border-t border-ink/10 bg-white flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMinPrice('10');
                    setMaxPrice('');
                    setMinAvgVol('500000');
                    setRsiMin('30');
                    setRsiMax('70');
                    setMinMarketCapM('1000');
                    setMinPe('');
                    setMaxPe('35');
                    setMinMarginPct('10');
                  }}
                  className="shrink-0 rounded-xl border border-[#DDE5DF] bg-white px-3 py-2 text-xs font-semibold text-ink/70 hover:text-ink hover:border-emerald-900/30 transition"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleExecuteRun}
                  disabled={isRunning}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-canvas hover:opacity-90 transition shadow-sm disabled:opacity-50"
                >
                  {isRunning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                  <span>{isRunning ? 'Running Screener Job...' : 'Run Screener'}</span>
                </button>
              </div>
            </GlassCard>
          </div>

          {/* RIGHT COLUMN: CANDIDATE RESULTS TABLE & ACTIONS (Task 5, 6, 7) */}
          <div className="w-full space-y-4">
            <GlassCard data-tour="screener-filters" className="p-4 rounded-2xl !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    Screen Matches
                    {screenResult && (
                      <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-xs font-mono text-emerald-900 dark:text-emerald-400">
                        {filteredMatches.length} matches
                      </span>
                    )}
                  </h2>
                  {screenResult && (
                    <div className="text-[11px] font-mono text-ink/50 mt-0.5">
                      As of: {new Date(screenResult.as_of_ts_ns / 1_000_000).toLocaleString()} | Citations: [
                      {screenResult.dataset_version_id}, {screenResult.fundamentals_version_id}]
                    </div>
                  )}
                </div>

                {/* CSV Export Button (Task 7) */}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={handleExecuteRun} disabled={isRunning || !screenResult} className="flex items-center gap-1.5 rounded-xl border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-emerald-900/30 transition disabled:opacity-40">
                    <RefreshCw className={cn('h-3.5 w-3.5', isRunning && 'animate-spin')} /> Rerun
                  </button>
                  <button type="button" onClick={handleExportCsv} disabled={!screenResult || screenResult.matches.length === 0} className="flex items-center gap-1.5 rounded-xl border border-ink/10 bg-canvas/70 px-3 py-1.5 text-xs font-semibold text-ink/80 hover:text-ink hover:bg-ink/[0.05] transition disabled:opacity-40">
                    <Download className="h-3.5 w-3.5" /> Export CSV
                  </button>
                </div>
              </div>

              {/* Candidates Table (Task 5, 6: missing values render '-') */}
              {!screenResult ? (
                <div className="p-8 text-center text-xs text-ink/40">
                  <Compass className="mx-auto h-8 w-8 text-ink/20 mb-2" />
                  No screen run executed yet. Configure your filters on the left and click &quot;Run Screener&quot;.
                </div>
              ) : filteredMatches.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink/40">
                  <Filter className="mx-auto h-8 w-8 text-ink/20 mb-2" />
                  No candidates passed the screen criteria. Try loosening technical or fundamental thresholds.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-ink/10 text-[11px] font-mono text-ink/50 uppercase">
                        <th className="py-2.5 px-3">Symbol</th>
                        <th className="py-2.5 px-3">Price</th>
                        <th className="py-2.5 px-3">Volume</th>
                        <th className="py-2.5 px-3">RSI</th>
                        <th className="py-2.5 px-3">P/E Ratio</th>
                        <th className="py-2.5 px-3">Net Margin</th>
                        <th className="py-2.5 px-3">Rank Score</th>
                        <th className="py-2.5 px-3 text-right">Watchlist</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink/[0.06]">
                      {filteredMatches
                        .slice((matchPage - 1) * MATCHES_PER_PAGE, matchPage * MATCHES_PER_PAGE)
                        .map((m) => {
                        const isStarred = watchlist.includes(m.symbol);
                        return (
                          <tr key={m.symbol} className="hover:bg-ink/[0.02] transition">
                            <td className="py-2.5 px-3 font-semibold font-mono text-emerald-900 dark:text-emerald-400">
                              {m.symbol}
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              {m.symbol.endsWith('.NS') || m.symbol.endsWith('.BO') || m.symbol === '^NSEI' ? '₹' : '$'}
                              {formatMetric(m.last_price, (v) => v.toFixed(2))}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-ink/70">
                              {formatMetric(m.last_volume, (v) => formatCompact(v))}
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              {formatMetric(m.rsi_14, (v) => v.toFixed(1))}
                            </td>
                            {/* Missing fundamental data renders '-' (Task 6) */}
                            <td className="py-2.5 px-3 font-mono">
                              {formatMetric(m.pe_ratio, (v) => v.toFixed(2))}
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              {formatMetric(m.net_margin, (v) => (v * 100).toFixed(1) + '%')}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-emerald-900 dark:text-emerald-400">
                              {m.composite_rank_score.toFixed(3)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => toggleWatchlistSymbol(m.symbol)}
                                className={cn(
                                  'p-1.5 rounded-lg transition',
                                  isStarred ? 'text-amber-400 hover:text-amber-300' : 'text-ink/30 hover:text-ink'
                                )}
                                title={isStarred ? 'Remove from Watchlist' : 'Add to Watchlist'}
                              >
                                <Star className={cn('h-4 w-4', isStarred && 'fill-current')} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {filteredMatches.length > MATCHES_PER_PAGE && (() => {
                    const total = filteredMatches.length;
                    const totalPages = Math.ceil(total / MATCHES_PER_PAGE);
                    const start = (matchPage - 1) * MATCHES_PER_PAGE + 1;
                    const end = Math.min(matchPage * MATCHES_PER_PAGE, total);
                    return (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3 text-xs text-ink/60">
                        <span>
                          Showing <span className="font-mono font-semibold text-ink">{start}–{end}</span> of{' '}
                          <span className="font-mono font-semibold text-ink">{total}</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={matchPage <= 1}
                            onClick={() => setMatchPage((p) => Math.max(1, p - 1))}
                            className="rounded-lg border border-ink/10 px-2.5 py-1 text-[11px] font-medium hover:bg-ink/[0.05] disabled:opacity-40"
                          >
                            Prev
                          </button>
                          {(() => {
                            const pages: (number | 'ellipsis')[] = [];
                            for (let p = 1; p <= totalPages; p++) {
                              if (p === 1 || p === totalPages || Math.abs(p - matchPage) <= 1) {
                                pages.push(p);
                              } else if (pages[pages.length - 1] !== 'ellipsis') {
                                pages.push('ellipsis');
                              }
                            }
                            return pages.map((item, idx) =>
                              item === 'ellipsis' ? (
                                <span key={`e-${idx}`} className="px-1.5 text-[11px] text-ink/40">
                                  …
                                </span>
                              ) : (
                                <button
                                  key={item}
                                  type="button"
                                  onClick={() => setMatchPage(item)}
                                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                                    item === matchPage
                                      ? 'bg-emerald-900 text-white border border-emerald-900'
                                      : 'border border-ink/10 hover:bg-ink/[0.05]'
                                  }`}
                                >
                                  {item}
                                </button>
                              )
                            );
                          })()}
                          <button
                            type="button"
                            disabled={matchPage >= totalPages}
                            onClick={() => setMatchPage((p) => Math.min(totalPages, p + 1))}
                            className="rounded-lg border border-ink/10 px-2.5 py-1 text-[11px] font-medium hover:bg-ink/[0.05] disabled:opacity-40"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}

      {/* TAB 2: WATCHLIST MANAGER (Task 8) */}
      {activeTab === 'watchlist' && (
        <div className="flex flex-col gap-4">
          <GlassCard className="p-4 rounded-2xl !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15">
            {/* Category Filter Pills & Search Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['my', 'all', 'stocks', 'india', 'crypto', 'etfs', 'commodities'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setWatchlistCategory(cat)}
                    className={cn(
                      'rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition',
                      watchlistCategory === cat
                        ? 'bg-emerald-900 text-white border border-emerald-900'
                        : 'border border-[#DDE5DF] bg-white text-ink/70 hover:text-ink hover:border-emerald-900/30'
                    )}
                  >
                    {cat === 'my' ? `${activeListName} (${activeListName === 'My Watchlist' ? watchlist.length : (customLists[activeListName]?.length ?? 0)})` : cat === 'all' ? 'All' : WATCHLIST_CATEGORY_LABELS[cat]}
                  </button>
                ))}
                {Object.keys(customLists).length > 0 && (
                  <div className="flex items-center gap-1">
                    <select
                      value={activeListName}
                      onChange={(e) => {
                        setActiveListName(e.target.value);
                        setWatchlistCategory('my');
                      }}
                      aria-label="Select watchlist"
                      className="rounded-xl border border-[#DDE5DF] bg-white px-2.5 py-1.5 text-xs font-medium text-ink focus:outline-none focus:ring-1 focus:ring-emerald-900/40"
                    >
                      <option value="My Watchlist">My Watchlist</option>
                      {Object.keys(customLists).map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                    {activeListName !== 'My Watchlist' && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...customLists };
                          delete next[activeListName];
                          saveCustomLists(next);
                          setActiveListName('My Watchlist');
                        }}
                        title={`Delete ${activeListName}`}
                        aria-label={`Delete ${activeListName}`}
                        className="rounded-xl border border-[#DDE5DF] bg-white px-2 py-1.5 text-xs text-ink/50 hover:text-loss hover:border-loss/30 transition"
                      >
                        ×
                      </button>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={createCustomList}
                  className="rounded-xl border border-[#DDE5DF] bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:border-emerald-900/30 transition"
                >
                  + New List
                </button>
              </div>

              {/* Symbol Search */}
              <div className="relative w-full sm:w-64 shrink-0">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink/40" />
                <input
                  type="text"
                  placeholder="Search symbols or names..."
                  value={watchlistSearch}
                  onChange={(e) => {
                    setWatchlistSearch(e.target.value);
                    setLiveWatchlistResults([]);
                  }}
                  className="w-full rounded-xl border border-[#DDE5DF] bg-white pl-8 pr-7 py-1.5 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-emerald-900/40"
                />
                {watchlistSearch && (
                  <button
                    type="button"
                    onClick={() => setWatchlistSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1.5 rounded px-1 text-xs text-ink/40 hover:text-ink"
                  >
                    ×
                  </button>
                )}
              </div>
              <select
                value={watchlistSort}
                onChange={(e) => setWatchlistSort(e.target.value as typeof watchlistSort)}
                className="shrink-0 whitespace-nowrap rounded-xl border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-emerald-900/40"
                aria-label="Sort watchlist"
              >
                <option value="default">Sort: Default</option>
                <option value="change">Sort: Change %</option>
                <option value="price">Sort: Price</option>
                <option value="name">Sort: Name</option>
              </select>
            </div>

            {/* Watchlist Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {filteredCurated.map((asset: CuratedAsset) => {
                const isStarred = watchlist.includes(asset.symbol);
                return (
                  <div
                    key={asset.symbol}
                    draggable={watchlistCategory === 'my'}
                    onDragStart={() => setDraggedSymbol(asset.symbol)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => reorderWatchlist(asset.symbol)}
                    onClick={() => {
                      try { sessionStorage.setItem('spectra_research_symbol', asset.symbol); } catch {}
                      onNavigateTab?.('research');
                    }}
                    title={onNavigateTab ? `Open ${asset.symbol} in Company Research` : undefined}
                    className={cn(
                      'flex items-center justify-between p-3 rounded-xl border border-[#DDE5DF] bg-white hover:border-emerald-900/25 transition',
                      onNavigateTab && 'cursor-pointer'
                    )}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-emerald-900 dark:text-emerald-400">{asset.symbol}</span>
                        {(liveQuotes[asset.symbol]?.price ?? asset.defaultPrice) > 0 && (
                          <span
                            className={cn(
                              'text-[10px] font-mono font-semibold',
                              (liveQuotes[asset.symbol]?.changePct ?? asset.changePct) >= 0 ? 'text-profit' : 'text-loss'
                            )}
                          >
                            {(liveQuotes[asset.symbol]?.changePct ?? asset.changePct) >= 0 ? '+' : ''}
                            {(liveQuotes[asset.symbol]?.changePct ?? asset.changePct).toFixed(2)}%
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink/60 truncate max-w-[140px]">{asset.name}</div>
                      <div className="text-xs font-mono mt-1">
                        {(liveQuotes[asset.symbol]?.price ?? asset.defaultPrice) > 0
                          ? `${asset.symbol.endsWith('.NS') || asset.symbol.endsWith('.BO') || asset.symbol === '^NSEI' ? '₹' : '$'}${(liveQuotes[asset.symbol]?.price ?? asset.defaultPrice).toFixed(2)}`
                          : '—'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(liveQuotes[asset.symbol]?.price ?? asset.defaultPrice) > 0 && (() => {
                        const pct = liveQuotes[asset.symbol]?.changePct ?? asset.changePct;
                        const up = pct >= 0;
                        const pts = up ? '0,14 10,12 20,13 30,7 40,3' : '0,3 10,5 20,4 30,11 40,14';
                        return (
                          <svg width="40" height="18" viewBox="0 0 40 18" className="shrink-0" aria-hidden>
                            <polyline
                              fill="none"
                              stroke={up ? '#059669' : '#e11d48'}
                              strokeWidth="1.75"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={pts}
                            />
                          </svg>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlistSymbol(asset.symbol);
                        }}
                        className={cn(
                          'p-2 rounded-lg transition',
                          isStarred ? 'text-amber-400 hover:text-amber-300' : 'text-ink/30 hover:text-ink'
                        )}
                        title={isStarred ? 'Starred in Watchlist' : 'Star to add to Watchlist'}
                      >
                        <Star className={cn('h-5 w-5', isStarred && 'fill-current')} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {filteredCurated.length === 0 && (
              <div className="rounded-xl border border-dashed border-ink/15 p-8 text-center text-xs text-ink/50">
                <Search className="mx-auto mb-2 h-7 w-7 text-ink/25" />
                {isSearchingRemote
                  ? 'Searching market symbols...'
                  : 'No symbols match this search. Try another ticker or category.'}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Save Screen Modal */}
      {isSavingModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setIsSavingModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        >
          <GlassCard className="w-full max-w-md p-5 rounded-2xl !bg-white !border-[#DDE5DF] shadow-2xl dark:!bg-canvas dark:!border-ink/15">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">
                {isSavedUserScreen ? 'Save New Screen Version' : 'Save as New Screen Template'}
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setIsSavingModalOpen(false)}
                className="p-1 text-ink/50 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-ink/70">Screen Name</label>
                <input
                  type="text"
                  value={screenNameInput}
                  onChange={(e) => setScreenNameInput(e.target.value)}
                  placeholder="e.g., High Margin Breakouts"
                  className="w-full mt-1 rounded-xl border border-ink/10 bg-canvas/70 px-3 py-2 text-xs"
                />
              </div>
              <p className="text-[11px] text-ink/50">
                {isSavedUserScreen
                  ? 'Saves your updated filters as an immutable new version of this saved screen without overwriting earlier versions.'
                  : 'Creates a new reusable screen in the "Screen Template & Saved Screens" dropdown so you can switch between multiple custom screens anytime.'}
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSavingModalOpen(false)}
                  className="rounded-xl border border-ink/10 px-3 py-1.5 text-xs font-semibold text-ink/70 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveScreen}
                  className="rounded-xl bg-ink px-4 py-1.5 text-xs font-bold text-canvas hover:opacity-90"
                >
                  Save Version
                </button>
              </div>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
