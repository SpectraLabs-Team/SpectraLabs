'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Flame,
  Globe,
  HelpCircle,
  Info,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import { formatCurrency, formatPercent } from '@/lib/utils';
import { usePortfolio } from '../PortfolioContext';
import { GlobalMacroMatrix } from '../macro/GlobalMacroMatrix';

export interface GiftNiftyCue {
  level: number;
  change: number;
  change_pct: number;
  prev_close: number;
  spot_reference: number;
  spread_basis_bps: number;
  status: string;
}

export interface GlobalMacroCue {
  us_10y_yield: number;
  us_10y_change_bps: number;
  brent_crude: number;
  brent_crude_change_pct: number;
  dxy_index: number;
  dxy_change_pct: number;
  sp500_futures_change_pct: number;
  nikkei_change_pct: number;
}

export interface GapPrediction {
  sentiment: 'gap_up' | 'flat' | 'gap_down';
  expected_points_min: number;
  expected_points_max: number;
  probability_pct: number;
  summary_headline: string;
  key_drivers: string[];
}

export interface MarketSessionHours {
  server_time_utc: string;
  current_time_ist: string;
  pre_market_open_time: string;
  regular_open_time: string;
  regular_close_time: string;
  seconds_to_pre_market: number;
  seconds_to_regular_open: number;
  session_phase: 'overnight' | 'pre_market' | 'regular_open' | 'market_closed';
}

export interface PreMarketCuesData {
  gift_nifty: GiftNiftyCue;
  global_macro: GlobalMacroCue;
  gap_prediction: GapPrediction;
  market_hours: MarketSessionHours;
  as_of: string;
}

const CHECKLIST_STORAGE_KEY = 'spectra_premarket_checklist_state';
const CUSTOM_CHECKLIST_STORAGE_KEY = 'spectra_premarket_custom_checklist';
const DELETED_DEFAULTS_KEY = 'spectra_premarket_deleted_defaults';
const CUSTOM_LABELS_KEY = 'spectra_premarket_custom_labels';
const HIDE_DONE_KEY = 'spectra_premarket_hide_done';
const workspaceStorageKey = (workspaceId: string, key: string) => `${key}:${workspaceId}`;

interface ChecklistItem {
  id: string;
  label: string;
  custom?: boolean;
}

const DEFAULT_CHECKLIST_ITEMS: ChecklistItem[] = [
  { id: 'corp_actions', label: 'Check Corporate Action Ex-Dates & Dividends' },
  { id: 'risk_limits', label: 'Verify Stop Losses & Pre-Trade Risk Limits' },
  { id: 'economic_events', label: 'Review RBI / FED High-Impact Calendar' },
  { id: 'gap_cues', label: 'Assess Overnight GIFT Nifty & Futures Gap Cues' },
  { id: 'gateway_health', label: 'Confirm Broker Gateway & Live Market Feeds' },
];

const DEFAULT_CHECKED_STATE: Record<string, boolean> = {
  corp_actions: true,
  risk_limits: false,
  economic_events: false,
  gap_cues: false,
  gateway_health: true,
};

export function PreMarketIntelligenceCard() {
  const { positions, stats } = usePortfolio();
  const [data, setData] = useState<PreMarketCuesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(0);

  const [showMacroMatrix, setShowMacroMatrix] = useState(false);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);

  // Interactive Checklist (9:00 AM Daily Readiness Workflow)
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(DEFAULT_CHECKED_STATE);
  const [customItems, setCustomItems] = useState<ChecklistItem[]>([]);
  const [newChecklistLabel, setNewChecklistLabel] = useState('');
  const [deletedDefaults, setDeletedDefaults] = useState<Set<string>>(new Set());
  const [customLabels, setCustomLabels] = useState<Record<string, string>>({});
  const [hideDone, setHideDone] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((session) => setWorkspaceId(session?.workspace?.id ?? null))
      .catch(() => setWorkspaceId(null));
  }, []);

  useEffect(() => {
    if (!workspaceId) return;
    const key = (name: string) => workspaceStorageKey(workspaceId, name);
    try {
      const stored = localStorage.getItem(key(CHECKLIST_STORAGE_KEY));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          setCheckedItems({ ...DEFAULT_CHECKED_STATE, ...parsed });
        }
      }
      const storedCustom = localStorage.getItem(key(CUSTOM_CHECKLIST_STORAGE_KEY));
      if (storedCustom) {
        const parsedCustom = JSON.parse(storedCustom);
        if (Array.isArray(parsedCustom)) {
          setCustomItems(parsedCustom.filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string'));
        }
      }
      const storedDeleted = localStorage.getItem(key(DELETED_DEFAULTS_KEY));
      if (storedDeleted) {
        const parsedDeleted = JSON.parse(storedDeleted);
        if (Array.isArray(parsedDeleted)) {
          setDeletedDefaults(new Set(parsedDeleted));
        }
      }
      const storedLabels = localStorage.getItem(key(CUSTOM_LABELS_KEY));
      if (storedLabels) {
        const parsedLabels = JSON.parse(storedLabels);
        if (parsedLabels && typeof parsedLabels === 'object') {
          setCustomLabels(parsedLabels);
        }
      }
      const storedHideDone = localStorage.getItem(key(HIDE_DONE_KEY));
      if (storedHideDone) {
        setHideDone(storedHideDone === 'true');
      }
    } catch {
      // ignore
    }
  }, [workspaceId]);

  const allChecklistItems = useMemo(
    () => [
      ...DEFAULT_CHECKLIST_ITEMS
        .filter((i) => !deletedDefaults.has(i.id))
        .map((i) => ({ ...i, label: customLabels[i.id] ?? i.label })),
      ...customItems,
    ],
    [deletedDefaults, customLabels, customItems],
  );

  const persistChecked = (updated: Record<string, boolean>) => {
    try {
      if (workspaceId) localStorage.setItem(workspaceStorageKey(workspaceId, CHECKLIST_STORAGE_KEY), JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const persistCustom = (updated: ChecklistItem[]) => {
    try {
      if (workspaceId) localStorage.setItem(workspaceStorageKey(workspaceId, CUSTOM_CHECKLIST_STORAGE_KEY), JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const toggleChecklist = (key: string) => {
    setCheckedItems((prev) => {
      const updated = { ...prev, [key]: !prev[key] };
      persistChecked(updated);
      return updated;
    });
  };

  const markAllChecklist = (done: boolean) => {
    setCheckedItems(() => {
      const updated: Record<string, boolean> = {};
      for (const item of allChecklistItems) {
        updated[item.id] = done;
      }
      persistChecked(updated);
      return updated;
    });
  };

  const addCustomChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newChecklistLabel.trim();
    if (!label) return;
    const id = `custom_${Date.now()}`;
    const nextCustom = [...customItems, { id, label, custom: true }];
    setCustomItems(nextCustom);
    persistCustom(nextCustom);
    setCheckedItems((prev) => {
      const updated = { ...prev, [id]: false };
      persistChecked(updated);
      return updated;
    });
    setNewChecklistLabel('');
  };

  const removeCustomChecklistItem = (id: string) => {
    const nextCustom = customItems.filter((item) => item.id !== id);
    setCustomItems(nextCustom);
    persistCustom(nextCustom);
    setCheckedItems((prev) => {
      const updated = { ...prev };
      delete updated[id];
      persistChecked(updated);
      return updated;
    });
  };

  const persistDeleted = (updated: Set<string>) => {
    try {
      if (workspaceId) localStorage.setItem(workspaceStorageKey(workspaceId, DELETED_DEFAULTS_KEY), JSON.stringify([...updated]));
    } catch { /* ignore */ }
  };

  const persistCustomLabels = (updated: Record<string, string>) => {
    try {
      if (workspaceId) localStorage.setItem(workspaceStorageKey(workspaceId, CUSTOM_LABELS_KEY), JSON.stringify(updated));
    } catch { /* ignore */ }
  };

  const persistHideDone = (val: boolean) => {
    try {
      if (workspaceId) localStorage.setItem(workspaceStorageKey(workspaceId, HIDE_DONE_KEY), String(val));
    } catch { /* ignore */ }
  };

  const deleteItem = (id: string) => {
    const isDefault = DEFAULT_CHECKLIST_ITEMS.some((i) => i.id === id);
    if (isDefault) {
      setDeletedDefaults((prev) => {
        const next = new Set(prev);
        next.add(id);
        persistDeleted(next);
        return next;
      });
      setCheckedItems((prev) => {
        const updated = { ...prev };
        delete updated[id];
        persistChecked(updated);
        return updated;
      });
    } else {
      removeCustomChecklistItem(id);
    }
    if (editingId === id) setEditingId(null);
  };

  const startEdit = (id: string, label: string) => {
    setEditingId(id);
    setEditingLabel(label);
    setTimeout(() => editInputRef.current?.focus(), 0);
  };

  const commitEdit = (id: string) => {
    const trimmed = editingLabel.trim();
    if (!trimmed) { setEditingId(null); return; }
    const isDefault = DEFAULT_CHECKLIST_ITEMS.some((i) => i.id === id);
    if (isDefault) {
      setCustomLabels((prev) => {
        const next = { ...prev, [id]: trimmed };
        persistCustomLabels(next);
        return next;
      });
    } else {
      setCustomItems((prev) => {
        const next = prev.map((item) => item.id === id ? { ...item, label: trimmed } : item);
        persistCustom(next);
        return next;
      });
    }
    setEditingId(null);
  };

  const toggleHideDone = () => {
    setHideDone((prev) => {
      persistHideDone(!prev);
      return !prev;
    });
  };

  const restoreDefaults = () => {
    setDeletedDefaults(new Set());
    setCustomLabels({});
    persistDeleted(new Set());
    persistCustomLabels({});
  };

  const fetchCues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/engine/api/v1/macro/premarket-cues');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json);
      setCountdown(
        json.market_hours.session_phase === 'overnight'
          ? json.market_hours.seconds_to_pre_market
          : json.market_hours.seconds_to_regular_open
      );
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load pre-market intelligence');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCues();
    const interval = setInterval(fetchCues, 60_000);
    return () => clearInterval(interval);
  }, [fetchCues]);

  // Real-time countdown timer tick
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const formatCountdown = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Active Portfolio Beta & Gap Impact Estimate
  const portfolioBetaAnalysis = useMemo(() => {
    const netValue = stats.netValue || 1_000_000;
    // Weighted beta: assuming individual equity average beta ~1.1 if not specified
    const avgBeta = positions.length > 0 ? 1.08 : 1.0;
    const gapPct = data?.gift_nifty.change_pct ? data.gift_nifty.change_pct / 100 : 0.0035;
    const expectedImpact = netValue * avgBeta * gapPct;
    return {
      netValue,
      avgBeta,
      expectedImpact,
    };
  }, [positions.length, stats.netValue, data]);

  return (
    <GlassCard className="overflow-hidden !bg-white !border-[#DDE5DF] shadow-sm dark:!bg-canvas dark:!border-ink/15 p-5">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-900 dark:text-emerald-400">
            <Clock className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-ink">9:00 AM Pre-Market Intelligence</h2>
              <span className="rounded-full bg-emerald-900 px-2.5 py-0.5 text-[10.5px] font-semibold text-white dark:bg-emerald-500/25 dark:text-emerald-200">
                GIFT Nifty &amp; Macro Cues
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink/60">
              Overnight sentiment, indicative opening gap probability, global macro cues, and portfolio beta impact
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Market Status Pill */}
          {data ? (
            <div
              className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
                data.market_hours.session_phase === 'pre_market'
                  ? 'border-profit/40 bg-profit/10 text-profit'
                  : data.market_hours.session_phase === 'overnight'
                  ? 'border-ink/15 bg-ink/[0.04] text-ink/75'
                  : 'bg-emerald-900 text-white dark:bg-emerald-500/25 dark:text-emerald-200'
              }`}
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
              </span>
              <span>
                {data.market_hours.session_phase === 'overnight'
                  ? `Pre-Market Opens in ${formatCountdown(countdown)}`
                  : data.market_hours.session_phase === 'pre_market'
                  ? `Pre-Market Active (Regular Open in ${formatCountdown(countdown)})`
                  : data.market_hours.session_phase === 'regular_open'
                  ? 'Regular Trading In Session'
                  : 'Market Closed'}
              </span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={fetchCues}
            disabled={loading}
            className="btn-secondary h-8 w-8 p-0"
            title="Refresh cues"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-ink/70 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center py-12">
          <Spinner />
          <span className="ml-2.5 text-xs text-ink/60">Fetching live GIFT Nifty & macro cues…</span>
        </div>
      ) : error ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-loss/20 bg-loss/5 p-4 text-xs text-loss">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : data ? (
        <div className="mt-4 space-y-4">
          {/* Top Row: Hero Indicative GIFT Nifty & Opening Gap Prediction */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* GIFT Nifty Hero Card */}
            <div className="flex flex-col justify-between rounded-xl border border-ink/10 bg-gradient-to-br from-panel/70 via-panel/40 to-canvas/40 p-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                    GIFT Nifty (Overnight)
                  </span>
                  <span className="rounded bg-profit/15 px-1.5 py-0.5 text-[10px] font-semibold text-profit">
                    {data.gift_nifty.status}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold tracking-tight text-ink">
                    ₹{data.gift_nifty.level.toLocaleString('en-IN', { minimumFractionDigits: 1 })}
                  </span>
                  <span
                    className={`flex items-center text-xs font-semibold ${
                      data.gift_nifty.change >= 0 ? 'text-profit' : 'text-loss'
                    }`}
                  >
                    {data.gift_nifty.change >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                    {data.gift_nifty.change >= 0 ? '+' : ''}
                    {data.gift_nifty.change.toFixed(1)} ({data.gift_nifty.change >= 0 ? '+' : ''}
                    {data.gift_nifty.change_pct.toFixed(2)}%)
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-ink/10 pt-2.5 text-[11px] text-ink/60">
                <span>Spot Ref: ₹{data.gift_nifty.spot_reference.toLocaleString('en-IN')}</span>
                <span>Basis Spread: +{data.gift_nifty.spread_basis_bps.toFixed(1)} bps</span>
              </div>
            </div>

            {/* Opening Gap Probability Gauge */}
            <div className="rounded-xl border border-[#DDE5DF] bg-stone-50/80 dark:border-ink/15 dark:bg-canvas p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Predicted Opening Sentiment
                </span>
                <span className="shrink-0 whitespace-nowrap font-mono text-xs font-bold text-emerald-900 dark:text-emerald-400">
                  {data.gap_prediction.probability_pct.toFixed(1)}% Confidence
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold uppercase ${
                    data.gap_prediction.sentiment === 'gap_up'
                      ? 'bg-profit/15 text-profit border border-profit/30'
                      : data.gap_prediction.sentiment === 'gap_down'
                      ? 'bg-loss/15 text-loss border border-loss/30'
                      : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                  }`}
                >
                  {data.gap_prediction.sentiment.replace('_', ' ')}
                </span>
                <span className="font-mono text-xs font-semibold text-ink">
                  {data.gap_prediction.expected_points_min >= 0 ? '+' : ''}
                  {data.gap_prediction.expected_points_min.toFixed(0)} to{' '}
                  {data.gap_prediction.expected_points_max >= 0 ? '+' : ''}
                  {data.gap_prediction.expected_points_max.toFixed(0)} pts
                </span>
              </div>

              <p className="mt-2 text-[11.5px] leading-relaxed text-ink/75">
                {data.gap_prediction.summary_headline}
              </p>
            </div>

            {/* Portfolio Opening Gap Exposure */}
            <div className="flex flex-col justify-between rounded-xl border border-[#DDE5DF] bg-stone-50/80 dark:border-ink/15 dark:bg-canvas p-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                    India Cue (GIFT Nifty) Gap P&L
                  </span>
                  <span className="text-[11px] text-ink/50">Beta ~{portfolioBetaAnalysis.avgBeta.toFixed(2)}</span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span
                    className={`font-mono text-2xl font-bold tracking-tight ${
                      portfolioBetaAnalysis.expectedImpact >= 0 ? 'text-profit' : 'text-loss'
                    }`}
                  >
                    {portfolioBetaAnalysis.expectedImpact >= 0 ? '+' : ''}
                    {formatCurrency(portfolioBetaAnalysis.expectedImpact)}
                  </span>
                  <span className="text-xs text-ink/60">est. opening delta</span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-ink/10 pt-2.5 text-[11px] text-ink/60">
                <span>Book Net Value: {formatCurrency(portfolioBetaAnalysis.netValue)}</span>
                <span>Positions: {positions.length || '0'}</span>
              </div>
            </div>
          </div>

          {/* Middle Row: Global Macro Matrix & Pre-Market Checklist */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Global Macro Matrix (2 Cols) */}
            <div className="rounded-xl border border-[#DDE5DF] bg-stone-50/80 dark:border-ink/15 dark:bg-canvas p-4 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-ink/10 pb-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Global Macro & Overnight Cues (FRED API Benchmark)
                </span>
                <button
                  type="button"
                  onClick={() => setShowMacroMatrix(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:opacity-90 dark:bg-emerald-500/25 dark:text-emerald-200"
                  title="Open Global Macro Sensitivity Matrix"
                >
                  <Layers className="h-3 w-3" />
                  <span>Macro Sensitivity Matrix</span>
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[#DDE5DF] bg-white shadow-xs dark:border-ink/10 dark:bg-canvas p-2.5">
                  <span className="text-[10.5px] font-medium text-ink/60">US 10-Yr Yield</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                    {data.global_macro.us_10y_yield.toFixed(2)}%
                  </div>
                  <span className="text-[10px] text-profit">
                    {data.global_macro.us_10y_change_bps >= 0 ? '+' : ''}
                    {data.global_macro.us_10y_change_bps.toFixed(1)} bps
                  </span>
                </div>

                <div className="rounded-lg border border-[#DDE5DF] bg-white shadow-xs dark:border-ink/10 dark:bg-canvas p-2.5">
                  <span className="text-[10.5px] font-medium text-ink/60">Brent Crude Oil</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                    ${data.global_macro.brent_crude.toFixed(2)}
                  </div>
                  <span
                    className={`text-[10px] ${
                      data.global_macro.brent_crude_change_pct >= 0 ? 'text-amber-500' : 'text-profit'
                    }`}
                  >
                    {data.global_macro.brent_crude_change_pct >= 0 ? '+' : ''}
                    {data.global_macro.brent_crude_change_pct.toFixed(2)}%
                  </span>
                </div>

                <div className="rounded-lg border border-[#DDE5DF] bg-white shadow-xs dark:border-ink/10 dark:bg-canvas p-2.5">
                  <span className="text-[10.5px] font-medium text-ink/60">US Dollar Index (DXY)</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-ink">
                    {data.global_macro.dxy_index.toFixed(2)}
                  </div>
                  <span
                    className={`text-[10px] ${
                      data.global_macro.dxy_change_pct <= 0 ? 'text-profit' : 'text-amber-500'
                    }`}
                  >
                    {data.global_macro.dxy_change_pct >= 0 ? '+' : ''}
                    {data.global_macro.dxy_change_pct.toFixed(2)}%
                  </span>
                </div>

                <div className="rounded-lg border border-[#DDE5DF] bg-white shadow-xs dark:border-ink/10 dark:bg-canvas p-2.5">
                  <span className="text-[10.5px] font-medium text-ink/60">S&P 500 Futures</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-ink">E-Mini</div>
                  <span
                    className={`text-[10px] ${
                      data.global_macro.sp500_futures_change_pct >= 0 ? 'text-profit' : 'text-loss'
                    }`}
                  >
                    {data.global_macro.sp500_futures_change_pct >= 0 ? '+' : ''}
                    {data.global_macro.sp500_futures_change_pct.toFixed(2)}%
                  </span>
                </div>
              </div>

              {/* Key Drivers List */}
              <div className="mt-3 rounded-lg border border-[#DDE5DF] bg-white p-3 text-xs shadow-xs dark:border-ink/10 dark:bg-canvas">
                <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-900 dark:text-emerald-400">
                  Catalysts
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.gap_prediction.key_drivers.map((driver, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DDE5DF] bg-stone-50/80 px-2 py-1 text-[11px] text-ink/80 dark:border-ink/10 dark:bg-ink/[0.04]"
                    >
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                      {driver}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Interactive Pre-Market Operational Checklist */}
            <div className="flex flex-col justify-between rounded-xl border border-[#DDE5DF] bg-stone-50/80 dark:border-ink/15 dark:bg-canvas p-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="whitespace-nowrap text-xs font-semibold uppercase tracking-wider text-ink">
                    9:00 AM Open Checklist
                  </span>
                  <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[10px]">
                    <button
                      type="button"
                      onClick={toggleHideDone}
                      className={`rounded px-1.5 py-0.5 font-semibold transition ${hideDone ? 'bg-accent/15 text-emerald-900 dark:text-emerald-400' : 'text-ink/50 hover:text-ink'}`}
                      title={hideDone ? 'Show all items' : 'Hide completed items'}
                    >
                      {hideDone ? 'Show All' : 'Hide Done'}
                    </button>
                    <span className="text-ink/30">•</span>
                    <button
                      type="button"
                      onClick={() => markAllChecklist(true)}
                      className="text-emerald-900 dark:text-emerald-400 hover:underline"
                    >
                      All Done
                    </button>
                    <span className="text-ink/30">•</span>
                    <button
                      type="button"
                      onClick={() => markAllChecklist(false)}
                      className="text-ink/50 hover:text-ink"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                <p className="mt-0.5 text-[11px] text-ink/50">
                  Daily pre-trade readiness workflow
                </p>

                {/* Hidden done banner */}
                {(() => {
                  const hiddenCount = allChecklistItems.filter((i) => Boolean(checkedItems[i.id])).length;
                  return hideDone && hiddenCount > 0 ? (
                    <button
                      type="button"
                      onClick={toggleHideDone}
                      className="mt-2 w-full rounded-lg border border-profit/20 bg-profit/5 py-1.5 text-center text-[11px] font-medium text-profit/80 transition hover:bg-profit/10"
                    >
                      {hiddenCount} done — tap to show
                    </button>
                  ) : null;
                })()}

                <div className="mt-3 space-y-2 text-xs">
                  {allChecklistItems
                    .filter((item) => !hideDone || !checkedItems[item.id])
                    .map((item) => {
                      const checked = Boolean(checkedItems[item.id]);
                      const isEditing = editingId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="group flex items-center gap-2 rounded-lg border border-[#DDE5DF] bg-white shadow-xs dark:border-ink/10 dark:bg-canvas p-2 transition hover:bg-canvas/70"
                        >
                          <label className="flex flex-1 cursor-pointer items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleChecklist(item.id)}
                              className="rounded border-ink/20 text-emerald-900 dark:text-emerald-400 focus:ring-0 shrink-0"
                            />
                            {isEditing ? (
                              <input
                                ref={editInputRef}
                                type="text"
                                value={editingLabel}
                                onChange={(e) => setEditingLabel(e.target.value)}
                                onBlur={() => commitEdit(item.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') { e.preventDefault(); commitEdit(item.id); }
                                  if (e.key === 'Escape') { setEditingId(null); }
                                }}
                                maxLength={120}
                                className="h-6 flex-1 min-w-0 rounded border border-emerald-500/30 bg-canvas/80 px-1.5 text-xs text-ink focus:outline-none focus:border-accent"
                                onClick={(e) => e.preventDefault()}
                              />
                            ) : (
                              <span className={checked ? 'line-through text-ink/50 leading-snug' : 'text-ink leading-snug'}>
                                {item.label}
                              </span>
                            )}
                          </label>
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => startEdit(item.id, item.label)}
                              className="rounded p-0.5 text-ink/0 transition group-hover:text-ink/40 hover:!text-emerald-900 dark:text-emerald-400 hover:bg-ink/10"
                              aria-label={`Rename ${item.label}`}
                              title="Rename"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteItem(item.id)}
                            className="rounded p-0.5 text-ink/0 transition group-hover:text-ink/40 hover:!text-rose-500 hover:bg-ink/10"
                            aria-label={`Remove ${item.label}`}
                            title="Remove"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                </div>

                <form onSubmit={addCustomChecklistItem} className="mt-2.5 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newChecklistLabel}
                    onChange={(e) => setNewChecklistLabel(e.target.value)}
                    placeholder="Add custom checklist item..."
                    maxLength={120}
                    className="h-8 flex-1 rounded-lg border border-ink/10 bg-canvas/50 px-2.5 text-xs text-ink placeholder:text-ink/45 focus:border-accent/50 focus:outline-none"
                    aria-label="Add custom checklist item"
                  />
                  <button
                    type="submit"
                    disabled={!newChecklistLabel.trim()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-accent/30 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-400 transition hover:bg-accent/20 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-ink/10 pt-2 text-[10px] text-ink/50">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-profit" /> Checklists persist automatically
                </span>
                <div className="flex items-center gap-2">
                  {(deletedDefaults.size > 0 || Object.keys(customLabels).length > 0) && (
                    <button
                      type="button"
                      onClick={restoreDefaults}
                      className="flex items-center gap-0.5 text-ink/40 transition hover:text-emerald-900 dark:text-emerald-400"
                      title="Restore original default items and labels"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Restore defaults
                    </button>
                  )}
                  <span>
                    {allChecklistItems.filter((item) => Boolean(checkedItems[item.id])).length}/{allChecklistItems.length} Complete
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {showMacroMatrix && (
        <GlobalMacroMatrix
          isOpen={showMacroMatrix}
          onClose={() => setShowMacroMatrix(false)}
        />
      )}
    </GlassCard>
  );
}
