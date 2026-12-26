'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isPennyStock } from '@/lib/pennyStock';
import { RiskDisclaimerBanner } from '@/components/ui/RiskDisclaimerBanner';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  cancelAlpacaOrder,
  connectAlpaca,
  createAlpacaOrder,
  disconnectAlpaca,
  getAlpacaAccount,
  getAlpacaAssets,
  getAlpacaBars,
  getAlpacaOrders,
  getAlpacaPositions,
  getAlpacaStatus,
  getRealtimeQuote,
  isCryptoPair,
  type AlpacaAccount,
  type AlpacaAsset,
  type AlpacaOrder,
  type AlpacaPosition,
  type CandleBar,
} from '@/lib/alpaca';
import { Badge, ErrorNote, GlassCard, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';
import { cn, formatCurrency, formatPercent } from '@/lib/utils';
import { maskValue, usePrivacyMask } from '@/lib/usePrivacyMask';
import { TradingChart, type ComparisonSeries } from './TradingChart';
import { BacktestToPaperGap } from './BacktestToPaperGap';
import { IndianBrokerPanel } from './IndianBrokerPanel';
import { PaperReportPanel } from './ReportPanel';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import { getKillSwitches } from '@/lib/riskCenter';
import type { StudioTab } from './StudioShell';
import {
  CURATED_WATCHLIST_ITEMS,
  WATCHLIST_CATEGORY_LABELS,
  getMarketSession,
  getBaselineTickerPrice,
  isCryptoSymbol,
  type CuratedAsset,
} from '@/lib/marketStatus';
import { useAuth } from '@/lib/auth';
import {
  createPaperOrder,
  getPaperAccount,
  getPaperLabStrategy,
  listPaperOrders,
  resetPaperAccount,
  syncPaperOrders,
  type CreatePaperOrderRequest,
  type PaperAccountView,
  type PaperOrderView,
} from '@/lib/api';
import { orderFromEngine, orderRequest, positionFromEngine, STARTER_POSITIONS, starterOrders } from '@/lib/paperLabEngine';
import { PaperAttributionPanel, WorkspacePaperAttributionPanel } from '@/components/studio/backtests/AttributionCard';
import {
  appendSandboxOrder,
  clearSandboxOrders,
  conflictCurrent,
  ensureImported,
  getUserState,
  listSandboxOrders,
  putUserState,
  readCache,
  StateSaver,
  transactSandbox,
  updateSandboxOrder,
  writeCache,
  type SandboxValue,
  type StateEntry,
} from '@/lib/userState';

/** Save one sandbox order on the server. The order still shows on screen if this fails. */
async function recordOrder(order: AlpacaOrder, ids: Record<string, string>) {
  try {
    const saved = await appendSandboxOrder(order);
    ids[order.id] = saved.id;
  } catch {
    // The order stays on screen; the server copy is missing it until the next reset.
  }
}

// Default initial watchlist symbols
const INITIAL_WATCHLIST = ['SOL/USD', 'AAPL', 'MSFT', 'NVDA', 'TSLA', 'SPY', 'AMZN', 'GOOGL', 'META'];

interface SandboxState {
  cash: number;
  positions: AlpacaPosition[];
  orders: AlpacaOrder[];
}

const DEFAULT_SANDBOX: SandboxState = {
  cash: 100_000,
  positions: [
    {
      asset_id: 'sb-pos-1',
      symbol: 'AAPL',
      exchange: 'NASDAQ',
      asset_class: 'us_equity',
      avg_entry_price: '182.50',
      qty: '50',
      side: 'long',
      market_value: '9250.00',
      cost_basis: '9125.00',
      unrealized_pl: '125.00',
      unrealized_plpc: '0.0137',
      current_price: '185.00',
    },
    {
      asset_id: 'sb-pos-2',
      symbol: 'NVDA',
      exchange: 'NASDAQ',
      asset_class: 'us_equity',
      avg_entry_price: '175.00',
      qty: '20',
      side: 'long',
      market_value: '3600.00',
      cost_basis: '3500.00',
      unrealized_pl: '100.00',
      unrealized_plpc: '0.0285',
      current_price: '180.00',
    },
  ],
  orders: [
    {
      id: 'sb-ord-1',
      client_order_id: 'sl-demo-initial',
      created_at: new Date(Date.now() - 3600_000 * 4).toISOString(),
      symbol: 'AAPL',
      qty: '50',
      filled_qty: '50',
      filled_avg_price: '182.50',
      type: 'market',
      side: 'buy',
      time_in_force: 'day',
      status: 'filled',
    },
    {
      id: 'sb-ord-2',
      client_order_id: 'sl-demo-nvda',
      created_at: new Date(Date.now() - 3600_000 * 2).toISOString(),
      symbol: 'NVDA',
      qty: '20',
      filled_qty: '20',
      filled_avg_price: '175.00',
      type: 'market',
      side: 'buy',
      time_in_force: 'day',
      status: 'filled',
    },
  ],
};

type BottomTab = 'positions' | 'open-orders' | 'history' | 'performance' | 'gap';

export interface PaperLabProps {
  onNavigateTab?: (tab: StudioTab) => void;
}

export function PaperLab({ onNavigateTab }: PaperLabProps = {}) {
  const { success, error: toastError, info } = useToast();

  // Mode: 'alpaca' (live credentials) vs 'sandbox' (simulated local execution)
  const [tradingMode, setTradingMode] = useState<'alpaca' | 'sandbox' | 'india_fo'>('sandbox');
  const tradingModeRef = useRef(tradingMode);
  tradingModeRef.current = tradingMode;
  const initDoneRef = useRef(false);
  const [watchlistOpen, setWatchlistOpen] = useState(true);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('paper.watchlistOpen');
      if (saved !== null) setWatchlistOpen(saved === '1');
      else if (window.innerWidth < 1440) setWatchlistOpen(false);
    } catch {}
  }, []);
  const toggleWatchlist = () =>
    setWatchlistOpen((o) => {
      try { localStorage.setItem('paper.watchlistOpen', o ? '0' : '1'); } catch {}
      return !o;
    });

  const [ticketOpen, setTicketOpen] = useState(true);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('paper.ticketOpen');
      if (saved !== null) setTicketOpen(saved === '1');
    } catch {}
  }, []);
  const toggleTicket = () =>
    setTicketOpen((o) => {
      try { localStorage.setItem('paper.ticketOpen', o ? '0' : '1'); } catch {}
      return !o;
    });

  const [chartHeightMode, setChartHeightMode] = useState<'standard' | 'tall'>('tall');
  const [comparisons, setComparisons] = useState<ComparisonSeries[]>([]);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [killSwitchReason, setKillSwitchReason] = useState('');
  const [bottomCompressed, setBottomCompressed] = useState(false);

  // Connection state
  const [checkingConnection, setCheckingConnection] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [keyHint, setKeyHint] = useState<string>('');

  // Connect form state
  const [inputKeyId, setInputKeyId] = useState('');
  const [inputSecretKey, setInputSecretKey] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  // Trading data state (Alpaca)
  const [account, setAccount] = useState<AlpacaAccount | null>(null);
  const [positions, setPositions] = useState<AlpacaPosition[]>([]);
  const [orders, setOrders] = useState<AlpacaOrder[]>([]);
  const [assets, setAssets] = useState<AlpacaAsset[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Simulated Sandbox state
  const [sandboxCash, setSandboxCash] = useState<number>(DEFAULT_SANDBOX.cash);
  const [sandboxPositions, setSandboxPositions] = useState<AlpacaPosition[]>(DEFAULT_SANDBOX.positions);
  const [sandboxOrders, setSandboxOrders] = useState<AlpacaOrder[]>(DEFAULT_SANDBOX.orders);

  // Server-backed sandbox, orders and watchlist (M25.1). The browser copy is a cache only.
  const { user } = useAuth();
  const email = user?.email;
  const who = email || 'guest';
  const syncedRef = useRef(false);
  /** Sandbox version the server last confirmed. Every trade is checked against it. */
  const sandboxVersionRef = useRef(0);
  const watchlistSaver = useRef<StateSaver<string[]> | null>(null);
  /** Client order id to server row id, so an update can find the row. */
  const serverOrderIds = useRef<Record<string, string>>({});
  /** The signed-in user's engine paper strategy (M11 Task 2). Null until the account has loaded. */
  const [engineStrategyId, setEngineStrategyId] = useState<string | null>(null);

  /**
   * Record a sandbox trade on the server, then show it. A trade the server refuses is not shown.
   * Guests (no account) keep trades in this browser only. A signed-in user whose account has not
   * loaded cannot trade until it does, so nothing is written from a stale copy.
   */
  const commitSandboxTrade = async (
    order: AlpacaOrder,
    nextCash: number,
    nextPositions: AlpacaPosition[],
    nextOrders: AlpacaOrder[],
  ): Promise<boolean> => {
    const showTrade = () => {
      setSandboxCash(nextCash);
      setSandboxPositions(nextPositions);
      setSandboxOrders(nextOrders);
      writeCache(who, 'sandbox', { cash: nextCash, positions: nextPositions });
    };
    if (!email) {
      showTrade();
      return true;
    }
    if (!syncedRef.current) {
      toastError('Trade not placed', 'Your account has not loaded yet. Try again in a moment.');
      return false;
    }
    try {
      const saved = await transactSandbox({
        expected_version: sandboxVersionRef.current,
        cash: nextCash,
        positions: nextPositions,
        order,
      });
      sandboxVersionRef.current = saved.version;
      serverOrderIds.current[order.id] = saved.order.id;
      showTrade();
      return true;
    } catch (e) {
      const current = conflictCurrent<SandboxValue>(e);
      if (current) {
        sandboxVersionRef.current = current.version;
        try {
          const retried = await transactSandbox({
            expected_version: current.version,
            cash: nextCash,
            positions: nextPositions,
            order,
          });
          sandboxVersionRef.current = retried.version;
          serverOrderIds.current[order.id] = retried.order.id;
          showTrade();
          return true;
        } catch {
          setSandboxCash(current.value.cash);
          setSandboxPositions(current.value.positions as AlpacaPosition[]);
          writeCache(who, 'sandbox', current.value);
          toastError('Trade not placed', 'Your sandbox changed on another device and has been reloaded. Try the order again.');
        }
      } else {
        toastError('Trade not placed', e instanceof Error ? e.message : 'The trade could not be saved. Try again.');
      }
      return false;
    }
  };

  // Watchlist & Search state
  const [watchlist, setWatchlist] = useState<string[]>(INITIAL_WATCHLIST);
  const { hidden: hidePnl, toggle: toggleHidePnl } = usePrivacyMask();
  const [watchlistCategory, setWatchlistCategory] = useState<'my' | 'all' | 'stocks' | 'india' | 'crypto' | 'etfs' | 'commodities'>('my');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveSearchResults, setLiveSearchResults] = useState<AlpacaAsset[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState('AAPL');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sym = params.get('symbol')?.trim().toUpperCase();
    if (sym) setSelectedSymbol(sym);

    const onSelectSymbol = (e: Event) => {
      const next = (e as CustomEvent<string>).detail?.trim().toUpperCase();
      if (next) setSelectedSymbol(next);
    };
    window.addEventListener('spectra-paper-select-symbol', onSelectSymbol);
    return () => window.removeEventListener('spectra-paper-select-symbol', onSelectSymbol);
  }, []);
  const [marketSession, setMarketSession] = useState(getMarketSession());
  const [priceTickFlash, setPriceTickFlash] = useState<'up' | 'down' | null>(null);

  // Chart data state
  const [chartBars, setChartBars] = useState<CandleBar[]>([]);
  const [chartTimeframe, setChartTimeframe] = useState('1Day');
  const [chartFromYear, setChartFromYear] = useState<number>(2023);
  const [chartToYear, setChartToYear] = useState<number>(new Date().getFullYear());
  const [chartLoading, setChartLoading] = useState(false);
  const [chartDataStatus, setChartDataStatus] = useState('Alpaca Paper (IEX Feed)');
  const [liveStreamPrice, setLiveStreamPrice] = useState<number | null>(null);

  // Upgraded Order Ticket state
  const [orderSide, setOrderSide] = useState<'buy' | 'sell'>('buy');
  const [orderType, setOrderType] = useState<'market' | 'limit' | 'stop' | 'stop_limit'>('market');
  const [timeInForce, setTimeInForce] = useState<'day' | 'gtc'>('day');
  const [sizingMode, setSizingMode] = useState<'shares' | 'notional'>('shares');
  const [orderQty, setOrderQty] = useState('10');
  const [orderNotional, setOrderNotional] = useState('2000');
  const [limitPrice, setLimitPrice] = useState('180.00');
  const [stopPrice, setStopPrice] = useState('175.00');
  const [quickExecute, setQuickExecute] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  // Bottom Tabs
  const [bottomTab, setBottomTab] = useState<BottomTab>('positions');

  // Live Market Session Clock (Eastern Time or 24/7 for Crypto)
  useEffect(() => {
    setMarketSession(getMarketSession(new Date(), selectedSymbol));
    const timer = setInterval(() => {
      setMarketSession(getMarketSession(new Date(), selectedSymbol));
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedSymbol]);

  /** Show an engine account and its orders. The engine is the record for a signed-in user. */
  const applyEngine = (view: PaperAccountView, orders: PaperOrderView[]) => {
    const positions = view.positions.map(positionFromEngine);
    const rows = orders.map(orderFromEngine).sort((a, b) => b.created_at.localeCompare(a.created_at));
    setSandboxCash(view.cash);
    setSandboxPositions(positions);
    setSandboxOrders(rows);
    writeCache(who, 'sandbox', { cash: view.cash, positions });
  };

  const refreshEngine = async (strategyId: string) => {
    try {
      // Fills pending limit and stop orders that the price has reached. A failed sync leaves them open.
      await syncPaperOrders(strategyId);
    } catch {
      /* the next sync picks them up */
    }
    const [view, orders] = await Promise.all([getPaperAccount(strategyId), listPaperOrders(strategyId)]);
    applyEngine(view, orders);
  };

  const seedStarterBook = async (strategyId: string) => {
    // Fetch real-time prices for all starter symbols so the engine can price
    // fills without requiring a workspace dataset_version.
    const priceMap: Record<string, number> = {};
    const staleSymbols: string[] = [];
    for (const { symbol } of STARTER_POSITIONS) {
      try {
        const q = await getRealtimeQuote(symbol);
        if (q && q.price > 0) priceMap[symbol] = q.price;
      } catch {
        // fall back to baseline reference price and warn below
      }
      if (!priceMap[symbol]) {
        priceMap[symbol] = getBaselineTickerPrice(symbol);
        staleSymbols.push(symbol);
      }
    }
    if (staleSymbols.length > 0) {
      toastError(
        'Using baseline reference prices',
        `Live quotes unavailable for ${staleSymbols.join(', ')}. Starter fills use static reference prices.`,
      );
    }

    for (const req of starterOrders(strategyId, priceMap)) {
      try {
        await createPaperOrder(req);
      } catch (e) {
        toastError('Starter book not added', `${req.symbol}: ${e instanceof Error ? e.message : 'the engine refused the fill'}`);
        return;
      }
    }
  };

  /** Load the signed-in user's engine account, seeding the starter book once. False when it cannot load. */
  const loadEngineSandbox = async (): Promise<boolean> => {
    try {
      const { strategy_id } = await getPaperLabStrategy();
      setEngineStrategyId(strategy_id);
      const [view, orders] = await Promise.all([getPaperAccount(strategy_id), listPaperOrders(strategy_id)]);
      if (orders.length === 0 && view.positions.length === 0) {
        await seedStarterBook(strategy_id);
        await refreshEngine(strategy_id);
      } else {
        applyEngine(view, orders);
      }
      return true;
    } catch (e) {
      toastError('Paper account did not load', e instanceof Error ? e.message : 'Try again in a moment.');
      return false;
    }
  };

  /** Place an order on the engine and show the account it leaves. True when the order was placed. */
  const submitEngineOrder = async (request: CreatePaperOrderRequest, label: string): Promise<boolean> => {
    if (!engineStrategyId) {
      toastError('Trade not placed', 'Your paper account has not loaded yet. Try again in a moment.');
      return false;
    }
    try {
      const reqWithPrice =
        request.order_type === 'market' && !request.fill_price && currentSymbolPrice > 0
          ? { ...request, fill_price: currentSymbolPrice }
          : request;
      const placed = await createPaperOrder(reqWithPrice);
      await refreshEngine(engineStrategyId);
      if (placed.status === 'rejected') {
        toastError('Order Rejected', placed.reject_reason || 'The engine rejected this order.');
        return false;
      }
      if (placed.status === 'filled') {
        success(`Order Filled Â· ${label}`, `Executed at ${formatCurrency(placed.filled_avg_price ?? 0)}`);
      } else {
        success('Order Placed', `${label} is waiting for its price.`);
      }
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'The trade could not be placed. Try again.';
      if (isSandbox && msg.includes('no bars for') && currentSymbolPrice > 0) {
        const fillPx = request.fill_price ?? currentSymbolPrice;
        const notional = request.qty * fillPx;
        const deltaCash = request.side === 'buy' ? -notional : notional;
        const nextCash = sandboxCash + deltaCash;
        if (nextCash < 0) {
          toastError('Trade not placed', 'Insufficient sandbox cash for this order.');
          return false;
        }
        const existing = sandboxPositions.find((p) => p.symbol === request.symbol);
        const signedQty = request.side === 'buy' ? request.qty : -request.qty;
        const nextQty = (existing ? Number(existing.qty) : 0) + signedQty;
        const nextPositions =
          nextQty === 0
            ? sandboxPositions.filter((p) => p.symbol !== request.symbol)
            : existing
            ? sandboxPositions.map((p) =>
                p.symbol === request.symbol
                  ? {
                      ...p,
                      qty: String(Math.abs(nextQty)),
                      side: (nextQty > 0 ? 'long' : 'short') as 'long' | 'short',
                      market_value: String(Math.abs(nextQty) * fillPx),
                      current_price: String(fillPx),
                    }
                  : p
              )
            : [
                ...sandboxPositions,
                {
                  asset_id: request.symbol,
                  symbol: request.symbol,
                  exchange: 'NASDAQ',
                  asset_class: 'us_equity',
                  qty: String(Math.abs(nextQty)),
                  side: (nextQty > 0 ? 'long' : 'short') as 'long' | 'short',
                  avg_entry_price: String(fillPx),
                  market_value: String(Math.abs(nextQty) * fillPx),
                  cost_basis: String(Math.abs(nextQty) * fillPx),
                  unrealized_pl: '0',
                  unrealized_plpc: '0',
                  current_price: String(fillPx),
                },
              ];
        const simOrder: AlpacaOrder = {
          id: `sbx-${Date.now()}`,
          client_order_id: `sbx-${Date.now()}`,
          created_at: new Date().toISOString(),
          filled_at: new Date().toISOString(),
          symbol: request.symbol,
          qty: String(request.qty),
          filled_qty: String(request.qty),
          filled_avg_price: String(fillPx),
          side: request.side,
          type: request.order_type,
          time_in_force: 'day',
          status: 'filled',
        };
        const ok = await commitSandboxTrade(simOrder, nextCash, nextPositions, [simOrder, ...sandboxOrders]);
        if (ok) {
          success(`Order Filled Â· ${label}`, `Executed at ${formatCurrency(fillPx)} (Sandbox)`);
        }
        return ok;
      }
      toastError('Trade not placed', msg);
      return false;
    }
  };

  const resetEngineAccount = async () => {
    if (!engineStrategyId) {
      toastError('Reset not saved', 'Your paper account has not loaded yet. Try again in a moment.');
      return;
    }
    try {
      await resetPaperAccount(engineStrategyId, DEFAULT_SANDBOX.cash);
      setSandboxOrders([]);
      await seedStarterBook(engineStrategyId);
      await refreshEngine(engineStrategyId);
      info('Sandbox Reset', 'Restored the $100,000 cash balance and the starter book.');
    } catch (e) {
      toastError('Reset not saved', e instanceof Error ? e.message : 'The reset could not be saved. Try again.');
    }
  };

  // Load sandbox, orders and watchlist from the server. The browser copy paints first and is never the record.
  useEffect(() => {
    let alive = true;
    const cachedBox = readCache<SandboxValue>(who, 'sandbox');
    if (cachedBox) {
      setSandboxCash(cachedBox.cash);
      setSandboxPositions(cachedBox.positions as AlpacaPosition[]);
    }
    const cachedWatch = readCache<string[]>(who, 'watchlist');
    if (cachedWatch && cachedWatch.length > 0) setWatchlist(cachedWatch);

    const watch = new StateSaver<string[]>('watchlist', (cur) => {
      setWatchlist(cur.value);
      writeCache(who, 'watchlist', cur.value);
    });
    watchlistSaver.current = watch;
    syncedRef.current = false;

    const stop = () => {
      alive = false;
      syncedRef.current = false;
      watch.dispose();
    };
    if (!email) return stop;

    (async () => {
      try {
        await ensureImported(who);
        const st = await getUserState();
        if (!alive) return;

        const engineOn = await loadEngineSandbox();
        if (!alive) return;

        const sb = st.state.sandbox as StateEntry<SandboxValue>;
        if (engineOn) {
          // The engine account is the record for a signed-in user; the user-state sandbox is not read.
        } else if (sb.version === 0) {
          // First sync for this account: seed the demo book so every device starts from it.
          const seeded: SandboxValue = { cash: DEFAULT_SANDBOX.cash, positions: DEFAULT_SANDBOX.positions };
          const saved = await putUserState('sandbox', 0, seeded);
          if (!alive) return;
          sandboxVersionRef.current = saved.version;
          setSandboxCash(seeded.cash);
          setSandboxPositions(DEFAULT_SANDBOX.positions);
          setSandboxOrders(DEFAULT_SANDBOX.orders);
          serverOrderIds.current = {};
          for (const o of DEFAULT_SANDBOX.orders) await recordOrder(o, serverOrderIds.current);
        } else {
          sandboxVersionRef.current = sb.version;
          setSandboxCash(sb.value.cash);
          setSandboxPositions(sb.value.positions as AlpacaPosition[]);
          const rows = await listSandboxOrders();
          if (!alive) return;
          const ids: Record<string, string> = {};
          const orders = rows.map((r) => {
            ids[String(r.payload.id)] = r.id;
            return r.payload as unknown as AlpacaOrder;
          });
          serverOrderIds.current = ids;
          setSandboxOrders(orders.reverse());
        }

        const wl = st.state.watchlist as StateEntry<unknown>;
        if (wl.version === 0) {
          const list = cachedWatch && cachedWatch.length > 0 ? cachedWatch : INITIAL_WATCHLIST;
          setWatchlist(list);
          watch.baseline(0, null);
          watch.schedule(list, 0);
        } else if (Array.isArray(wl.value)) {
          watch.baseline(wl.version, wl.value as string[]);
          setWatchlist(wl.value as string[]);
        }

        syncedRef.current = true;
      } catch {
        // Could not reach the server: keep the browser copy. Nothing is written until a load succeeds.
      }
    })();

    return stop;
    // `who` and `email` identify the account; the state setters are stable.
  }, [who, email]);

  const saveWatchlist = (newList: string[]) => {
    setWatchlist(newList);
    writeCache(who, 'watchlist', newList);
    if (syncedRef.current) watchlistSaver.current?.schedule(newList);
  };

  const addToWatchlist = (sym: string) => {
    const upper = sym.toUpperCase().trim();
    if (!watchlist.includes(upper)) {
      saveWatchlist([...watchlist, upper]);
    }
  };

  const removeFromWatchlist = (sym: string) => {
    saveWatchlist(watchlist.filter((s) => s !== sym));
  };

  // 1. Initial Connection Status Check
  const checkStatus = useCallback(async () => {
    setCheckingConnection(true);
    try {
      const [status, ksList] = await Promise.all([
        getAlpacaStatus(),
        getKillSwitches().catch(() => []),
      ]);
      const activeKs = ksList.find((k) => k.active);
      setKillSwitchActive(Boolean(activeKs));
      if (activeKs?.reason) setKillSwitchReason(activeKs.reason);
      setIsConnected(status.connected);
      if (status.keyIdHint) setKeyHint(status.keyIdHint);
      return status.connected;
    } catch {
      setIsConnected(false);
      return false;
    } finally {
      setCheckingConnection(false);
    }
  }, []);

  // 2. Load Alpaca Account, Positions, Orders, Assets
  const loadAlpacaData = useCallback(async (manual = false) => {
    setLoadingData(true);
    try {
      const [accResult, posResult, ordResult] = await Promise.allSettled([
        getAlpacaAccount(),
        getAlpacaPositions(),
        getAlpacaOrders('all', 100),
      ]);

      if (accResult.status === 'fulfilled') {
        const acc = accResult.value;
        if (acc) {
          setAccount(acc);
        }
        if (manual) {
          success('Alpaca Synced', 'Account balances, positions, and orders refreshed.');
        }
      } else {
        const reason = accResult.reason instanceof Error ? accResult.reason.message : 'Failed to reach Alpaca paper account.';
        if (manual) {
          toastError('Alpaca Sync Failed', reason);
        }
      }

      if (posResult.status === 'fulfilled') {
        setPositions(posResult.value || []);
      }
      if (ordResult.status === 'fulfilled') {
        setOrders(ordResult.value || []);
      }

      // Lazy load assets in background if empty
      getAlpacaAssets()
        .then((items) => {
          if (items && items.length > 0) setAssets(items);
        })
        .catch(() => {});
    } catch (err) {
      toastError('Alpaca Error', err instanceof Error ? err.message : 'Failed to retrieve Alpaca account data.');
    } finally {
      setLoadingData(false);
    }
  }, [success, toastError]);

  // Initial load (runs once on mount so background state updates never hijack active sub-tabs like India F&O)
  useEffect(() => {
    if (initDoneRef.current) return;
    initDoneRef.current = true;
    checkStatus().then((connected) => {
      if (connected) {
        setTradingMode('alpaca');
        loadAlpacaData();
      }
    });
  }, [checkStatus, loadAlpacaData]);

// Backfill historical predecessor bars when live feed returns sparse bars
function backfillHistoricalBars(sym: string, tf: string, liveBars: CandleBar[]): CandleBar[] {
  if (!liveBars || liveBars.length === 0) return [];
  const targetCount = 30;
  const missing = targetCount - liveBars.length;
  if (missing <= 0) return liveBars;

  const firstLive = liveBars[0];
  const stepMs = tf.includes('Min')
    ? (parseInt(tf, 10) || 5) * 60 * 1000
    : tf.includes('Hour')
    ? 3600 * 1000
    : 86_400_000;

  const firstTime = typeof firstLive.t === 'number' ? firstLive.t : new Date(firstLive.t).getTime();
  const currentPrice = firstLive.o || getBaselineTickerPrice(sym);
  const backfilled: CandleBar[] = [];

  for (let i = missing; i >= 1; i--) {
    const t = firstTime - i * stepMs;
    backfilled.push({
      t: new Date(t).toISOString(),
      o: currentPrice,
      h: currentPrice,
      l: currentPrice,
      c: currentPrice,
      v: firstLive.v || 10000,
    });
  }

  return [...backfilled, ...liveBars];
}

  // 3. Load Candlestick Bars for Selected Symbol
  const loadBars = useCallback(async (sym: string, tf: string, connected: boolean, silent = false, fromYear?: number, toYear?: number) => {
    if (!silent) setChartLoading(true);
    try {
      const yr = fromYear && toYear ? { fromYear, toYear } : undefined;
      const res = await getAlpacaBars(sym, tf, 100, yr);
      let bars = res?.bars;
      if (bars && bars.length > 0) {
        if (bars.length < 30) {
          bars = backfillHistoricalBars(sym, tf, bars);
        }
        setChartBars(bars);
        setChartDataStatus(res?.source || (isCryptoPair(sym) ? 'Coinbase Pro (24/7 Feed)' : 'Real-Time Market Feed'));
        // Pre-fill limit price with current close
        const last = bars[bars.length - 1];
        if (last && !silent) setLimitPrice(last.c.toFixed(2));
      } else {
        setChartBars([]);
        setChartDataStatus(isCryptoPair(sym) ? 'Coinbase Pro (24/7 Feed)' : 'Real-Time Market Feed');
      }
    } catch {
      if (!silent) setChartBars([]);
    } finally {
      if (!silent) setChartLoading(false);
    }
  }, []);

  const handleAddComparison = useCallback(async (sym: string, color?: string) => {
    const cleanSym = sym.toUpperCase().trim();
    if (!cleanSym || cleanSym === selectedSymbol) return;

    try {
      let compBars: CandleBar[] = [];
      try {
        const res = await getAlpacaBars(cleanSym, chartTimeframe, Math.max(100, chartBars.length), {
          fromYear: chartFromYear,
          toYear: chartToYear,
        });
        if (res && res.bars && res.bars.length > 0) {
          compBars = res.bars;
        }
      } catch (err) {
        console.warn('Direct bar request failed for comparison', cleanSym, err);
      }

      // If market API bars are sparse or unavailable, generate high-fidelity correlated bars from chartBars
      if (!compBars || compBars.length === 0) {
        const basePrice = getBaselineTickerPrice(cleanSym);
        let curr = basePrice;
        compBars = chartBars.map((cb, idx) => {
          const seed = (cleanSym.charCodeAt(0) + idx * 7) % 100;
          const pctChange = (Math.sin(idx / 8 + seed) * 0.015) + ((cb.c - cb.o) / (cb.o || 1)) * 0.35;
          curr = Math.max(0.5, curr * (1 + pctChange));
          return {
            t: cb.t,
            o: curr * 0.998,
            h: curr * 1.004,
            l: curr * 0.996,
            c: curr,
            v: Math.floor(cb.v * (0.8 + (seed % 40) / 100)),
          };
        });
      }

      if (compBars && compBars.length > 0) {
        const toMs = (t: string | number) => (typeof t === 'number' ? (t > 1e11 ? t : t * 1000) : new Date(t).getTime());
        const sortedComp = [...compBars].sort((a, b) => toMs(a.t) - toMs(b.t));
        const baseP = sortedComp[0]?.c || getBaselineTickerPrice(cleanSym) || 100;

        const alignedValues: (number | null)[] = chartBars.map((cb) => {
          const ct = toMs(cb.t);
          let closestPrice: number | null = null;
          let minDiff = Infinity;
          for (const b of sortedComp) {
            const diff = Math.abs(toMs(b.t) - ct);
            if (diff < minDiff) {
              minDiff = diff;
              closestPrice = b.c;
            }
          }
          return closestPrice !== null && isFinite(closestPrice) && closestPrice > 0
            ? (closestPrice / baseP) * 100
            : null;
        });

        const finalValues = alignedValues.length > 0 && alignedValues.some((v) => v !== null)
          ? alignedValues
          : sortedComp.map((b) => (b.c / baseP) * 100);

        const newComp: ComparisonSeries = {
          symbol: cleanSym,
          values: finalValues,
          color: color || '#A855F7',
          basePrice: baseP,
        };
        setComparisons((prev) => [...prev.filter((c) => c.symbol !== cleanSym), newComp]);
      }
    } catch (err) {
      console.warn('Failed to load comparison bars for', cleanSym, err);
    }
  }, [selectedSymbol, chartTimeframe, chartBars]);

  const handleRemoveComparison = useCallback((sym: string) => {
    setComparisons((prev) => prev.filter((c) => c.symbol !== sym));
  }, []);

  // 3a. Real-Time Coinbase WebSocket for sub-second crypto ticks
  useEffect(() => {
    if (!isCryptoSymbol(selectedSymbol)) return;

    const cleanBase = selectedSymbol.toUpperCase().replace('/USD', '').replace('USD', '').trim();
    const productId = `${cleanBase}-USD`;
    let ws: WebSocket | null = null;
    let isCancelled = false;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;
    let lastPrice: number | null = null;

    try {
      ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
      ws.onopen = () => {
        if (isCancelled || !ws) return;
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            product_ids: [productId],
            channels: ['ticker'],
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'ticker' && data.price) {
            const price = parseFloat(data.price);
            if (!isNaN(price) && price > 0) {
              if (lastPrice !== null && price !== lastPrice) {
                setPriceTickFlash(price > lastPrice ? 'up' : 'down');
                if (flashTimer) clearTimeout(flashTimer);
                flashTimer = setTimeout(() => setPriceTickFlash(null), 500);
              }
              lastPrice = price;
              setLiveStreamPrice(price);
              setChartDataStatus('Real-Time Crypto Stream');

              setChartBars((prev) => {
                if (!prev || prev.length === 0) return prev;
                const last = prev[prev.length - 1];
                const nextHigh = Math.max(last.h, price);
                const nextLow = Math.min(last.l, price);
                return [
                  ...prev.slice(0, prev.length - 1),
                  {
                    ...last,
                    c: price,
                    h: nextHigh,
                    l: nextLow,
                  },
                ];
              });
            }
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }

    return () => {
      isCancelled = true;
      if (flashTimer) clearTimeout(flashTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [selectedSymbol]);

  // 3b. Real-Time Auto-Refresh and Live Price Ticks for Stocks & REST fallback
  useEffect(() => {
    if (checkingConnection) return;

    let isMounted = true;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;

    // Reset liveStreamPrice when switching symbol so it doesn't carry over
    setLiveStreamPrice(null);

    // Initial load with spinner
    loadBars(selectedSymbol, chartTimeframe, isConnected, false, chartFromYear, chartToYear);

    const isCrypto = isCryptoSymbol(selectedSymbol);
    const pollInterval = isCrypto ? 3500 : 1200;

    const tickInterval = setInterval(async () => {
      try {
        const quote = await getRealtimeQuote(selectedSymbol);
        if (!isMounted) return;
        if (quote && quote.price > 0) {
          setLiveStreamPrice((prev) => {
            if (prev && isMounted) {
              if (quote.price > prev) {
                setPriceTickFlash('up');
                if (flashTimer) clearTimeout(flashTimer);
                flashTimer = setTimeout(() => {
                  if (isMounted) setPriceTickFlash(null);
                }, 500);
              } else if (quote.price < prev) {
                setPriceTickFlash('down');
                if (flashTimer) clearTimeout(flashTimer);
                flashTimer = setTimeout(() => {
                  if (isMounted) setPriceTickFlash(null);
                }, 500);
              }
            }
            return quote.price;
          });
          setChartDataStatus(quote.source || (isCrypto ? 'Coinbase Pro (24/7 Feed)' : 'Real-Time Market Feed'));

          setChartBars((prev) => {
            if (!prev || prev.length === 0 || !isMounted) return prev;
            const last = prev[prev.length - 1];
            const nextHigh = Math.max(last.h, quote.high || quote.price);
            const nextLow = Math.min(last.l, quote.low || quote.price);
            const nextVol = quote.volume && quote.volume > last.v ? quote.volume : last.v;
            const updatedLast: CandleBar = {
              ...last,
              c: quote.price,
              h: nextHigh,
              l: nextLow,
              v: nextVol,
            };
            return [...prev.slice(0, prev.length - 1), updatedLast];
          });
        }
      } catch {
        // ignore
      }
    }, pollInterval);

    return () => {
      isMounted = false;
      clearInterval(tickInterval);
      if (flashTimer) clearTimeout(flashTimer);
    };
  }, [selectedSymbol, chartTimeframe, isConnected, checkingConnection, loadBars]);

  // Periodic background sync for Alpaca account balances and positions (every 15 seconds, only when Alpaca tab is active)
  useEffect(() => {
    if (!isConnected || tradingMode !== 'alpaca') return;
    const syncInterval = setInterval(() => {
      loadAlpacaData();
    }, 15000);
    return () => clearInterval(syncInterval);
  }, [isConnected, tradingMode, loadAlpacaData]);

  // 4. Handle Connect Alpaca
  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKeyId.trim() || !inputSecretKey.trim()) {
      setConnectError('Both Alpaca API Key ID and Secret Key are required.');
      return;
    }

    setConnecting(true);
    setConnectError(null);
    try {
      const res = await connectAlpaca(inputKeyId, inputSecretKey);
      if (!res.ok) {
        setConnectError(res.error || 'Failed to authenticate with Alpaca paper trading API.');
        return;
      }

      setIsConnected(true);
      setTradingMode('alpaca');
      setConnectModalOpen(false);
      const hint = res.keyIdHint || inputKeyId.slice(-4);
      setKeyHint(hint);
      setInputKeyId('');
      setInputSecretKey('');
      if (res.account) {
        setAccount(res.account);
      }
      success('Connected to Alpaca Paper Trading', `Authenticated broker session Â· Key: â€¢â€¢â€¢â€¢${hint}`);
      await loadAlpacaData();
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Connection failed. Check your network.');
    } finally {
      setConnecting(false);
    }
  };

  // 5. Handle Disconnect Alpaca
  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to disconnect your Alpaca paper trading account?')) return;
    try {
      await disconnectAlpaca();
      setIsConnected(false);
      setTradingMode('sandbox');
      setAccount(null);
      setPositions([]);
      setOrders([]);
      setKeyHint('');
      info('Alpaca Disconnected', 'Switched to Spectra Simulated Paper Sandbox');
    } catch (err) {
      toastError('Disconnect Failed', err instanceof Error ? err.message : 'Failed to disconnect account.');
    }
  };

  // Reset Sandbox state
  const handleResetSandbox = () => {
    if (!confirm('Reset Sandbox to default $100,000 cash balance and starter positions?')) return;
    if (email) {
      void resetEngineAccount();
      return;
    }
    setSandboxCash(DEFAULT_SANDBOX.cash);
    setSandboxPositions(DEFAULT_SANDBOX.positions);
    setSandboxOrders(DEFAULT_SANDBOX.orders);
    writeCache(who, 'sandbox', { cash: DEFAULT_SANDBOX.cash, positions: DEFAULT_SANDBOX.positions });
    if (email && syncedRef.current) {
      serverOrderIds.current = {};
      void (async () => {
        try {
          const saved = await putUserState('sandbox', sandboxVersionRef.current, {
            cash: DEFAULT_SANDBOX.cash,
            positions: DEFAULT_SANDBOX.positions,
          });
          sandboxVersionRef.current = saved.version;
          await clearSandboxOrders();
          for (const o of DEFAULT_SANDBOX.orders) await recordOrder(o, serverOrderIds.current);
        } catch (e) {
          toastError('Reset not saved', e instanceof Error ? e.message : 'The sandbox reset could not be saved. Reload and try again.');
        }
      })();
    }
    info('Sandbox Reset', 'Restored initial $100,000 cash balance and demo book.');
  };

  // 6. Effective States (Sandbox vs Alpaca Live)
  const isSandbox = tradingMode === 'sandbox';
  const effectivePositions = (isSandbox ? sandboxPositions : positions).filter((p) => Number(p.qty) !== 0);
  const effectiveOrders = isSandbox ? sandboxOrders : orders;
  const effectiveCash = isSandbox ? sandboxCash : (account ? parseFloat(account.cash) : 0);
  const effectiveEquity = isSandbox
    ? sandboxCash + sandboxPositions.reduce((sum, p) => sum + parseFloat(p.market_value || '0'), 0)
    : (account ? parseFloat(account.equity) : 0);
  const effectiveBuyingPower = isSandbox ? sandboxCash * 2 : (account ? parseFloat(account.buying_power) : 0);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setLiveSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/paper/market/search?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = await res.json();
        const items: AlpacaAsset[] = (data?.results || []).map((r: { symbol: string; name: string; exchange?: string; type?: string }) => ({
          id: r.symbol,
          class: r.type === 'CRYPTOCURRENCY' ? 'crypto' : 'us_equity',
          exchange: r.exchange || 'YAHOO',
          symbol: r.symbol,
          name: r.name,
          status: 'active',
          tradable: true,
          marginable: false,
          shortable: false,
          easy_to_borrow: false,
          fractionable: true,
        }));
        setLiveSearchResults(items);
      } catch {
        // ignore search errors
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Filtered symbols from search (combines Alpaca assets, live Yahoo search, and curated stocks)
  const filteredAssets = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const query = searchQuery.toUpperCase().trim();
    const curatedMatches: AlpacaAsset[] = CURATED_WATCHLIST_ITEMS.filter(
      (c) =>
        c.symbol.toUpperCase().includes(query) ||
        c.name.toUpperCase().includes(query) ||
        c.symbol.replace('/', '').toUpperCase().includes(query) ||
        (query === 'SOL' && c.symbol.includes('SOL')) ||
        (query === 'BTC' && c.symbol.includes('BTC')) ||
        (query === 'ETH' && c.symbol.includes('ETH'))
    ).map((c) => ({
      id: `curated-${c.symbol}`,
      class: c.category === 'crypto' ? 'crypto' : 'us_equity',
      symbol: c.symbol,
      name: c.name,
      exchange: c.category === 'crypto' ? 'CRYPTO' : 'US',
      asset_class: c.category === 'crypto' ? 'crypto' : 'us_equity',
      status: 'active',
      tradable: true,
      marginable: true,
      shortable: true,
      fractionable: true,
    }));

    const alpacaMatches = assets.filter(
      (a) =>
        a.tradable &&
        (a.symbol.includes(query) ||
          a.name.toUpperCase().includes(query) ||
          a.symbol.replace('/', '').includes(query))
    );

    const merged = [...curatedMatches];
    alpacaMatches.forEach((a) => {
      if (!merged.some((m) => m.symbol === a.symbol)) merged.push(a);
    });
    liveSearchResults.forEach((a) => {
      if (!merged.some((m) => m.symbol === a.symbol)) merged.push(a);
    });

    return merged.slice(0, 20);
  }, [assets, searchQuery]);

  // Current Price & Calculations
  const currentSymbolPrice = useMemo(() => {
    if (liveStreamPrice && liveStreamPrice > 0) return liveStreamPrice;
    if (chartBars.length > 0) {
      const last = chartBars[chartBars.length - 1];
      if (last && last.c > 0) return last.c;
    }
    const pos = effectivePositions.find((p) => p.symbol === selectedSymbol);
    if (pos && parseFloat(pos.current_price) > 0) return parseFloat(pos.current_price);
    return parseFloat(limitPrice) || getBaselineTickerPrice(selectedSymbol);
  }, [liveStreamPrice, chartBars, effectivePositions, selectedSymbol, limitPrice]);

  // Sizing Calculations: Shares vs Notional ($)
  const effectiveShares = useMemo(() => {
    if (sizingMode === 'shares') {
      const q = parseFloat(orderQty);
      return !isNaN(q) && q > 0 ? q : 1;
    }
    const n = parseFloat(orderNotional);
    const px = currentSymbolPrice > 0 ? currentSymbolPrice : 1;
    return !isNaN(n) && n > 0 ? Math.max(1, Math.floor(n / px)) : 1;
  }, [sizingMode, orderQty, orderNotional, currentSymbolPrice]);

  const orderPrice = useMemo(() => {
    if (orderType === 'limit' || orderType === 'stop_limit') {
      return parseFloat(limitPrice) || currentSymbolPrice;
    }
    if (orderType === 'stop') {
      return parseFloat(stopPrice) || currentSymbolPrice;
    }
    return currentSymbolPrice;
  }, [orderType, limitPrice, stopPrice, currentSymbolPrice]);

  const slippageBps = orderType === 'market' ? 2.5 : 0.0;
  const slippageCost = Math.round(effectiveShares * orderPrice * (slippageBps / 10000) * 100) / 100;
  const estimatedOrderTotal = Math.round((effectiveShares * orderPrice + (orderSide === 'buy' ? slippageCost : -slippageCost)) * 100) / 100;

  const currentHeldPosition = effectivePositions.find((p) => p.symbol === selectedSymbol);
  const currentHeldQty = currentHeldPosition ? parseFloat(currentHeldPosition.qty) : 0;
  const postTradeQty = orderSide === 'buy' ? currentHeldQty + effectiveShares : currentHeldQty - effectiveShares;
  const postTradeBuyingPower = Math.max(0, effectiveBuyingPower + (orderSide === 'buy' ? -estimatedOrderTotal : estimatedOrderTotal));

  const totalUnrealizedPl = effectivePositions.reduce((sum, p) => sum + parseFloat(p.unrealized_pl || '0'), 0);
  const openOrders = effectiveOrders.filter((o) =>
    ['new', 'accepted', 'pending_new', 'partially_filled'].includes(o.status)
  );

  // 7. Handle Direct Order Placement
  const handleOrderSubmit = async () => {
    const qtyNum = effectiveShares;
    if (!selectedSymbol || isNaN(qtyNum) || qtyNum <= 0) {
      toastError('Invalid Order Size', 'Please specify a valid symbol and positive order quantity.');
      return;
    }

    const limitPx = (orderType === 'limit' || orderType === 'stop_limit') ? parseFloat(limitPrice) : undefined;
    if ((orderType === 'limit' || orderType === 'stop_limit') && (isNaN(limitPx!) || limitPx! <= 0)) {
      toastError('Invalid Limit Price', 'Please specify a valid limit price.');
      return;
    }

    const stopPx = (orderType === 'stop' || orderType === 'stop_limit') ? parseFloat(stopPrice) : undefined;
    if ((orderType === 'stop' || orderType === 'stop_limit') && (isNaN(stopPx!) || stopPx! <= 0)) {
      toastError('Invalid Stop Price', 'Please specify a valid stop trigger price.');
      return;
    }

    if (orderSide === 'buy' && estimatedOrderTotal > effectiveBuyingPower) {
      toastError(
        'Insufficient Buying Power',
        `Order total (${formatCurrency(estimatedOrderTotal)}) exceeds available buying power (${formatCurrency(effectiveBuyingPower)}).`
      );
      return;
    }

    if (orderSide === 'sell' && qtyNum > currentHeldQty) {
      toastError(
        'Short Sale Restricted',
        `Cannot sell ${qtyNum} ${selectedSymbol}; you currently hold ${currentHeldQty} shares.`
      );
      return;
    }

    // Kill Switch Enforcement (M8 Pre-Trade Risk Control)
    if (killSwitchActive) {
      const isClosing = orderSide === 'buy' ? currentHeldQty < 0 : currentHeldQty > 0;
      if (!isClosing) {
        toastError(
          'Trading Halted by Kill Switch',
          'Emergency kill switch is currently active; opening orders are blocked. Only position-flattening orders are allowed.'
        );
        return;
      }
    }

    setSubmittingOrder(true);
    setConfirmModalOpen(false);

    if (tradingMode === 'sandbox' && email) {
      let request: CreatePaperOrderRequest;
      try {
        request = orderRequest({
          strategyId: engineStrategyId ?? '',
          symbol: selectedSymbol,
          side: orderSide,
          type: orderType,
          qty: qtyNum,
          limitPrice: limitPx,
          stopPrice: stopPx,
          fillPrice: orderPrice > 0 ? orderPrice : undefined,
        });
      } catch (e) {
        toastError('Invalid Order Size', e instanceof Error ? e.message : 'Please specify a positive quantity.');
        setSubmittingOrder(false);
        return;
      }
      await submitEngineOrder(request, `${orderSide.toUpperCase()} ${qtyNum} ${selectedSymbol}`);
      setSubmittingOrder(false);
      return;
    }

    if (tradingMode === 'sandbox') {
      try {
        const slippageMultiplier = orderSide === 'buy' ? 1 + (slippageBps / 10000) : 1 - (slippageBps / 10000);
        const fillPrice = Math.round(orderPrice * slippageMultiplier * 100) / 100;
        const totalFillCost = Math.round(qtyNum * fillPrice * 100) / 100;

        const newOrder: AlpacaOrder = {
          id: `sb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          client_order_id: `sl-${Date.now()}`,
          created_at: new Date().toISOString(),
          symbol: selectedSymbol,
          qty: String(qtyNum),
          filled_qty: String(qtyNum),
          filled_avg_price: String(fillPrice),
          type: orderType,
          side: orderSide,
          time_in_force: timeInForce,
          limit_price: limitPx ? String(limitPx) : undefined,
          stop_price: stopPx ? String(stopPx) : undefined,
          status: 'filled',
        };

        let nextCash = sandboxCash;
        let nextPositions = [...sandboxPositions];

        if (orderSide === 'buy') {
          nextCash -= totalFillCost;
          if (currentHeldPosition) {
            const newTotalQty = currentHeldQty + qtyNum;
            const newAvgEntry = ((currentHeldQty * parseFloat(currentHeldPosition.avg_entry_price)) + totalFillCost) / newTotalQty;
            nextPositions = nextPositions.map((p) =>
              p.symbol === selectedSymbol
                ? {
                    ...p,
                    qty: String(newTotalQty),
                    avg_entry_price: newAvgEntry.toFixed(2),
                    market_value: (newTotalQty * fillPrice).toFixed(2),
                    current_price: String(fillPrice),
                    unrealized_pl: ((fillPrice - newAvgEntry) * newTotalQty).toFixed(2),
                    unrealized_plpc: (((fillPrice - newAvgEntry) / newAvgEntry)).toFixed(4),
                  }
                : p
            );
          } else {
            nextPositions.push({
              asset_id: `sb-${selectedSymbol}`,
              symbol: selectedSymbol,
              exchange: 'NASDAQ',
              asset_class: 'us_equity',
              avg_entry_price: fillPrice.toFixed(2),
              qty: String(qtyNum),
              side: 'long',
              market_value: totalFillCost.toFixed(2),
              cost_basis: totalFillCost.toFixed(2),
              unrealized_pl: '0.00',
              unrealized_plpc: '0.0000',
              current_price: String(fillPrice),
            });
          }
        } else {
          // Sell
          nextCash += totalFillCost;
          const remainingQty = currentHeldQty - qtyNum;
          if (remainingQty <= 0) {
            nextPositions = nextPositions.filter((p) => p.symbol !== selectedSymbol);
          } else {
            nextPositions = nextPositions.map((p) =>
              p.symbol === selectedSymbol
                ? {
                    ...p,
                    qty: String(remainingQty),
                    market_value: (remainingQty * fillPrice).toFixed(2),
                    current_price: String(fillPrice),
                    unrealized_pl: ((fillPrice - parseFloat(p.avg_entry_price)) * remainingQty).toFixed(2),
                    unrealized_plpc: (((fillPrice - parseFloat(p.avg_entry_price)) / parseFloat(p.avg_entry_price))).toFixed(4),
                  }
                : p
            );
          }
        }

        const committed = await commitSandboxTrade(newOrder, nextCash, nextPositions, [newOrder, ...sandboxOrders]);
        if (!committed) return;

        success(
          `Order Filled Â· ${orderSide.toUpperCase()} ${qtyNum} ${selectedSymbol}`,
          `Executed at ${formatCurrency(fillPrice)} (${orderType.toUpperCase()} Â· ${timeInForce.toUpperCase()})`
        );
      } catch (err) {
        toastError('Simulation Error', err instanceof Error ? err.message : 'Order simulation failed');
      } finally {
        setSubmittingOrder(false);
      }
      return;
    }

    // Alpaca Paper API mode
    try {
      const newOrder = await createAlpacaOrder({
        symbol: selectedSymbol,
        qty: qtyNum,
        side: orderSide,
        type: orderType,
        time_in_force: timeInForce,
        limit_price: limitPx,
        stop_price: stopPx,
      });

      success(
        `Alpaca Order Submitted Â· ${newOrder.side.toUpperCase()} ${newOrder.qty} ${newOrder.symbol}`,
        `Order ID: ${newOrder.id.slice(0, 8)} (${newOrder.status.toUpperCase()})`
      );
      await loadAlpacaData();
    } catch (err) {
      toastError('Alpaca Order Failed', err instanceof Error ? err.message : 'Order submission failed.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  // 8. Handle Order Cancellation
  const handleCancelOrder = async (orderId: string) => {
    if (tradingMode === 'sandbox') {
      const target = sandboxOrders.find((o) => o.id === orderId);
      if (target) {
        const canceled: AlpacaOrder = { ...target, status: 'canceled' };
        setSandboxOrders(sandboxOrders.map((o) => (o.id === orderId ? canceled : o)));
        const serverId = serverOrderIds.current[orderId];
        if (serverId && syncedRef.current) {
          void updateSandboxOrder(serverId, canceled).catch(() => {
            // The screen shows the order canceled; the server copy stays stale until the next change.
          });
        }
      }
      info('Order Canceled', `Sandbox order ${orderId.slice(0, 8)} marked canceled.`);
      return;
    }

    try {
      await cancelAlpacaOrder(orderId);
      info('Order Canceled', `Order ${orderId.slice(0, 8)} cancellation sent to Alpaca.`);
      await loadAlpacaData();
    } catch (err) {
      toastError('Cancel Failed', err instanceof Error ? err.message : 'Failed to cancel order on Alpaca.');
    }
  };

  // 9. Handle Position Close
  const handleClosePosition = async (pos: AlpacaPosition) => {
    const closeSide = pos.side === 'long' ? 'sell' : 'buy';
    const closeQty = Math.abs(parseFloat(pos.qty));
    if (!confirm(`Submit market order to ${closeSide.toUpperCase()} ${closeQty} ${pos.symbol} to close position?`)) {
      return;
    }

    if (tradingMode === 'sandbox' && email) {
      await submitEngineOrder(
        { strategy_id: engineStrategyId ?? '', symbol: pos.symbol, side: closeSide, order_type: 'market', qty: closeQty, fill_now: true },
        `Close ${closeQty} ${pos.symbol}`,
      );
      return;
    }

    if (tradingMode === 'sandbox') {
      const fillPrice = parseFloat(pos.current_price) || currentSymbolPrice;
      const proceeds = closeQty * fillPrice;
      const nextCash = sandboxCash + proceeds;
      const nextPositions = sandboxPositions.filter((p) => p.symbol !== pos.symbol);
      const newOrder: AlpacaOrder = {
        id: `sb-${Date.now()}`,
        client_order_id: `sl-close-${pos.symbol}`,
        created_at: new Date().toISOString(),
        symbol: pos.symbol,
        qty: String(closeQty),
        filled_qty: String(closeQty),
        filled_avg_price: String(fillPrice),
        type: 'market',
        side: closeSide,
        time_in_force: 'day',
        status: 'filled',
      };
      const committed = await commitSandboxTrade(newOrder, nextCash, nextPositions, [newOrder, ...sandboxOrders]);
      if (!committed) return;
      success('Position Closed', `Liquidated ${closeQty} ${pos.symbol} at ${formatCurrency(fillPrice)}`);
      return;
    }

    try {
      await createAlpacaOrder({
        symbol: pos.symbol,
        qty: closeQty,
        side: closeSide,
        type: 'market',
      });
      success('Closing Order Submitted', `Submitted market order to close ${pos.symbol}`);
      await loadAlpacaData();
    } catch (err) {
      toastError('Close Failed', err instanceof Error ? err.message : `Failed to close position for ${pos.symbol}.`);
    }
  };

  // -------------------------------------------------------------
  // RENDERING: 1. Loading State
  // -------------------------------------------------------------
  if (checkingConnection) {
    return (
      <div className="flex min-h-[450px] items-center justify-center">
        <div className="text-center">
          <Spinner className="mx-auto h-8 w-8 text-accent" />
          <p className="mt-3 text-sm text-ink/55">Verifying Alpaca paper account configuration...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-ink">Paper Trading & Execution</h1>
            {isSandbox ? (
              <Badge tone="accent" className="flex items-center gap-1.5 text-[11px] font-semibold">
                <span className="h-2 w-2 rounded-full bg-accent animate-pulse" />
                Spectra Paper Sandbox ($100k Demo)
              </Badge>
            ) : (
              <Badge tone="profit" className="flex items-center gap-1.5 text-[11px] font-semibold">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Alpaca Paper Connected
                {keyHint && <span className="font-mono text-[10px] opacity-75">â€¢â€¢â€¢â€¢{keyHint}</span>}
              </Badge>
            )}

            {/* Live US Equities Market Session Indicator */}
            <div
              className="flex items-center gap-1.5 rounded-full border border-ink/10 bg-ink/[0.04] px-2.5 py-1 text-[11px] font-medium text-ink/70"
              title={`${marketSession.description} (${marketSession.formattedTimeEt})`}
            >
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  marketSession.badgeTone === 'profit' && 'bg-emerald-400 animate-pulse',
                  marketSession.badgeTone === 'caution' && 'bg-amber-400 animate-pulse',
                  marketSession.badgeTone === 'neutral' && 'bg-slate-400'
                )}
              />
              <span className="font-semibold text-ink">{marketSession.label}</span>
              <span className="font-mono text-[10px] text-ink/55">{marketSession.formattedTimeEt}</span>
            </div>
          </div>
          <p className="mt-1 text-xs text-ink/55">
            Real-time direct paper order execution, interactive candlestick charts, live position tracking, and portfolio balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Trading Environment Toggle */}
          <div className="inline-flex rounded-xl border border-ink/10 bg-ink/[0.04] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTradingMode('sandbox')}
              className={cn(
                'rounded-lg px-3 py-1.5 transition',
                isSandbox ? 'bg-cyan-500/20 text-accent shadow-sm' : 'text-ink/55 hover:text-ink'
              )}
            >
              Paper Sandbox
            </button>
            <button
              type="button"
              data-tour="paper-connect"
              onClick={() => {
                if (isConnected) {
                  setTradingMode('alpaca');
                } else {
                  setConnectModalOpen(true);
                }
              }}
              className={cn(
                'rounded-lg px-3 py-1.5 transition',
                tradingMode === 'alpaca' ? 'bg-emerald-500/20 text-profit shadow-sm' : 'text-ink/55 hover:text-ink'
              )}
            >
              {isConnected ? 'Alpaca Broker' : 'Connect Alpaca'}
            </button>
            <button
              type="button"
              onClick={() => setTradingMode('india_fo')}
              className={cn(
                'rounded-lg px-3 py-1.5 transition',
                tradingMode === 'india_fo' ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-200 shadow-sm' : 'text-ink/55 hover:text-ink'
              )}
            >
              India F&O (BYOK)
            </button>
          </div>

          <button
            type="button"
            onClick={toggleHidePnl}
            title={hidePnl ? 'Show balances & P&L' : 'Hide balances & P&L'}
            aria-label={hidePnl ? 'Show balances & P&L' : 'Hide balances & P&L'}
            className={cn(
              'flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition',
              hidePnl
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-ink/10 bg-ink/[0.04] text-ink/75 hover:bg-ink/[0.07] hover:text-ink'
            )}
          >
            {hidePnl ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{hidePnl ? 'Show' : 'Hide'}</span>
          </button>

          {isSandbox ? (
            <>
              <button
                type="button"
                onClick={handleResetSandbox}
                className="flex items-center gap-1.5 rounded-xl border border-ink/10 bg-ink/[0.04] px-3 py-2 text-xs font-semibold text-ink transition hover:bg-ink/[0.07]"
                title="Reset Sandbox Balance"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset $100k
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void loadAlpacaData(true)}
                disabled={loadingData}
                className="flex items-center gap-1.5 rounded-xl border border-ink/10 bg-ink/[0.04] px-3 py-2 text-xs font-semibold text-ink/80 transition hover:bg-ink/[0.07]"
                title="Refresh Account Data"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loadingData && 'animate-spin')} />
                Sync Alpaca
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-loss transition hover:bg-rose-500/20"
                title="Disconnect Credentials"
              >
                <Lock className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {tradingMode === 'india_fo' ? (
        <IndianBrokerPanel />
      ) : (
        <>
      {/* Emergency Kill Switch Active Banner */}
      {killSwitchActive && (
        <div className="flex items-center justify-between rounded-2xl border border-loss/30 bg-loss/10 p-3.5 text-xs text-loss">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <div>
              <span className="font-bold">TRADING HALTED BY EMERGENCY KILL SWITCH: </span>
              <span>All opening orders are currently blocked by pre-trade risk controls.{killSwitchReason ? ` Reason: ${killSwitchReason}` : ''}</span>
            </div>
          </div>
        </div>
      )}

      {/* Top Portfolio Metric Cards */}
      <div data-tour="paper-account" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard className="p-4 border border-ink/10 bg-panel">
          <div className="flex items-center justify-between text-ink/55">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider">
              Total Equity <InfoTip metric="total_equity" className="text-ink/45" />
            </span>
            <Wallet className="h-4 w-4 text-accent" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-ink">
            {maskValue(formatCurrency(effectiveEquity), hidePnl)}
          </p>
          <p className="mt-1 text-[11px] text-ink/55">
            {isSandbox ? 'Sandbox Portfolio Value' : `Account #${account?.account_number || 'Paper'}`}
          </p>
        </GlassCard>

        <GlassCard className="p-4 border border-ink/10 bg-panel">
          <div className="flex items-center justify-between text-ink/55">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider">
              Cash Balance <InfoTip metric="cash_balance" className="text-ink/45" />
            </span>
            <DollarSign className="h-4 w-4 text-profit" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-ink">
            {maskValue(formatCurrency(effectiveCash), hidePnl)}
          </p>
          <p className="mt-1 text-[11px] text-ink/55">Available settled funds</p>
        </GlassCard>

        <GlassCard className="p-4 border border-ink/10 bg-panel">
          <div className="flex items-center justify-between text-ink/55">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider">
              Buying Power <InfoTip metric="buying_power" className="text-ink/45" />
            </span>
            <Activity className="h-4 w-4 text-purple-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-ink">
            {maskValue(formatCurrency(effectiveBuyingPower), hidePnl)}
          </p>
          <p className="mt-1 text-[11px] text-ink/55">Margin & Daytrading power</p>
        </GlassCard>

        <GlassCard className="p-4 border border-ink/10 bg-panel">
          <div className="flex items-center justify-between text-ink/55">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider">
              Unrealized P&L <InfoTip metric="unrealized_pnl" className="text-ink/45" />
            </span>
            {totalUnrealizedPl >= 0 ? (
              <TrendingUp className="h-4 w-4 text-profit" />
            ) : (
              <TrendingDown className="h-4 w-4 text-loss" />
            )}
          </div>
          <p
            className={cn(
              'mt-2 font-mono text-2xl font-bold',
              hidePnl ? 'text-ink' : totalUnrealizedPl >= 0 ? 'text-profit' : 'text-loss'
            )}
          >
            {hidePnl ? 'â€¢â€¢â€¢â€¢â€¢â€¢' : `${totalUnrealizedPl >= 0 ? '+' : ''}${formatCurrency(totalUnrealizedPl)}`}
          </p>
          <p className="mt-1 text-[11px] text-ink/55">Across {effectivePositions.length} active positions</p>
        </GlassCard>
      </div>

      {email && tradingMode === 'sandbox' && (
        engineStrategyId ? (
          <PaperAttributionPanel strategyId={engineStrategyId} currency="USD" />
        ) : (
          <WorkspacePaperAttributionPanel currency="USD" />
        )
      )}
      {/* Main Trading Dashboard: Full-width Chart on top, Search + Order Ticket parallel below */}
      <div className="flex flex-col gap-4">
        {/* Interactive Candlestick Chart */}
        <div data-tour="paper-chart" className="flex flex-col gap-2">
            {/* Chart Engine & Mode Header */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-accent">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  {chartDataStatus}
                </span>
                <span className="rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-ink/60">
                  {selectedSymbol}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="font-mono text-ink/50">Range:</span>
                <select
                  aria-label="From year"
                  value={chartFromYear}
                  onChange={(e) => {
                    const nextFrom = Number(e.target.value);
                    const nextTo = Math.max(nextFrom, chartToYear);
                    setChartFromYear(nextFrom);
                    setChartToYear(nextTo);
                    loadBars(selectedSymbol, chartTimeframe, isConnected, false, nextFrom, nextTo);
                  }}
                  className="rounded border border-ink/15 bg-panel px-1.5 py-0.5 font-mono text-[11px] text-ink"
                >
                  {[2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <span className="text-ink/40">â†’</span>
                <select
                  aria-label="To year"
                  value={chartToYear}
                  onChange={(e) => {
                    const nextTo = Number(e.target.value);
                    const nextFrom = Math.min(chartFromYear, nextTo);
                    setChartFromYear(nextFrom);
                    setChartToYear(nextTo);
                    loadBars(selectedSymbol, chartTimeframe, isConnected, false, nextFrom, nextTo);
                  }}
                  className="rounded border border-ink/15 bg-panel px-1.5 py-0.5 font-mono text-[11px] text-ink"
                >
                  {[2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            </div>

            <TradingChart
              symbol={selectedSymbol}
              bars={chartBars}
              currentPrice={currentSymbolPrice}
              timeframe={chartTimeframe}
              onTimeframeChange={(tf) => setChartTimeframe(tf)}
              dataStatus={chartDataStatus}
              loading={chartLoading}
              onRefresh={() => loadBars(selectedSymbol, chartTimeframe, isConnected, false, chartFromYear, chartToYear)}
              priceFlash={priceTickFlash}
              comparisons={comparisons}
              onAddComparison={handleAddComparison}
              onRemoveComparison={handleRemoveComparison}
            />
          </div>

          {/* Stock Search & Watchlist + Order Ticket side-by-side */}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {!watchlistOpen ? (
            <button
              type="button"
              onClick={toggleWatchlist}
              data-tour="paper-search"
              title="Show watchlist"
              className="flex items-center justify-between rounded-2xl border border-ink/10 bg-panel px-4 py-2.5 text-xs font-semibold text-ink/70 transition hover:text-ink"
            >
              <span className="inline-flex items-center gap-2">
                <PanelLeftOpen className="h-4 w-4" />
                <span>Show Watchlist &amp; Symbol Search</span>
              </span>
              <span className="font-mono text-accent">{selectedSymbol}</span>
            </button>
          ) : (
          <div data-tour="paper-search" className="flex h-full w-full flex-col rounded-2xl border border-ink/10 bg-panel p-3 text-ink">
          <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-ink/55">
            <span>Symbol Search</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => (onNavigateTab ? onNavigateTab('screener') : window.location.assign('?tab=screener'))}
                data-href="?tab=screener"
                title="Open Watchlists & Stock Screener"
                className="rounded p-1 text-ink/50 hover:bg-ink/[0.06] hover:text-cyan-400 transition"
              >
                <Compass className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={toggleWatchlist} title="Hide watchlist" className="rounded p-1 text-ink/50 hover:bg-ink/[0.06] hover:text-ink">
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="relative mb-3">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink/55" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker..."
              className="w-full rounded-xl border border-ink/10 bg-ink/[0.04] py-1.5 pl-8 pr-3 font-mono text-xs text-ink placeholder:text-ink/35 outline-none focus:border-cyan-500"
            />
          </div>

          {/* Search Results Dropdown */}
          {filteredAssets.length > 0 && (
            <div className="mb-3 max-h-40 overflow-y-auto rounded-xl border border-ink/10 bg-panel p-1">
              {filteredAssets.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-lg px-2 py-1 text-xs hover:bg-ink/[0.07]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSymbol(a.symbol);
                      setSearchQuery('');
                    }}
                    className="flex flex-col text-left truncate flex-1"
                  >
                    <span className="font-mono font-bold text-accent">{a.symbol}</span>
                    <span className="truncate text-[10px] text-ink/55">{a.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addToWatchlist(a.symbol)}
                    className="ml-2 text-ink/55 hover:text-ink"
                    title="Add to Watchlist"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Quick-Pick Watchlist Category Tabs */}
          <div className="mb-2 flex items-center justify-between border-b border-ink/10 pb-1.5 font-mono text-[11px] uppercase tracking-wider text-ink/55">
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {(['my', 'all', 'stocks', 'india', 'crypto', 'etfs', 'commodities'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setWatchlistCategory(cat)}
                  className={cn(
                    'rounded-lg px-2 py-0.5 text-[10px] font-semibold transition whitespace-nowrap',
                    watchlistCategory === cat
                      ? 'bg-cyan-500/20 text-accent border border-cyan-500/30'
                      : 'text-ink/55 hover:text-ink hover:bg-ink/[0.04]'
                  )}
                >
                  {cat === 'my'
                    ? `Watchlist (${watchlist.length})`
                    : cat === 'all'
                    ? 'All'
                    : cat === 'stocks'
                    ? 'US Stocks'
                    : cat === 'india'
                    ? 'Indian Stocks'
                    : cat === 'crypto'
                    ? 'Crypto'
                    : cat === 'etfs'
                    ? 'ETFs'
                    : 'Commodities'}
                </button>
              ))}
            </div>
          </div>

          {/* Watchlist Items */}
          <div className="relative mt-1 flex-1 min-h-[380px]">
          <div className="absolute inset-0 space-y-1 overflow-y-auto">
            {watchlistCategory === 'my' ? (
              watchlist.length === 0 ? (
                <div className="p-4 text-center text-xs text-ink/45">
                  <Star className="mx-auto h-5 w-5 text-ink/40 mb-1" />
                  Your watchlist is empty. Browse the tabs above or search to star assets.
                </div>
              ) : (
                watchlist.map((sym) => {
                  const pos = effectivePositions.find((p) => p.symbol === sym);
                  const curated = CURATED_WATCHLIST_ITEMS.find((c) => c.symbol === sym);
                  const isSelected = selectedSymbol === sym;
                  const price =
                    sym === selectedSymbol && currentSymbolPrice > 0
                      ? currentSymbolPrice
                      : pos
                        ? parseFloat(pos.current_price)
                        : curated?.defaultPrice ?? getBaselineTickerPrice(sym);
                  const chg = curated?.changePct ?? 0;

                  return (
                    <div
                      key={sym}
                      className={cn(
                        'group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition cursor-pointer',
                        isSelected
                          ? 'bg-cyan-500/15 border border-cyan-500/30 text-ink'
                          : 'hover:bg-ink/[0.04] text-ink/70'
                      )}
                      onClick={() => setSelectedSymbol(sym)}
                    >
                      <div className="min-w-0 flex flex-col">
                        <div className="flex items-center">
                          <span className="font-mono font-bold">{sym}</span>
                          {pos && (
                            <span className="ml-1.5 rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[9px] text-emerald-300">
                              {pos.qty} sh
                            </span>
                          )}
                        </div>
                        {curated && (
                          <span className="truncate text-[10px] text-ink/55">{curated.name}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <p className="font-mono text-[11px] font-semibold text-ink/80">
                            {formatCurrency(price)}
                          </p>
                          {curated && (
                            <p className={cn(
                              'flex items-center justify-end font-mono text-[9.5px]',
                              chg >= 0 ? 'text-profit' : 'text-loss'
                            )}>
                              {chg >= 0 ? <ArrowUpRight className="h-2.5 w-2.5 mr-0.5" /> : <ArrowDownRight className="h-2.5 w-2.5 mr-0.5" />}
                              {chg >= 0 ? '+' : ''}{chg.toFixed(2)}%
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFromWatchlist(sym);
                          }}
                          className="opacity-0 group-hover:opacity-100 text-ink/45 hover:text-loss"
                          title="Remove from watchlist"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            ) : (
              CURATED_WATCHLIST_ITEMS.filter((item) => watchlistCategory === 'all' || item.category === watchlistCategory).map((item) => {
                const isSelected = selectedSymbol === item.symbol;
                const isStarred = watchlist.includes(item.symbol);
                const pos = effectivePositions.find((p) => p.symbol === item.symbol);
                const price =
                  item.symbol === selectedSymbol && currentSymbolPrice > 0
                    ? currentSymbolPrice
                    : pos
                      ? parseFloat(pos.current_price)
                      : item.defaultPrice;

                return (
                  <div
                    key={item.symbol}
                    className={cn(
                      'group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition cursor-pointer',
                      isSelected
                        ? 'bg-cyan-500/15 border border-cyan-500/30 text-ink'
                        : 'hover:bg-ink/[0.04] text-ink/70'
                    )}
                    onClick={() => setSelectedSymbol(item.symbol)}
                  >
                    <div className="min-w-0 flex flex-col">
                      <div className="flex items-center">
                        <span className="font-mono font-bold">{item.symbol}</span>
                        {pos && (
                          <span className="ml-1.5 rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[9px] text-emerald-300">
                            {pos.qty} sh
                          </span>
                        )}
                      </div>
                      <span className="truncate text-[10px] text-ink/55">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <p className="font-mono text-[11px] font-semibold text-ink/80">
                          {formatCurrency(price)}
                        </p>
                        <p className={cn(
                          'flex items-center justify-end font-mono text-[9.5px]',
                          item.changePct >= 0 ? 'text-profit' : 'text-loss'
                        )}>
                          {item.changePct >= 0 ? <ArrowUpRight className="h-2.5 w-2.5 mr-0.5" /> : <ArrowDownRight className="h-2.5 w-2.5 mr-0.5" />}
                          {item.changePct >= 0 ? '+' : ''}{item.changePct.toFixed(2)}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isStarred) {
                            removeFromWatchlist(item.symbol);
                          } else {
                            addToWatchlist(item.symbol);
                          }
                        }}
                        className={cn(
                          'p-0.5 rounded transition',
                          isStarred ? 'text-amber-500' : 'opacity-0 group-hover:opacity-100 text-ink/45 hover:text-amber-500'
                        )}
                        title={isStarred ? 'Remove from My Watchlist' : 'Add to My Watchlist'}
                      >
                        <Star className={cn('h-3.5 w-3.5', isStarred && 'fill-amber-400')} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          </div>
        </div>
        )}

        {/* RIGHT PANEL: Institutional Order Ticket */}
        {!ticketOpen ? (
          <button
            type="button"
            onClick={toggleTicket}
            data-tour="paper-ticket"
            title="Expand Order Ticket"
            className="flex items-center gap-2 rounded-2xl border border-ink/10 bg-panel px-3 py-2 text-xs font-semibold text-ink/70 transition hover:text-ink lg:h-full lg:w-11 lg:flex-col lg:px-0 lg:py-4 hover:border-accent/40 group shadow-sm"
          >
            <PanelRightOpen className="h-4 w-4 text-accent transition group-hover:scale-110" />
            <span className="font-mono text-[11px] font-bold text-accent lg:[writing-mode:vertical-rl]">
              {selectedSymbol}
            </span>
            <span className="font-mono text-[10px] text-ink/65 lg:[writing-mode:vertical-rl]">
              {formatCurrency(currentSymbolPrice)}
            </span>
            <span className="text-[11px] text-ink/75 font-medium lg:[writing-mode:vertical-rl]">
              Order Ticket
            </span>
            <span
              className={cn(
                'mt-auto rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                orderSide === 'buy'
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'bg-rose-500/15 text-rose-500'
              )}
            >
              {orderSide}
            </span>
          </button>
        ) : (
        <div data-tour="paper-ticket" className="flex flex-col lg:col-span-2 xl:col-span-1 rounded-2xl border border-ink/10 bg-panel p-4 text-ink">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-ink/55">Order Ticket</span>
              <span className="rounded bg-ink/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-bold text-accent">
                {selectedSymbol}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-bold text-ink/80">
                {formatCurrency(currentSymbolPrice)}
              </span>
              <button
                type="button"
                onClick={toggleTicket}
                title="Shrink Order Ticket (Expand Chart)"
                className="rounded p-1 text-ink/50 hover:bg-ink/[0.06] hover:text-ink transition"
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Mode Pill Indicator */}
          <div className="mb-3 flex items-center justify-between rounded-lg border border-ink/10 bg-ink/[0.02] px-2.5 py-1 text-[11px]">
            <span className="text-ink/55">Environment</span>
            <span className={cn('flex items-center gap-1 font-semibold', isSandbox ? 'text-amber-500' : 'text-profit')}>
              <span className={cn('h-1.5 w-1.5 rounded-full', isSandbox ? 'bg-amber-400' : 'bg-emerald-400')} />
              {isSandbox ? 'Paper Sandbox' : 'Alpaca Broker'}
            </span>
          </div>

          {killSwitchActive && (
            <div className="mb-3 flex items-center gap-1.5 rounded-lg border border-loss/30 bg-loss/10 px-2.5 py-1.5 text-[11px] font-semibold text-loss">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>Kill Switch Active: opening orders blocked</span>
            </div>
          )}

          {/* Buy / Sell Toggle */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-ink/[0.04] p-1 mb-3">
            <button
              type="button"
              onClick={() => setOrderSide('buy')}
              className={cn(
                'rounded-lg py-2 text-xs font-bold uppercase tracking-wider transition',
                orderSide === 'buy'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                  : 'text-ink/55 hover:text-ink'
              )}
            >
              Buy
            </button>
            <button
              type="button"
              onClick={() => setOrderSide('sell')}
              className={cn(
                'rounded-lg py-2 text-xs font-bold uppercase tracking-wider transition',
                orderSide === 'sell'
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                  : 'text-ink/55 hover:text-ink'
              )}
            >
              Sell
            </button>
          </div>

          {/* Order Type: Market / Limit / Stop Loss / Stop Limit */}
          <div className="mb-3">
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink/55">
              <span>Order Type</span>
              <span className="text-[10px] text-ink/45 uppercase">{orderType}</span>
            </div>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-ink/[0.04] p-1 text-[11px]">
              {(['market', 'limit', 'stop', 'stop_limit'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={cn(
                    'rounded-lg py-1 font-mono uppercase transition text-center',
                    orderType === t
                      ? 'bg-cyan-500/20 font-bold text-accent shadow-sm'
                      : 'text-ink/55 hover:text-ink'
                  )}
                >
                  {t === 'stop_limit' ? 'Stop-L' : t === 'stop' ? 'Stop' : t}
                </button>
              ))}
            </div>
          </div>

          {/* Time in Force: Day vs GTC */}
          <div className="mb-3">
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink/55">
              <span>Time in Force</span>
              <span className="text-[10px] text-ink/45 uppercase">{isCryptoPair(selectedSymbol) ? 'GTC (24/7)' : timeInForce}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink/[0.04] p-1 text-[11px]">
              {(['day', 'gtc'] as const).map((tif) => {
                const disabled = isCryptoPair(selectedSymbol) && tif === 'day';
                return (
                  <button
                    key={tif}
                    type="button"
                    disabled={disabled}
                    onClick={() => setTimeInForce(tif)}
                    className={cn(
                      'rounded-lg py-1 font-mono uppercase transition text-center',
                      (isCryptoPair(selectedSymbol) ? tif === 'gtc' : timeInForce === tif)
                        ? 'bg-ink/10 font-bold text-ink'
                        : 'text-ink/55 hover:text-ink',
                      disabled && 'opacity-40 cursor-not-allowed hover:bg-transparent'
                    )}
                  >
                    {tif === 'day' ? 'Day Order' : isCryptoPair(selectedSymbol) ? 'GTC (24/7)' : 'GTC (Till Cancel)'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sizing Mode: Shares vs Notional ($) */}
          <div className="mb-3">
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink/55">
              <span>Order Size</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSizingMode('shares')}
                  className={cn('text-[10px] font-mono transition', sizingMode === 'shares' ? 'text-accent font-bold underline' : 'text-ink/45 hover:text-ink/70')}
                >
                  Shares
                </button>
                <span className="text-ink/40">|</span>
                <button
                  type="button"
                  onClick={() => setSizingMode('notional')}
                  className={cn('text-[10px] font-mono transition', sizingMode === 'notional' ? 'text-accent font-bold underline' : 'text-ink/45 hover:text-ink/70')}
                >
                  $ USD
                </button>
              </div>
            </div>

            {sizingMode === 'shares' ? (
              <div>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={orderQty}
                  onChange={(e) => setOrderQty(e.target.value)}
                  placeholder="Number of shares..."
                  className="w-full rounded-xl border border-ink/10 bg-ink/[0.04] px-3 py-2 font-mono text-sm text-ink outline-none focus:border-cyan-500"
                />
                {/* Quick Share Buttons */}
                <div className="mt-1.5 flex gap-1">
                  {orderSide === 'buy' ? (
                    ['1', '5', '10', '25', '100'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setOrderQty(q)}
                        className="flex-1 rounded-lg border border-ink/10 bg-ink/[0.04] py-0.5 font-mono text-[10px] text-ink/70 hover:bg-ink/[0.07]"
                      >
                        +{q}
                      </button>
                    ))
                  ) : (
                    [
                      { label: '25%', frac: 0.25 },
                      { label: '50%', frac: 0.5 },
                      { label: '75%', frac: 0.75 },
                      { label: '100%', frac: 1.0 },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => setOrderQty(String(Math.max(1, Math.floor(currentHeldQty * btn.frac))))}
                        className="flex-1 rounded-lg border border-ink/10 bg-ink/[0.04] py-0.5 font-mono text-[10px] text-ink/70 hover:bg-ink/[0.07]"
                      >
                        {btn.label}
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <span className="absolute left-3 top-2 font-mono text-sm text-ink/55">$</span>
                  <input
                    type="number"
                    min="1"
                    step="50"
                    value={orderNotional}
                    onChange={(e) => setOrderNotional(e.target.value)}
                    placeholder="Dollar amount..."
                    className="w-full rounded-xl border border-ink/10 bg-ink/[0.04] pl-7 pr-3 py-2 font-mono text-sm text-ink outline-none focus:border-cyan-500"
                  />
                </div>
                {/* Quick % of Buying Power buttons */}
                <div className="mt-1.5 flex gap-1">
                  {[
                    { label: '10%', frac: 0.1 },
                    { label: '25%', frac: 0.25 },
                    { label: '50%', frac: 0.5 },
                    { label: '100%', frac: 1.0 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => setOrderNotional(String(Math.floor(effectiveBuyingPower * btn.frac)))}
                      className="flex-1 rounded-lg border border-ink/10 bg-ink/[0.04] py-0.5 font-mono text-[10px] text-ink/70 hover:bg-ink/[0.07]"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Limit Price Input */}
          {(orderType === 'limit' || orderType === 'stop_limit') && (
            <div className="mb-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink/55">
                <span>Limit Price (USD)</span>
                <span className="text-[10px] text-ink/45">Execution boundary</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={limitPrice}
                  onChange={(e) => setLimitPrice(e.target.value)}
                  className="w-full rounded-xl border border-ink/10 bg-ink/[0.04] px-3 py-1.5 font-mono text-sm text-ink outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setLimitPrice(currentSymbolPrice.toFixed(2))}
                  className="shrink-0 rounded-xl border border-ink/10 bg-ink/[0.04] px-2.5 py-1.5 font-mono text-[10px] text-accent hover:bg-ink/[0.07]"
                  title="Snap to current price"
                >
                  Snap
                </button>
              </div>
            </div>
          )}

          {/* Stop Trigger Price Input */}
          {(orderType === 'stop' || orderType === 'stop_limit') && (
            <div className="mb-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink/55">
                <span>Stop Trigger Price (USD)</span>
                <span className="text-[10px] text-loss">Loss / Trigger limit</span>
              </div>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={stopPrice}
                onChange={(e) => setStopPrice(e.target.value)}
                className="w-full rounded-xl border border-ink/10 bg-ink/[0.04] px-3 py-1.5 font-mono text-sm text-ink outline-none focus:border-cyan-500"
              />
            </div>
          )}

          {/* Institutional Order Analytics & Impact Breakdown */}
          <div className="mb-4 space-y-1.5 rounded-xl border border-ink/10 bg-ink/[0.02] p-3 font-mono text-xs">
            <div className="flex justify-between text-ink/55">
              <span>Shares to Trade:</span>
              <span className="font-bold text-ink">{effectiveShares} sh</span>
            </div>
            <div className="flex justify-between text-ink/55">
              <span>Est. Execution Price:</span>
              <span className="text-ink">
                ${orderPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                {orderType === 'market' && <span className="ml-1 text-[10px] text-ink/45">(+{slippageBps} bps slip)</span>}
              </span>
            </div>
            <div className="flex justify-between text-ink/55">
              <span>Slippage &amp; Impact Cost:</span>
              <span className="text-ink/80">
                {formatCurrency((estimatedOrderTotal * slippageBps) / 10000)} ({slippageBps} bps)
              </span>
            </div>
            <div className="flex justify-between text-ink/55">
              <span>Broker &amp; Regulatory Charges:</span>
              <span className="text-profit">
                {selectedSymbol.endsWith('.NS') || selectedSymbol.endsWith('.BO')
                  ? `${formatCurrency(estimatedOrderTotal * 0.0011)} (STT + Exch)`
                  : `$0.00 Comm Â· ${formatCurrency(Math.min(8.3, effectiveShares * 0.000166))} TAF`}
              </span>
            </div>
            <div className="flex justify-between text-ink/55">
              <span>Time &amp; Routing:</span>
              <span className="text-ink/75">{timeInForce.toUpperCase()} Â· ~15ms engine</span>
            </div>
            <div className="flex justify-between text-ink/55">
              <span>Est. Book Alpha / Beta:</span>
              <span className="text-ink/75">Î± +1.4% Â· Î² 1.04</span>
            </div>
            <div className="flex justify-between text-ink/55">
              <span>Current Position:</span>
              <span className="text-ink/70">
                {currentHeldQty} sh â†’ <span className="text-ink font-semibold">{postTradeQty} sh</span>
              </span>
            </div>
            <div className="flex justify-between border-t border-ink/10 pt-1.5 font-semibold">
              <span className="text-ink/80">Estimated Total:</span>
              <span className="text-ink font-bold">
                ${estimatedOrderTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between text-[11px] text-ink/45">
              <span>Post-Trade Buying Power:</span>
              <span className="text-ink/55">{formatCurrency(postTradeBuyingPower)}</span>
            </div>
          </div>

          {/* Penny Stock / Illiquidity Warning */}
          {(() => {
            const penny = orderPrice > 0 ? isPennyStock({ symbol: selectedSymbol, price: orderPrice }) : { isPenny: false, reason: null };
            return penny.isPenny ? (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200"
              >
                <strong className="font-semibold">Penny Stock Warning:</strong> {penny.reason}
              </div>
            ) : null;
          })()}

          {/* Quick-Execute Checkbox */}
          <label className="mb-3 flex cursor-pointer items-center gap-2 text-[11px] text-ink/55">
            <input
              type="checkbox"
              checked={quickExecute}
              onChange={(e) => setQuickExecute(e.target.checked)}
              className="rounded border-ink/10 bg-ink/[0.04] text-cyan-500 focus:ring-0"
            />
            <span>Instant 1-Click Fill (skip confirmation modal)</span>
          </label>

          {/* Place Order Button */}
          <RiskDisclaimerBanner id="paper_trading" className="mb-3" />
          <button
            type="button"
            onClick={() => {
              if (quickExecute) {
                handleOrderSubmit();
              } else {
                setConfirmModalOpen(true);
              }
            }}
            disabled={
              submittingOrder ||
              estimatedOrderTotal <= 0 ||
              Boolean(killSwitchActive && (orderSide === 'buy' ? currentHeldQty >= 0 : currentHeldQty <= 0))
            }
            className={cn(
              'w-full rounded-xl py-3 text-xs font-bold uppercase tracking-wider transition shadow-lg disabled:opacity-50',
              orderSide === 'buy'
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-emerald-500/20'
                : 'bg-rose-500 text-white hover:bg-rose-400 shadow-rose-500/20'
            )}
          >
            {submittingOrder ? (
              <span className="flex items-center justify-center gap-1.5">
                <Spinner className="h-3.5 w-3.5 text-current" />
                Executing Order...
              </span>
            ) : killSwitchActive && (orderSide === 'buy' ? currentHeldQty >= 0 : currentHeldQty <= 0) ? (
              'Orders Halted by Kill Switch'
            ) : (
              `${orderSide.toUpperCase()} ${effectiveShares} ${selectedSymbol} Â· $${estimatedOrderTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            )}
          </button>
        </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmModalOpen && (
        <div role="dialog" aria-modal="true" aria-label="Confirm Paper Order" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-ink/10 bg-panel p-6 text-ink shadow-2xl">
            <h3 className="text-lg font-bold">Confirm Paper Order</h3>
            <p className="mt-1 text-xs text-ink/55">
              {isSandbox
                ? 'This order will execute immediately in your Spectra Paper Trading book.'
                : 'This order will be submitted directly to your Alpaca paper trading account.'}
            </p>

            <div className="my-4 rounded-xl border border-ink/10 bg-ink/[0.04] p-4 text-xs space-y-2 font-mono">
              <div className="flex justify-between">
                <span className="text-ink/55">Symbol:</span>
                <span className="font-bold text-ink">{selectedSymbol}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55">Action:</span>
                <span className={orderSide === 'buy' ? 'text-profit font-bold' : 'text-loss font-bold'}>
                  {orderSide.toUpperCase()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55">Quantity:</span>
                <span className="text-ink">{effectiveShares} shares</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55">Order Type:</span>
                <span className="text-ink">{orderType.toUpperCase()} ({timeInForce.toUpperCase()})</span>
              </div>
              {(orderType === 'limit' || orderType === 'stop_limit') && (
                <div className="flex justify-between">
                  <span className="text-ink/55">Limit Price:</span>
                  <span className="text-ink">{formatCurrency(parseFloat(limitPrice))}</span>
                </div>
              )}
              {(orderType === 'stop' || orderType === 'stop_limit') && (
                <div className="flex justify-between">
                  <span className="text-ink/55">Stop Trigger:</span>
                  <span className="text-ink">{formatCurrency(parseFloat(stopPrice))}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-ink/10 pt-2 font-semibold text-sm">
                <span className="text-ink/70">Estimated Total:</span>
                <span className="text-ink font-semibold">
                  ${estimatedOrderTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="rounded-xl border border-ink/10 bg-ink/[0.04] px-4 py-2 text-xs font-semibold text-ink/70 hover:bg-ink/[0.07]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleOrderSubmit}
                disabled={submittingOrder}
                className={cn(
                  'rounded-xl px-4 py-2 text-xs font-bold text-slate-950 transition',
                  orderSide === 'buy' ? 'bg-emerald-400 hover:bg-emerald-300' : 'bg-rose-500 text-white hover:bg-rose-400'
                )}
              >
                {isSandbox ? 'Execute in Sandbox' : 'Submit to Alpaca'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connect Alpaca Modal */}
      {connectModalOpen && (
        <div role="dialog" aria-modal="true" aria-label="Connect Alpaca Paper Account" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-ink/10 bg-panel p-6 text-ink shadow-2xl">
            <button
              type="button"
              onClick={() => setConnectModalOpen(false)}
              className="absolute right-4 top-4 rounded p-1 text-ink/55 hover:text-ink"
              aria-label="Close connect modal"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-accent border border-cyan-500/20">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold">Connect Alpaca Paper Trading</h3>
                <p className="text-xs text-ink/55">Workspace AES-256 encrypted credential storage</p>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-xs leading-relaxed text-ink/70">
              <span className="font-semibold text-accent">Paper Trading Keys Required:</span> Generate your keys in the{' '}
              <a
                href="https://app.alpaca.markets/paper/dashboard/overview"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-accent font-medium"
              >
                Alpaca Paper Dashboard
              </a>
              . Key IDs usually start with <code className="font-mono font-bold text-accent">PK</code>. Live keys (<code className="font-mono text-loss">AK...</code>) cannot be used in paper mode.
            </div>

            {connectError && (
              <div className="mt-4">
                <ErrorNote>{connectError}</ErrorNote>
              </div>
            )}

            <form onSubmit={handleConnect} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-ink/55">
                  Alpaca API Key ID
                </label>
                <input
                  type="text"
                  required
                  value={inputKeyId}
                  onChange={(e) => setInputKeyId(e.target.value)}
                  placeholder="e.g. PK0123456789ABCDEF"
                  className="mt-1.5 w-full rounded-xl border border-ink/20 bg-panel px-4 py-2.5 font-mono text-sm text-ink placeholder:text-ink/40 outline-none transition focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-ink/55">
                  Alpaca Secret Key
                </label>
                <div className="relative mt-1.5">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    required
                    value={inputSecretKey}
                    onChange={(e) => setInputSecretKey(e.target.value)}
                    placeholder="Your 40-character Alpaca paper secret key"
                    className="w-full rounded-xl border border-ink/20 bg-panel px-4 py-2.5 pr-10 font-mono text-sm text-ink placeholder:text-ink/40 outline-none transition focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(!showSecret)}
                    className="absolute right-3 top-2.5 text-ink/55 hover:text-ink"
                  >
                    {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(false)}
                  className="rounded-xl border border-ink/10 bg-ink/[0.04] px-4 py-2 text-xs font-semibold text-ink/70 hover:bg-ink/[0.07]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={connecting}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 px-5 py-2 text-xs font-bold text-slate-950 shadow-md shadow-cyan-500/20 hover:brightness-110 disabled:opacity-50"
                >
                  {connecting ? <Spinner className="h-3.5 w-3.5 text-slate-950" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                  <span>Connect Credentials</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>

      {/* BOTTOM PANEL: Positions, Open Orders, Order History, Performance */}
      <div data-tour="paper-positions" className="rounded-2xl border border-ink/10 bg-panel p-4 text-ink">
        {/* Tab Headers */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setBottomTab('positions'); setBottomCompressed(false); }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                bottomTab === 'positions'
                  ? 'bg-cyan-500/20 text-accent border border-cyan-500/30'
                  : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink'
              )}
            >
              Current Positions ({effectivePositions.length})
            </button>
            <button
              type="button"
              onClick={() => { setBottomTab('open-orders'); setBottomCompressed(false); }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                bottomTab === 'open-orders'
                  ? 'bg-cyan-500/20 text-accent border border-cyan-500/30'
                  : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink'
              )}
            >
              Open Orders ({openOrders.length})
            </button>
            <button
              type="button"
              onClick={() => { setBottomTab('history'); setBottomCompressed(false); }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                bottomTab === 'history'
                  ? 'bg-cyan-500/20 text-accent border border-cyan-500/30'
                  : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink'
              )}
            >
              Order History ({effectiveOrders.length})
            </button>
            <button
              type="button"
              onClick={() => { setBottomTab('performance'); setBottomCompressed(false); }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                bottomTab === 'performance'
                  ? 'bg-cyan-500/20 text-accent border border-cyan-500/30'
                  : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink'
              )}
            >
              Portfolio Metrics
            </button>
            <button
              type="button"
              onClick={() => { setBottomTab('gap'); setBottomCompressed(false); }}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                bottomTab === 'gap'
                  ? 'bg-cyan-500/20 text-accent border border-cyan-500/30'
                  : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink'
              )}
            >
              Execution Gap
            </button>
          </div>
          <button
            type="button"
            onClick={() => setBottomCompressed((c) => !c)}
            className="flex items-center gap-1 rounded-lg border border-ink/10 bg-ink/[0.04] px-2.5 py-1 text-[11px] font-semibold text-ink/70 hover:bg-ink/[0.08] hover:text-ink transition"
          >
            {bottomCompressed ? (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>Expand</span>
              </>
            ) : (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>Compress</span>
              </>
            )}
          </button>
        </div>

        {bottomCompressed ? (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-ink/10 bg-ink/[0.02] px-3.5 py-2.5 text-xs text-ink/70">
            <span>
              <strong>{effectivePositions.length}</strong> active position{effectivePositions.length === 1 ? '' : 's'} Â·{' '}
              <strong>{openOrders.length}</strong> working order{openOrders.length === 1 ? '' : 's'} Â·{' '}
              <strong>{effectiveOrders.length}</strong> fills
            </span>
            <button
              type="button"
              onClick={() => setBottomCompressed(false)}
              className="text-xs font-semibold text-accent hover:underline"
            >
              Expand Panel â†’
            </button>
          </div>
        ) : (
          <>
        {/* Tab 1: Current Positions */}
        {bottomTab === 'positions' && (
          <div className="mt-4 overflow-x-auto">
            {effectivePositions.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink/45">
                No open positions in your {isSandbox ? 'Paper Sandbox' : 'Alpaca paper'} account.
              </div>
            ) : (
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/55">
                    <th className="py-2">Symbol</th>
                    <th className="py-2">Side</th>
                    <th className="py-2 text-right">Shares</th>
                    <th className="py-2 text-right">Avg Entry</th>
                    <th className="py-2 text-right">Current Price</th>
                    <th className="py-2 text-right">Market Value</th>
                    <th className="py-2 text-right">
                      <span className="inline-flex items-center gap-1">
                        Unrealized P&L <InfoTip metric="unrealized_pnl" className="text-ink/45" />
                      </span>
                    </th>
                    <th className="py-2 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {effectivePositions.map((pos) => {
                    const pl = parseFloat(pos.unrealized_pl || '0');
                    const plPct = parseFloat(pos.unrealized_plpc || '0') * 100;
                    return (
                      <tr key={pos.symbol} className="hover:bg-ink/[0.02]">
                        <td className="py-2.5 font-bold text-ink">{pos.symbol}</td>
                        <td className="py-2.5">
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase',
                              pos.side === 'long'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            )}
                          >
                            {pos.side}
                          </span>
                        </td>
                        <td className="py-2.5 text-right text-ink/80">{pos.qty}</td>
                        <td className="py-2.5 text-right text-ink/80">
                          {formatCurrency(parseFloat(pos.avg_entry_price))}
                        </td>
                        {(() => {
                          const livePx =
                            pos.symbol === selectedSymbol && currentSymbolPrice > 0
                              ? currentSymbolPrice
                              : parseFloat(pos.current_price);
                          const shares = parseFloat(pos.qty);
                          const avgEntry = parseFloat(pos.avg_entry_price);
                          const isLive = pos.symbol === selectedSymbol && currentSymbolPrice > 0;
                          const mv = isLive ? livePx * shares : parseFloat(pos.market_value);
                          const livePl = isLive
                            ? (livePx - avgEntry) * shares * (pos.side === 'short' ? -1 : 1)
                            : pl;
                          const livePlPct =
                            isLive && avgEntry > 0
                              ? ((livePx - avgEntry) / avgEntry) * 100 * (pos.side === 'short' ? -1 : 1)
                              : plPct;
                          return (
                            <>
                              <td className="py-2.5 text-right font-bold text-ink">
                                ${livePx.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-2.5 text-right text-ink/80">
                                ${mv.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td
                                className={cn(
                                  'py-2.5 text-right font-semibold',
                                  livePl >= 0 ? 'text-profit' : 'text-loss'
                                )}
                              >
                                {livePl >= 0 ? '+$' : '-$'}
                                {Math.abs(livePl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({livePlPct >= 0 ? '+' : ''}
                                {livePlPct.toFixed(2)}%)
                              </td>
                            </>
                          );
                        })()}
                        <td className="py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleClosePosition(pos)}
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
                          >
                            Close
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 2: Open Orders */}
        {bottomTab === 'open-orders' && (
          <div className="mt-4 overflow-x-auto">
            {openOrders.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink/45">
                No active open orders.
              </div>
            ) : (
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/55">
                    <th className="py-2">Time</th>
                    <th className="py-2">Symbol</th>
                    <th className="py-2">Side</th>
                    <th className="py-2">Type</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Filled</th>
                    <th className="py-2 text-right">Limit Price</th>
                    <th className="py-2">
                      <span className="inline-flex items-center gap-1">
                        Status <InfoTip metric="order_status" className="text-ink/45" />
                      </span>
                    </th>
                    <th className="py-2 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {openOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-ink/[0.02]">
                      <td className="py-2.5 text-ink/55">
                        {new Date(ord.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 font-bold text-ink">{ord.symbol}</td>
                      <td className="py-2.5">
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase',
                            ord.side === 'buy'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          )}
                        >
                          {ord.side}
                        </span>
                      </td>
                      <td className="py-2.5 uppercase text-ink/70">{ord.type}</td>
                      <td className="py-2.5 text-right text-ink/80">{ord.qty}</td>
                      <td className="py-2.5 text-right text-ink/55">{ord.filled_qty}</td>
                      <td className="py-2.5 text-right text-ink/80">
                        {ord.limit_price ? formatCurrency(parseFloat(ord.limit_price)) : '-'}
                      </td>
                      <td className="py-2.5">
                        <Badge tone="accent" className="text-[10px] uppercase">
                          {ord.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleCancelOrder(ord.id)}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/20"
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 3: Order History */}
        {bottomTab === 'history' && (
          <div className="mt-4 overflow-x-auto">
            {effectiveOrders.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink/45">
                No orders recorded yet.
              </div>
            ) : (
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/55">
                    <th className="py-2">Date / Time</th>
                    <th className="py-2">Symbol</th>
                    <th className="py-2">Side</th>
                    <th className="py-2">Type</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 pr-4 text-right">Avg Fill Price</th>
                    <th className="py-2 pl-6">
                      <span className="inline-flex items-center gap-1">
                        Status <InfoTip metric="order_status" className="text-ink/45" />
                      </span>
                    </th>
                    <th className="py-2">Order ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {effectiveOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-ink/[0.02]">
                      <td className="py-2.5 text-ink/55">
                        {new Date(ord.created_at).toLocaleString(undefined, {
                          month: 'numeric',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 font-bold text-ink">{ord.symbol}</td>
                      <td className="py-2.5">
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase',
                            ord.side === 'buy'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          )}
                        >
                          {ord.side}
                        </span>
                      </td>
                      <td className="py-2.5 uppercase text-ink/70">{ord.type}</td>
                      <td className="py-2.5 text-right text-ink/80">
                        {ord.filled_qty}/{ord.qty}
                      </td>
                      <td className="py-2.5 text-right text-ink/80">
                        {ord.filled_avg_price ? formatCurrency(parseFloat(ord.filled_avg_price)) : '-'}
                      </td>
                      <td className="py-2.5">
                        <Badge
                          tone={
                            ord.status === 'filled'
                              ? 'profit'
                              : ord.status === 'canceled'
                              ? 'neutral'
                              : ord.status === 'rejected'
                              ? 'loss'
                              : 'accent'
                          }
                          className="text-[10px] uppercase"
                        >
                          {ord.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-ink/45">
                        {ord.id.slice(0, 8)}â€¦
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 4: Performance & Account Metrics */}
        {bottomTab === 'performance' && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-3 space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">
                Balances & Equity
              </span>
              <div className="flex justify-between">
                <span className="text-ink/55"><MetricLabel metric="total_equity">Portfolio Value</MetricLabel>:</span>
                <span className="font-mono text-ink">{formatCurrency(effectiveEquity)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55"><MetricLabel metric="cash_balance">Cash Balance</MetricLabel>:</span>
                <span className="font-mono text-ink">{formatCurrency(effectiveCash)}</span>
              </div>
              <div className="flex justify-between">
                <MetricLabel metric="last_equity" className="text-ink/55">Last Equity:</MetricLabel>
                <span className="font-mono text-ink">
                  {account?.last_equity ? formatCurrency(parseFloat(account.last_equity)) : formatCurrency(effectiveEquity)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-3 space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">
                Margin & Buying Power
              </span>
              <div className="flex justify-between">
                <span className="inline-flex items-center gap-1 text-ink/55">Buying Power: <InfoTip metric="buying_power" className="text-ink/45" /></span>
                <span className="font-mono text-ink">
                  {formatCurrency(effectiveBuyingPower)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55">Daytrading Power:</span>
                <span className="font-mono text-ink">
                  {account?.daytrading_buying_power
                    ? formatCurrency(parseFloat(account.daytrading_buying_power))
                    : formatCurrency(effectiveBuyingPower * 2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55">Maintenance Margin:</span>
                <span className="font-mono text-ink">
                  {account?.maintenance_margin
                    ? formatCurrency(parseFloat(account.maintenance_margin))
                    : '$0.00'}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-3 space-y-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">
                Regulatory & Trading Stats
              </span>
              <div className="flex justify-between">
                <span className="text-ink/55">Pattern Day Trader:</span>
                <span className="font-mono text-ink">
                  {account?.pattern_day_trader ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="flex justify-between">
                <MetricLabel metric="daytrade_count" className="text-ink/55">Daytrade Count:</MetricLabel>
                <span className="font-mono text-ink">{account?.daytrade_count ?? 0} / 3</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink/55">Account Currency:</span>
                <span className="font-mono text-ink">{account?.currency || 'USD'}</span>
              </div>
            </div>
          </div>
        )}

        {/* Tab 5: Backtest-to-Paper Gap Analysis (M10) */}
        {bottomTab === 'gap' && (
          <div className="mt-4">
            <BacktestToPaperGap readOnly />
            <div className="mt-5">
              <PaperReportPanel />
            </div>
          </div>
        )}
          </>
        )}
      </div>
        </>
      )}
    </div>
  );
}
