'use client';

import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import { RiskSourceNote } from './RiskSourceNote';
import { usePortfolio } from './PortfolioContext';
import { useState, useEffect, useCallback, useId, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ShieldAlert,
  ShieldCheck,
  Power,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Play,
  Layers,
  History,
  Activity,
  ArrowRight,
  TrendingDown,
  Info,
  Mail,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  getRiskLimits,
  upsertRiskLimits,
  getKillSwitches,
  setKillSwitch,
  preTradeCheck,
  listAuditDecisions,
  getRiskMetrics,
  getPositions,
  getExposureHistory,
  getRiskAlerts,
  dispatchRiskAlerts,
  replayDecision,
  type RiskLimits,
  type KillSwitch,
  type RiskDecision,
  type RiskMetricsSummary,
  type PreTradeResult,
  type PortfolioPositionView,
  type EquitySnapshotView,
  type RiskAlertView,
  type ReplayDecisionView,
} from '@/lib/riskCenter';
import { cn, formatCurrency } from '@/lib/utils';

export function RiskCenter() {
  const {
    positions: portfolioPositions,
    stats: portfolioStats,
    account: portfolioAccount,
  } = usePortfolio();
  const searchParams = useSearchParams();
  const sectionParam = searchParams.get('section');
  const [activeTab, setActiveTab] = useState<'overview' | 'simulator' | 'limits' | 'audit'>(() => {
    if (sectionParam === 'limits' || sectionParam === 'audit' || sectionParam === 'simulator' || sectionParam === 'overview') {
      return sectionParam;
    }
    return 'overview';
  });

  useEffect(() => {
    if (sectionParam === 'limits' || sectionParam === 'audit' || sectionParam === 'simulator' || sectionParam === 'overview') {
      setActiveTab(sectionParam);
    }
  }, [sectionParam]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Live Metrics & Status
  const [metrics, setMetrics] = useState<RiskMetricsSummary | null>(null);
  const [killSwitches, setKillSwitches] = useState<KillSwitch[]>([]);
  const [limits, setLimits] = useState<RiskLimits | null>(null);
  const [auditLogs, setAuditLogs] = useState<RiskDecision[]>([]);
  const [alerts, setAlerts] = useState<RiskAlertView[]>([]);
  const [exposureHistory, setExposureHistory] = useState<EquitySnapshotView[]>([]);
  const [positions, setPositions] = useState<PortfolioPositionView[]>([]);
  const [replayingIds, setReplayingIds] = useState<Record<string, boolean>>({});
  const [replayResults, setReplayResults] = useState<Record<string, ReplayDecisionView>>({});

  // Kill Switch Action Modal / Prompt
  const [killReason, setKillReason] = useState('Emergency risk halt triggered by operator.');
  const [killSubmitting, setKillSubmitting] = useState(false);

  // Limits Form State
  const [limitsForm, setLimitsForm] = useState({
    max_gross_exposure: 1_000_000,
    max_net_exposure: 500_000,
    max_position_size: 100_000,
    max_concentration_pct: 0.25,
    max_leverage: 3.0,
    max_drawdown_pct: 0.15,
    max_daily_loss: 25_000,
    max_var_pct: 0.05,
    size_reduction_enabled: true,
  });

  const usingActivePortfolio =
    (!metrics || metrics.gross_exposure <= 0) &&
    portfolioPositions.length > 0 &&
    portfolioStats.grossExposure > 0;

  const effectiveMetrics = useMemo<RiskMetricsSummary | null>(() => {
    if (!usingActivePortfolio) return metrics;
    const grossExposure = portfolioStats.grossExposure;
    const netExposure = portfolioStats.netValue;
    const grossLimit = metrics?.gross_exposure_limit ?? limitsForm.max_gross_exposure;
    const netLimit = metrics?.net_exposure_limit ?? limitsForm.max_net_exposure;
    const lev = portfolioAccount.grossLeverage;
    const levLimit = metrics?.leverage_limit ?? limitsForm.max_leverage;
    const equity = Math.max(1, portfolioAccount.equity);
    const varPct = (portfolioStats.modelVolatility / Math.sqrt(252)) * 2.326 * (grossExposure / equity);
    const varLimitPct = metrics?.var_limit_pct ?? limitsForm.max_var_pct;
    const drawdownPct = metrics?.drawdown_pct ?? 0;
    const drawdownLimitPct = metrics?.drawdown_limit_pct ?? limitsForm.max_drawdown_pct;
    const dailyLoss = metrics?.daily_loss ?? 0;
    const dailyLossLimit = metrics?.daily_loss_limit ?? limitsForm.max_daily_loss;

    return {
      ...(metrics ?? ({} as RiskMetricsSummary)),
      gross_exposure: grossExposure,
      gross_exposure_limit: grossLimit,
      gross_exposure_utilization_pct: (grossExposure / Math.max(1, grossLimit)) * 100,
      net_exposure: netExposure,
      net_exposure_limit: netLimit,
      net_exposure_utilization_pct: (Math.abs(netExposure) / Math.max(1, netLimit)) * 100,
      leverage: lev,
      leverage_limit: levLimit,
      leverage_utilization_pct: (lev / Math.max(0.01, levLimit)) * 100,
      drawdown_pct: drawdownPct,
      drawdown_limit_pct: drawdownLimitPct,
      drawdown_utilization_pct: (drawdownPct / Math.max(0.001, drawdownLimitPct)) * 100,
      daily_loss: dailyLoss,
      daily_loss_limit: dailyLossLimit,
      daily_loss_utilization_pct: (dailyLoss / Math.max(1, dailyLossLimit)) * 100,
      var_pct: varPct,
      var_limit_pct: varLimitPct,
      var_utilization_pct: (varPct / Math.max(0.001, varLimitPct)) * 100,
    };
  }, [
    usingActivePortfolio,
    metrics,
    portfolioStats,
    portfolioAccount,
    limitsForm,
  ]);

  // Simulator Form State
  const [simSymbol, setSimSymbol] = useState('AAPL');
  const [simSide, setSimSide] = useState<'buy' | 'sell'>('buy');
  const [simQty, setSimQty] = useState(100);
  const [simPrice, setSimPrice] = useState(150);
  const [simCash, setSimCash] = useState(100_000);
  const [simEquity, setSimEquity] = useState(100_000);
  const [simResult, setSimResult] = useState<PreTradeResult | null>(null);
  const [simEvaluating, setSimEvaluating] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditVerdictFilter, setAuditVerdictFilter] = useState<'all' | 'approved' | 'reduced' | 'rejected'>('all');
  const [auditLimit, setAuditLimit] = useState(50);
  const [loadingMoreAudit, setLoadingMoreAudit] = useState(false);

  // Unique Form IDs for Accessibility
  const reasonInputId = useId();
  const grossExposureId = useId();
  const netExposureId = useId();
  const positionSizeId = useId();
  const concentrationId = useId();
  const leverageId = useId();
  const drawdownId = useId();
  const dailyLossId = useId();
  const reductionToggleId = useId();
  const simSymbolId = useId();
  const simSideId = useId();
  const simQtyId = useId();
  const simPriceId = useId();
  const simCashId = useId();
  const simEquityId = useId();

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [m, ks, lims, audit, alts, expo, pos] = await Promise.all([
        getRiskMetrics(),
        getKillSwitches(),
        getRiskLimits(),
        listAuditDecisions(auditLimit),
        getRiskAlerts().catch(() => []),
        getExposureHistory(undefined, 50).catch(() => []),
        getPositions().catch(() => []),
      ]);
      setMetrics(m);
      setKillSwitches(ks);
      setLimits(lims);
      setLimitsForm({
        max_gross_exposure: lims.max_gross_exposure,
        max_net_exposure: lims.max_net_exposure,
        max_position_size: lims.max_position_size,
        max_concentration_pct: lims.max_concentration_pct,
        max_leverage: lims.max_leverage,
        max_drawdown_pct: lims.max_drawdown_pct,
        max_daily_loss: lims.max_daily_loss,
        max_var_pct: lims.max_var_pct,
        size_reduction_enabled: lims.size_reduction_enabled,
      });
      setAuditLogs(audit);
      setAlerts(alts);
      setExposureHistory(expo);
      setPositions(pos);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load risk center data.');
    } finally {
      setLoading(false);
    }
  }, [auditLimit]);

  const handleLoadMoreAudit = async () => {
    const nextLimit = auditLimit + 50;
    setLoadingMoreAudit(true);
    try {
      const more = await listAuditDecisions(nextLimit);
      setAuditLogs(more);
      setAuditLimit(nextLimit);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load more audit decisions.');
    } finally {
      setLoadingMoreAudit(false);
    }
  };

  const handleReplayDecision = async (decisionId: string) => {
    setReplayingIds((prev) => ({ ...prev, [decisionId]: true }));
    try {
      const res = await replayDecision(decisionId);
      setReplayResults((prev) => ({ ...prev, [decisionId]: res }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Replay decision failed');
    } finally {
      setReplayingIds((prev) => ({ ...prev, [decisionId]: false }));
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => setSuccess(null), 4000);
    return () => clearTimeout(t);
  }, [success]);

  const [confirmingHalt, setConfirmingHalt] = useState(false);

  const handleToggleKillSwitch = async (activate: boolean) => {
    const trimmed = killReason.trim();
    if (!activate && trimmed.length < 5) {
      setError('Please enter an audit reason (at least 5 characters) before clearing the kill switch.');
      return;
    }
    setConfirmingHalt(false);
    setKillSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await setKillSwitch({
        strategy_id: null,
        active: activate,
        reason: trimmed || 'Emergency risk halt triggered by operator.',
      });
      setKillReason('');
      setSimResult(null);
      if (activate) {
        setError('Emergency kill switch ACTIVATED: all trading halted for workspace.');
      } else {
        setSuccess('Emergency kill switch CLEARED: trading resumed.');
      }
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update kill switch state.');
    } finally {
      setKillSubmitting(false);
    }
  };

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await upsertRiskLimits({
        strategy_id: null,
        ...limitsForm,
      });
      setLimits(updated);
      setSimResult(null);
      setSuccess('Risk limits updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save risk limits.');
    } finally {
      setLoading(false);
    }
  };

  const [editingLimitKey, setEditingLimitKey] = useState<keyof typeof limitsForm | null>(null);
  const [editingLimitVal, setEditingLimitVal] = useState('');

  const saveSingleLimit = async (field: keyof typeof limitsForm, raw: string) => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Limit must be a positive number.');
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const nextForm = { ...limitsForm, [field]: num };
      setLimitsForm(nextForm);
      const updated = await upsertRiskLimits({ strategy_id: null, ...nextForm });
      setLimits(updated);
      setEditingLimitKey(null);
      setSuccess('Risk limits updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update risk limit.');
    } finally {
      setLoading(false);
    }
  };

  const renderLimitEditor = (field: keyof typeof limitsForm, currentVal: number, display: string) => {
    if (editingLimitKey === field) {
      return (
        <span className="inline-flex items-center gap-1">
          <input
            type="number"
            step="any"
            value={editingLimitVal}
            onChange={(e) => setEditingLimitVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void saveSingleLimit(field, editingLimitVal);
              } else if (e.key === 'Escape') {
                setEditingLimitKey(null);
              }
            }}
            className="w-24 rounded border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-1.5 py-0.5 font-mono text-xs text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
            autoFocus
          />
          <button
            type="button"
            onClick={() => void saveSingleLimit(field, editingLimitVal)}
            className="rounded bg-emerald-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditingLimitKey(null)}
            className="rounded px-1 py-0.5 text-[10px] text-ink/50 hover:text-ink"
          >
            ✕
          </button>
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => {
          setEditingLimitKey(field);
          setEditingLimitVal(String(currentVal));
        }}
        title="Click to edit limit"
        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-mono text-ink/50 transition hover:bg-ink/[0.06] hover:text-ink"
      >
        <span>{display}</span>
        <span className="text-[10px]">✎</span>
      </button>
    );
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = simSymbol.trim();
    const qty = Number(simQty);
    const price = Number(simPrice);
    const equity = Number(simEquity);
    if (!sym) {
      setSimResult(null);
      setError('Symbol is required for pre-trade evaluation.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setSimResult(null);
      setError('Quantity must be greater than 0.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setSimResult(null);
      setError('Price must be greater than 0.');
      return;
    }
    if (!Number.isFinite(equity) || equity <= 0) {
      setSimResult(null);
      setError('Portfolio equity must be greater than 0.');
      return;
    }
    setSimEvaluating(true);
    setError(null);
    try {
      const posRecord: Record<string, { qty: number; price: number }> = {};
      for (const p of positions) {
        posRecord[p.symbol] = { qty: p.qty, price: p.price };
      }
      const res = await preTradeCheck({
        strategy_id: null,
        symbol: simSymbol,
        side: simSide,
        qty: Number(simQty),
        price: Number(simPrice),
        portfolio: {
          cash: Number(simCash),
          equity: Number(simEquity),
          peak_equity: Number(simEquity),
          daily_start_equity: Number(simEquity),
          positions: posRecord,
        },
      });
      setSimResult(res);
      // Refresh audit logs
      const updatedAudit = await listAuditDecisions(auditLimit);
      setAuditLogs(updatedAudit);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pre-trade check failed.');
    } finally {
      setSimEvaluating(false);
    }
  };

  const [dispatchingAlerts, setDispatchingAlerts] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<string | null>(null);

  const handleDispatchAlerts = async () => {
    setDispatchingAlerts(true);
    setDispatchResult(null);
    try {
      const res = await dispatchRiskAlerts();
      setDispatchResult(`Delivered ${res.count} alerts via email channel`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to dispatch alerts');
    } finally {
      setDispatchingAlerts(false);
    }
  };

  const isHalted = metrics?.kill_switch_active ?? false;

  return (
    <div className="space-y-6">
      {/* Top Header & Emergency Kill Switch Bar */}
      <div className={cn(
        'rounded-2xl border p-6 transition shadow-sm',
        isHalted
          ? 'border-rose-500/30 bg-rose-500/10 dark:border-rose-500/20 dark:bg-rose-950/20'
          : 'border-emerald-500/20 bg-emerald-500/5 dark:border-emerald-500/10 dark:bg-emerald-950/10'
      )}>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className={cn(
              'flex h-12 w-12 items-center justify-center rounded-xl font-bold shadow-sm',
              isHalted ? 'bg-rose-500 text-white animate-pulse' : 'bg-emerald-500 text-white'
            )}>
              {isHalted ? <ShieldAlert className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-ink">Risk Center & Pre-Trade Enforcement</h1>
                <span className={cn(
                  'shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider',
                  isHalted ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400' : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                )}>
                  {isHalted ? 'Trading Halted' : 'Normal Operations'}
                </span>
              </div>
              <p className="text-sm text-ink/60">
                {isHalted
                  ? `Active kill switch halt: ${metrics?.kill_switch_reason || 'Trading halted'}`
                  : 'Pre-trade checks, hard risk limits, leverage monitors, and decision audit trail.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 text-xs font-medium text-ink/70 hover:bg-ink/5"
            >
              <RotateCcw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Refresh
            </button>

            {isHalted ? (
              <button
                type="button"
                onClick={() => handleToggleKillSwitch(false)}
                disabled={killSubmitting}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-emerald-500 disabled:opacity-50"
              >
                <Power className="h-4 w-4" />
                {killSubmitting ? 'Clearing...' : 'Clear Kill Switch'}
              </button>
            ) : confirmingHalt ? (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleKillSwitch(true)}
                  disabled={killSubmitting}
                  className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-rose-600 disabled:opacity-50"
                >
                  <Power className="h-4 w-4" />
                  {killSubmitting ? 'Halting...' : 'Confirm Halt'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingHalt(false)}
                  disabled={killSubmitting}
                  className="inline-flex shrink-0 whitespace-nowrap items-center rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2.5 text-sm font-medium text-ink/70 hover:bg-ink/5"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingHalt(true)}
                disabled={killSubmitting}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-rose-500 disabled:opacity-50"
              >
                <Power className="h-4 w-4" />
                {killSubmitting ? 'Halting...' : 'Emergency Halt (Kill Switch)'}
              </button>
            )}
          </div>
        </div>

        {/* Reason field when emergency halt action is prepared */}
        <div className="mt-4 flex flex-col gap-2 pt-3 border-t border-ink/10 sm:flex-row sm:items-center">
          <label htmlFor={reasonInputId} className="text-xs font-medium text-ink/60 shrink-0">
            Halt / Clear Reason:
          </label>
          <input
            id={reasonInputId}
            type="text"
            value={killReason}
            onChange={(e) => setKillReason(e.target.value)}
            className="flex-1 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs text-ink placeholder:text-ink/60 focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
            placeholder="Audit explanation for kill switch toggle..."
          />
        </div>
      </div>

      {/* Educational Explainer: What is the Kill Switch? */}
      <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-4 text-xs text-ink/75">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <ShieldAlert className="h-4 w-4 text-rose-500" />
          <span>What is the Kill Switch?</span>
        </div>
        <p className="mt-1 leading-relaxed">
          The <strong>Kill Switch</strong> is an emergency risk circuit-breaker for quantitative trading systems. When activated (either manually by an operator or automatically when hard loss limits or VaR limits are breached), the engine <strong>instantly halts all automated order routing</strong>, rejects any new buy/sell orders at the pre-trade check stage, and freezes active executions. Clearing the kill switch requires entering an explicit audit reason to preserve institutional compliance and full audit trail history.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4 text-sm text-rose-600 dark:text-rose-400">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError(null)} className="shrink-0 rounded px-1.5 py-0.5 text-xs hover:bg-rose-500/10" aria-label="Dismiss error">
              ×
            </button>
          </div>
        </div>
      )}

      {success && (
        <div role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-emerald-600 dark:text-emerald-400">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
            <button type="button" onClick={() => setSuccess(null)} className="shrink-0 rounded px-1.5 py-0.5 text-xs hover:bg-emerald-500/10" aria-label="Dismiss message">
              ×
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div role="tablist" aria-label="Risk Center sections" className="flex flex-nowrap overflow-x-auto border-b border-ink/10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={cn(
            'flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition',
            activeTab === 'overview'
              ? 'border-emerald-900 text-emerald-900 dark:border-emerald-400 dark:text-emerald-400'
              : 'border-transparent text-ink/60 hover:text-ink'
          )}
        >
          <Activity className="h-4 w-4" />
          Live Metrics & Gauges
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'simulator'}
          onClick={() => setActiveTab('simulator')}
          className={cn(
            'flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition',
            activeTab === 'simulator'
              ? 'border-emerald-900 text-emerald-900 dark:border-emerald-400 dark:text-emerald-400'
              : 'border-transparent text-ink/60 hover:text-ink'
          )}
        >
          <Play className="h-4 w-4" />
          Pre-Trade Simulator
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'limits'}
          onClick={() => setActiveTab('limits')}
          className={cn(
            'flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition',
            activeTab === 'limits'
              ? 'border-emerald-900 text-emerald-900 dark:border-emerald-400 dark:text-emerald-400'
              : 'border-transparent text-ink/60 hover:text-ink'
          )}
        >
          <Sliders className="h-4 w-4" />
          Limit Configuration
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          onClick={() => setActiveTab('audit')}
          className={cn(
            'flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition',
            activeTab === 'audit'
              ? 'border-emerald-900 text-emerald-900 dark:border-emerald-400 dark:text-emerald-400'
              : 'border-transparent text-ink/60 hover:text-ink'
          )}
        >
          <History className="h-4 w-4" />
          Audit Trail ({auditLogs.length})
        </button>
      </div>

      {/* Tab 1: Live Metrics Gauges */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Active Alerts Banner (Task 11 / M8) */}
          {alerts.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 dark:border-amber-500/20 dark:bg-amber-950/20">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  <span>Active Risk Warnings & Threshold Alerts ({alerts.length})</span>
                </div>
                <button
                  type="button"
                  onClick={handleDispatchAlerts}
                  disabled={dispatchingAlerts}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-surface/80 px-2.5 py-1 text-xs font-medium text-amber-700 shadow-xs hover:bg-surface disabled:opacity-50 dark:text-amber-300"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>{dispatchResult ? dispatchResult : dispatchingAlerts ? 'Delivering...' : 'Deliver via Email'}</span>
                </button>
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {alerts.map((a, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between rounded-lg bg-surface/80 p-3 text-xs border border-ink/5 shadow-xs"
                  >
                    <div>
                      <span className="font-semibold text-ink uppercase tracking-wider">{a.metric}</span>
                      <p className="text-ink/70 mt-0.5">{a.message}</p>
                    </div>
                    <span
                      className={cn(
                        'ml-2 shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase',
                        a.severity === 'breach'
                          ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                          : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                      )}
                    >
                      {a.utilization_pct.toFixed(0)}% limit
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <RiskSourceNote
            grossExposure={metrics?.gross_exposure}
            usingActivePortfolio={usingActivePortfolio}
          />

          {/* Metric Gauges Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* Gross Exposure Gauge */}
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
                <span><MetricLabel metric="gross_exposure_utilization">Gross Exposure</MetricLabel></span>
                <span className="font-mono text-ink/90">
                  {effectiveMetrics?.gross_exposure_utilization_pct?.toFixed(1) ?? '0.0'}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-ink">
                  {formatCurrency(effectiveMetrics?.gross_exposure ?? 0)}
                </span>
                <InfoTip metric="gross_exposure" label="Gross exposure" className="self-center" />
                <span className="text-xs font-mono text-ink/60">
                  / {renderLimitEditor('max_gross_exposure', effectiveMetrics?.gross_exposure_limit ?? limitsForm.max_gross_exposure, formatCurrency(effectiveMetrics?.gross_exposure_limit ?? 1_000_000))}
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className={cn(
                    'h-full transition-all',
                    (effectiveMetrics?.gross_exposure_utilization_pct ?? 0) > 90
                      ? 'bg-rose-500'
                      : (effectiveMetrics?.gross_exposure_utilization_pct ?? 0) > 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.gross_exposure_utilization_pct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Net Exposure Gauge */}
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
                <span><MetricLabel metric="net_exposure_utilization">Net Exposure</MetricLabel></span>
                <span className="font-mono text-ink/90">
                  {effectiveMetrics?.net_exposure_utilization_pct?.toFixed(1) ?? '0.0'}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-ink">
                  {formatCurrency(effectiveMetrics?.net_exposure ?? 0)}
                </span>
                <InfoTip metric="net_exposure" label="Net exposure" className="self-center" />
                <span className="text-xs font-mono text-ink/60">
                  / {formatCurrency(effectiveMetrics?.net_exposure_limit ?? 500_000)}
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className={cn(
                    'h-full transition-all',
                    (effectiveMetrics?.net_exposure_utilization_pct ?? 0) > 90
                      ? 'bg-rose-500'
                      : (effectiveMetrics?.net_exposure_utilization_pct ?? 0) > 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.net_exposure_utilization_pct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Leverage Gauge */}
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
                <span><MetricLabel metric="leverage_utilization">Leverage</MetricLabel></span>
                <span className="font-mono text-ink/90">
                  {effectiveMetrics?.leverage_utilization_pct?.toFixed(1) ?? '0.0'}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-ink">
                  {effectiveMetrics?.leverage?.toFixed(2) ?? '0.00'}x
                </span>
                <span className="text-xs font-mono text-ink/60">
                  / {effectiveMetrics?.leverage_limit?.toFixed(2) ?? '3.00'}x max
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className={cn(
                    'h-full transition-all',
                    (effectiveMetrics?.leverage_utilization_pct ?? 0) > 90
                      ? 'bg-rose-500'
                      : (effectiveMetrics?.leverage_utilization_pct ?? 0) > 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.leverage_utilization_pct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Drawdown Gauge */}
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
                <span><MetricLabel metric="drawdown_utilization">Drawdown</MetricLabel></span>
                <span className="font-mono text-ink/90">
                  {effectiveMetrics?.drawdown_utilization_pct?.toFixed(1) ?? '0.0'}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-ink">
                  {((effectiveMetrics?.drawdown_pct ?? 0) * 100).toFixed(2)}%
                </span>
                <span className="text-xs font-mono text-ink/60">
                  / {((effectiveMetrics?.drawdown_limit_pct ?? 0.15) * 100).toFixed(1)}% limit
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className={cn(
                    'h-full transition-all',
                    (effectiveMetrics?.drawdown_utilization_pct ?? 0) > 90
                      ? 'bg-rose-500'
                      : (effectiveMetrics?.drawdown_utilization_pct ?? 0) > 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.drawdown_utilization_pct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* Daily Loss Gauge */}
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
                <span><MetricLabel metric="daily_loss_utilization">Daily Loss</MetricLabel></span>
                <span className="font-mono text-ink/90">
                  {effectiveMetrics?.daily_loss_utilization_pct?.toFixed(1) ?? '0.0'}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-ink">
                  {formatCurrency(effectiveMetrics?.daily_loss ?? 0)}
                </span>
                <span className="text-xs font-mono text-ink/60">
                  / {formatCurrency(effectiveMetrics?.daily_loss_limit ?? 25_000)}
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className={cn(
                    'h-full transition-all',
                    (effectiveMetrics?.daily_loss_utilization_pct ?? 0) > 90
                      ? 'bg-rose-500'
                      : (effectiveMetrics?.daily_loss_utilization_pct ?? 0) > 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.daily_loss_utilization_pct ?? 0))}%` }}
                />
              </div>
            </div>

            {/* VaR Gauge */}
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ink/60 uppercase tracking-wider">
                <span><MetricLabel metric="var_utilization">Value at Risk (99% 1-Day)</MetricLabel></span>
                <span className="font-mono text-ink/90">
                  {effectiveMetrics?.var_utilization_pct?.toFixed(1) ?? '0.0'}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-ink">
                  {((effectiveMetrics?.var_pct ?? 0) * 100).toFixed(2)}%
                </span>
                <span className="text-xs font-mono text-ink/60">
                  / {((effectiveMetrics?.var_limit_pct ?? 0.05) * 100).toFixed(1)}% limit
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className={cn(
                    'h-full transition-all',
                    (effectiveMetrics?.var_utilization_pct ?? 0) > 90
                      ? 'bg-rose-500'
                      : (effectiveMetrics?.var_utilization_pct ?? 0) > 70
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, effectiveMetrics?.var_utilization_pct ?? 0))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Exposure & Equity History Chart (Task 10) */}
          <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink">Portfolio Exposure & Equity History</h3>
                <p className="text-xs text-ink/60">Time series of recorded portfolio equity & cash levels</p>
              </div>
              <span className="text-xs font-mono text-ink/50">{exposureHistory.length} snapshots</span>
            </div>
            <div className="mt-4 h-64 w-full">
              {exposureHistory.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={exposureHistory.map((s) => ({
                      time: new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      equity: s.equity,
                      cash: s.cash,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                    <Tooltip formatter={(value: unknown) => formatCurrency(Number(value))} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="equity" stroke="#10b981" strokeWidth={2} dot={false} name="Equity" />
                    <Line type="monotone" dataKey="cash" stroke="#6366f1" strokeWidth={1.5} dot={false} strokeDasharray="4 4" name="Cash" />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 text-center text-xs text-ink/60">
                  <span className="font-medium text-ink/80">No equity history snapshots recorded yet.</span>
                  <span>Place paper orders or run a portfolio valuation to populate exposure history.</span>
                </div>
              )}
            </div>
          </div>

          {/* Active Positions Table (Task 1) */}
          {positions.length > 0 && (
            <div className="rounded-xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-ink">Active Server Portfolio Positions</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="border-b border-ink/10 bg-ink/[0.02] text-ink/60">
                    <tr>
                      <th className="px-3 py-2 font-medium">Symbol</th>
                      <th className="px-3 py-2 font-medium">Quantity</th>
                      <th className="px-3 py-2 font-medium">Mark Price</th>
                      <th className="px-3 py-2 font-medium"><MetricLabel metric="market_value">Market Value</MetricLabel></th>
                      <th className="px-3 py-2 font-medium">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/10 font-mono">
                    {positions.map((p) => (
                      <tr key={p.symbol} className="hover:bg-ink/[0.02]">
                        <td className="px-3 py-2 font-bold text-ink">{p.symbol}</td>
                        <td className="px-3 py-2 text-ink">{p.qty.toFixed(4)}</td>
                        <td className="px-3 py-2 text-ink">${p.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 text-ink font-semibold">${(p.qty * p.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-ink/60 font-sans">{new Date(p.updated_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Pre-Trade Simulator */}
      {activeTab === 'simulator' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Simulator Form */}
          <div data-tour="risk-center-eval" className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
            <h2 className="text-base font-semibold text-ink">Hypothetical Order Evaluation</h2>
            <p className="mt-1 text-xs text-ink/60">
              Simulate candidate orders against current portfolio state, limits, and kill switches.
            </p>

            <form onSubmit={handleRunSimulation} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor={simSymbolId} className="text-xs font-medium text-ink/70">Symbol</label>
                  <input
                    id={simSymbolId}
                    type="text"
                    value={simSymbol}
                    onChange={(e) => { setSimSymbol(e.target.value.toUpperCase()); setSimResult(null); }}
                    className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm uppercase text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                    required
                  />
                </div>
                <div>
                  <label htmlFor={simSideId} className="text-xs font-medium text-ink/70">Side</label>
                  <select
                    id={simSideId}
                    value={simSide}
                    onChange={(e) => { setSimSide(e.target.value as 'buy' | 'sell'); setSimResult(null); }}
                    className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  >
                    <option value="buy">Buy (Long)</option>
                    <option value="sell">Sell (Short)</option>
                  </select>
                </div>
              </div>

              {positions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-ink/60">Quick flatten held position:</span>
                  {positions.map((p) => (
                    <button
                      key={p.symbol}
                      type="button"
                      onClick={() => {
                        setSimSymbol(p.symbol);
                        setSimSide(p.qty > 0 ? 'sell' : 'buy');
                        setSimQty(Math.abs(p.qty));
                        setSimPrice(p.price);
                      }}
                      className="rounded border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-2 py-0.5 font-mono text-[11px] text-ink hover:bg-ink/5 hover:border-ink/20 transition"
                      title={`Autofill to flatten ${p.qty} ${p.symbol} position`}
                    >
                      Flatten {p.symbol} ({p.qty > 0 ? 'long' : 'short'} {Math.abs(p.qty)})
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor={simQtyId} className="text-xs font-medium text-ink/70">Quantity (Shares)</label>
                  <input
                    id={simQtyId}
                    type="number"
                    step="any"
                    value={simQty}
                    onChange={(e) => { setSimQty(Number(e.target.value)); setSimResult(null); }}
                    className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                    required
                  />
                </div>
                <div>
                  <label htmlFor={simPriceId} className="text-xs font-medium text-ink/70">Limit / Market Price ($)</label>
                  <input
                    id={simPriceId}
                    type="number"
                    step="any"
                    value={simPrice}
                    onChange={(e) => { setSimPrice(Number(e.target.value)); setSimResult(null); }}
                    className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-ink/10">
                <div>
                  <label htmlFor={simCashId} className="text-xs font-medium text-ink/70">Hypothetical Cash ($)</label>
                  <input
                    id={simCashId}
                    type="number"
                    value={simCash}
                    onChange={(e) => { setSimCash(Number(e.target.value)); setSimResult(null); }}
                    className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  />
                </div>
                <div>
                  <label htmlFor={simEquityId} className="text-xs font-medium text-ink/70">Portfolio Equity ($)</label>
                  <input
                    id={simEquityId}
                    type="number"
                    value={simEquity}
                    onChange={(e) => { setSimEquity(Number(e.target.value)); setSimResult(null); }}
                    className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={simEvaluating}
                className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {simEvaluating ? 'Evaluating Order...' : 'Run Pre-Trade Risk Check'}
              </button>
            </form>
          </div>

          {/* Simulator Verdict & Breakdown */}
          <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
            <h2 className="text-base font-semibold text-ink">Risk Engine Verdict</h2>
            <p className="mt-1 text-xs text-ink/60">Real-time enforcement decision and projected impacts.</p>

            {simResult ? (
              <div className="mt-5 space-y-4">
                <div
                  className={cn(
                    'rounded-xl border p-4 text-center',
                    simResult.verdict === 'approved'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : simResult.verdict === 'reduced'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  )}
                >
                  <div className="text-lg font-bold uppercase tracking-wider">
                    {simResult.verdict}
                  </div>
                  <div className="mt-1 text-xs">
                    {simResult.verdict === 'approved' && 'Order fully passes all limits and active risk policies.'}
                    {simResult.verdict === 'reduced' &&
                      `Order reduced from ${simResult.requested_qty} to ${simResult.approved_qty} shares.`}
                    {simResult.verdict === 'rejected' && 'Order completely blocked due to limit breach or kill switch.'}
                  </div>
                </div>

                {simResult.breaches.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink/60">
                      Detected Violations ({simResult.breaches.length})
                    </span>
                    <div className="space-y-1.5">
                      {simResult.breaches.map((b, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5 text-xs text-rose-600 dark:text-rose-400"
                        >
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-semibold capitalize">{b.code.replace(/_/g, ' ').toLowerCase()}</span>: {b.message}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-ink/10">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink/60">
                    {simResult.verdict === 'reduced' ? 'Post-Reduction Projected Metrics' : 'Projected Metrics'}
                  </span>
                  {(() => {
                    const isReduced = simResult.verdict === 'reduced' && simResult.requested_qty > 0;
                    const ratio = isReduced ? simResult.approved_qty / simResult.requested_qty : 1;
                    const effGross = isReduced ? simResult.projected_metrics.gross_exposure * ratio : simResult.projected_metrics.gross_exposure;
                    const effLev = isReduced ? simResult.projected_metrics.leverage * ratio : simResult.projected_metrics.leverage;
                    const effPos = isReduced ? simResult.projected_metrics.position_size * ratio : simResult.projected_metrics.position_size;
                    const effConc = isReduced ? simResult.projected_metrics.concentration_pct * ratio : simResult.projected_metrics.concentration_pct;
                    return (
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Projected Gross Exposure:</span>
                      <div className="font-mono font-bold text-ink">
                        {formatCurrency(effGross)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Projected Leverage:</span>
                      <div className="font-mono font-bold text-ink">
                        {effLev.toFixed(2)}x
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Position Size:</span>
                      <div className="font-mono font-bold text-ink">
                        {formatCurrency(effPos)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Concentration:</span>
                      <div className="font-mono font-bold text-ink">
                        {(effConc * 100).toFixed(1)}%
                      </div>
                    </div>
                  </div>
                    );
                  })()}
                </div>
              </div>
            ) : (
              <div className="mt-12 text-center text-xs text-ink/60">
                Submit an order candidate to inspect simulated pre-trade checks and sizing verdict.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Limits Configuration */}
      {activeTab === 'limits' && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-ink">Workspace Risk Limits</h2>
              <p className="mt-1 text-xs text-ink/60">
                Configure gross/net limits, max position size, max concentration, leverage and drawdowns.
              </p>
            </div>
            {limits?.updated_at && (
              <span className="text-xs text-ink/60">
                Last updated: {new Date(limits.updated_at).toLocaleString()}
              </span>
            )}
          </div>

          <form onSubmit={handleSaveLimits} className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor={grossExposureId} className="text-xs font-medium text-ink/70">
                  Max Gross Exposure ($)
                </label>
                <input
                  id={grossExposureId}
                  type="number"
                  value={limitsForm.max_gross_exposure}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_gross_exposure: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>

              <div>
                <label htmlFor={netExposureId} className="text-xs font-medium text-ink/70">
                  Max Net Exposure ($)
                </label>
                <input
                  id={netExposureId}
                  type="number"
                  value={limitsForm.max_net_exposure}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_net_exposure: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>

              <div>
                <label htmlFor={positionSizeId} className="text-xs font-medium text-ink/70">
                  Max Position Size ($)
                </label>
                <input
                  id={positionSizeId}
                  type="number"
                  value={limitsForm.max_position_size}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_position_size: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>

              <div>
                <label htmlFor={concentrationId} className="text-xs font-medium text-ink/70">
                  Max Concentration (0.01 - 1.00)
                </label>
                <input
                  id={concentrationId}
                  type="number"
                  step="0.01"
                  value={limitsForm.max_concentration_pct}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_concentration_pct: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>

              <div>
                <label htmlFor={leverageId} className="text-xs font-medium text-ink/70">
                  Max Leverage (x)
                </label>
                <input
                  id={leverageId}
                  type="number"
                  step="0.1"
                  value={limitsForm.max_leverage}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_leverage: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>

              <div>
                <label htmlFor={drawdownId} className="text-xs font-medium text-ink/70">
                  Max Drawdown (0.01 - 1.00)
                </label>
                <input
                  id={drawdownId}
                  type="number"
                  step="0.01"
                  value={limitsForm.max_drawdown_pct}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_drawdown_pct: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>

              <div>
                <label htmlFor={dailyLossId} className="text-xs font-medium text-ink/70">
                  Max Daily Loss ($)
                </label>
                <input
                  id={dailyLossId}
                  type="number"
                  value={limitsForm.max_daily_loss}
                  onChange={(e) =>
                    setLimitsForm({ ...limitsForm, max_daily_loss: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                  required
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-3 border-t border-ink/10">
              <input
                id={reductionToggleId}
                type="checkbox"
                checked={limitsForm.size_reduction_enabled}
                onChange={(e) =>
                  setLimitsForm({ ...limitsForm, size_reduction_enabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-ink/20 accent-emerald-900 dark:accent-emerald-700 text-emerald-900 focus:ring-emerald-900/20 dark:text-emerald-400 dark:focus:ring-emerald-400/20"
              />
              <label htmlFor={reductionToggleId} className="text-xs font-medium text-ink">
                Enable Automatic Size Reduction (if an order exceeds position size or leverage, downscale it to max permissible size instead of full rejection)
              </label>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-50"
              >
                <Sliders className="h-4 w-4" />
                {loading ? 'Saving Limits...' : 'Save Risk Limits'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 4: Decision Audit Trail */}
      {activeTab === 'audit' && (
        <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-ink">Risk Decision Audit Trail</h2>
              <p className="mt-1 text-xs text-ink/60">
                Immutable ledger of all pre-trade evaluations, size reductions, rejections and overrides.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const header = 'timestamp,symbol,side,requested_qty,approved_qty,price,verdict,reasons';
                  const rows = auditLogs.map((l) => [
                    new Date(l.created_at).toISOString(),
                    l.symbol,
                    l.side,
                    l.requested_qty,
                    l.approved_qty,
                    l.price,
                    l.verdict,
                    `"${(l.reasons || []).join('; ').replace(/"/g, '""')}"`,
                  ].join(','));
                  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'risk-audit-trail.csv';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                disabled={auditLogs.length === 0}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5 disabled:opacity-40"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5"
              >
                <RotateCcw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                Refresh Log
              </button>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search symbol or reason..."
              aria-label="Search audit trail"
              className="w-full sm:w-56 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20 focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
            />
            {(['all', 'approved', 'reduced', 'rejected'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAuditVerdictFilter(v)}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition',
                  auditVerdictFilter === v
                    ? 'bg-emerald-900 text-white dark:bg-emerald-700'
                    : 'border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel text-ink/70 hover:bg-ink/5',
                )}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-ink/10 bg-ink/[0.02] text-ink/60">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Timestamp</th>
                  <th className="px-3 py-2.5 font-medium">Symbol</th>
                  <th className="px-3 py-2.5 font-medium">Side</th>
                  <th className="px-3 py-2.5 font-medium">Requested Qty</th>
                  <th className="px-3 py-2.5 font-medium">Approved Qty</th>
                  <th className="px-3 py-2.5 font-medium">Price</th>
                  <th className="px-3 py-2.5 font-medium">Verdict</th>
                  <th className="px-3 py-2.5 font-medium">Reasons</th>
                  <th className="px-3 py-2.5 font-medium">Deterministic Replay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/10 font-mono">
                {(() => {
                  const q = auditSearch.trim().toLowerCase();
                  const filtered = auditLogs.filter((log) => {
                    if (auditVerdictFilter !== 'all' && log.verdict !== auditVerdictFilter) return false;
                    if (!q) return true;
                    return (
                      log.symbol.toLowerCase().includes(q) ||
                      (log.reasons || []).some((r) => r.toLowerCase().includes(q))
                    );
                  });
                  return filtered.length > 0 ? filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-ink/[0.02]">
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink/60">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-ink">{log.symbol}</td>
                      <td className="px-3 py-2.5 uppercase text-ink/80">{log.side}</td>
                      <td className="px-3 py-2.5 text-ink">{log.requested_qty}</td>
                      <td className="px-3 py-2.5 text-ink">{log.approved_qty}</td>
                      <td className="px-3 py-2.5 text-ink">
                        {log.price == null ? '—' : `$${log.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                            log.verdict === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                              : log.verdict === 'reduced'
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                              : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {log.verdict}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-sans text-xs text-ink/60 max-w-sm whitespace-normal break-words">
                        {log.reasons?.length > 0 ? log.reasons.map((r) => r.trim().replace(/\.+$/, '')).join('; ') : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-sans">
                        {replayResults[log.id] ? (
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-semibold font-mono uppercase tracking-wide',
                                replayResults[log.id].matches
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                              )}
                            >
                              {replayResults[log.id].matches ? '✓ Verified Match' : '⚠ Mismatch'}
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReplayDecision(log.id)}
                            disabled={replayingIds[log.id]}
                            className="inline-flex items-center gap-1 rounded bg-ink/5 px-2 py-1 text-[11px] font-medium text-ink hover:bg-ink/10 disabled:opacity-50 transition"
                          >
                            <RotateCcw className={cn('h-3 w-3', replayingIds[log.id] && 'animate-spin')} />
                            {replayingIds[log.id] ? 'Replaying...' : 'Replay'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )) : (
                  <tr>
                    <td colSpan={9} className="px-3 py-8 text-center text-xs font-sans text-ink/60">
                      No matching pre-trade decisions found.
                    </td>
                  </tr>
                );
                })()}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-3 text-xs text-ink/60">
            <span>
              {(() => {
                const q = auditSearch.trim().toLowerCase();
                const visibleCount = auditLogs.filter((log) => {
                  if (auditVerdictFilter !== 'all' && log.verdict !== auditVerdictFilter) return false;
                  if (!q) return true;
                  return (
                    log.symbol.toLowerCase().includes(q) ||
                    (log.reasons || []).some((r) => r.toLowerCase().includes(q))
                  );
                }).length;
                return `Showing ${visibleCount} of ${auditLogs.length} loaded decisions${auditLogs.length >= auditLimit ? ' (more available)' : ''}`;
              })()}
            </span>
            {auditLogs.length >= auditLimit && (
              <button
                type="button"
                onClick={handleLoadMoreAudit}
                disabled={loadingMoreAudit}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5 disabled:opacity-50"
              >
                <RotateCcw className={cn('h-3.5 w-3.5', loadingMoreAudit && 'animate-spin')} />
                {loadingMoreAudit ? 'Loading...' : 'Load more'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
