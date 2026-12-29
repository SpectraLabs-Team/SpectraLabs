'use client';

import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import { RiskSourceNote } from './RiskSourceNote';
import { RiskOverviewTab } from './risk/RiskOverviewTab';
import { RiskPreTradeSimulatorTab } from './risk/RiskPreTradeSimulatorTab';
import { RiskLimitsTab } from './risk/RiskLimitsTab';
import { RiskAuditTrailTab } from './risk/RiskAuditTrailTab';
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
      const id = window.requestAnimationFrame(() => setActiveTab(sectionParam));
      return () => window.cancelAnimationFrame(id);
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
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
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
        <RiskOverviewTab
          alerts={alerts}
          dispatchingAlerts={dispatchingAlerts}
          dispatchResult={dispatchResult}
          onDispatchAlerts={handleDispatchAlerts}
          metrics={metrics}
          effectiveMetrics={effectiveMetrics}
          usingActivePortfolio={usingActivePortfolio}
          maxGrossExposureFallback={limitsForm.max_gross_exposure}
          grossExposureLimitNode={renderLimitEditor(
            'max_gross_exposure',
            effectiveMetrics?.gross_exposure_limit ?? limitsForm.max_gross_exposure,
            formatCurrency(effectiveMetrics?.gross_exposure_limit ?? 1_000_000),
          )}
          exposureHistory={exposureHistory}
          positions={positions}
        />
      )}

      {/* Tab 2: Pre-Trade Simulator */}
      {activeTab === 'simulator' && (
        <RiskPreTradeSimulatorTab
          positions={positions}
          simSymbol={simSymbol}
          onSimSymbolChange={setSimSymbol}
          simSide={simSide}
          onSimSideChange={setSimSide}
          simQty={simQty}
          onSimQtyChange={setSimQty}
          simPrice={simPrice}
          onSimPriceChange={setSimPrice}
          simCash={simCash}
          onSimCashChange={setSimCash}
          simEquity={simEquity}
          onSimEquityChange={setSimEquity}
          simResult={simResult}
          onClearSimResult={() => setSimResult(null)}
          simEvaluating={simEvaluating}
          onSubmit={handleRunSimulation}
          ids={{
            simSymbolId,
            simSideId,
            simQtyId,
            simPriceId,
            simCashId,
            simEquityId,
          }}
        />
      )}

      {/* Tab 3: Limits Configuration */}
      {activeTab === 'limits' && (
        <RiskLimitsTab
          limits={limits}
          limitsForm={limitsForm}
          onLimitsFormChange={setLimitsForm}
          loading={loading}
          onSubmit={handleSaveLimits}
          ids={{
            grossExposureId,
            netExposureId,
            positionSizeId,
            concentrationId,
            leverageId,
            drawdownId,
            dailyLossId,
            reductionToggleId,
          }}
        />
      )}

      {/* Tab 4: Decision Audit Trail */}
      {activeTab === 'audit' && (
        <RiskAuditTrailTab
          auditLogs={auditLogs}
          auditLimit={auditLimit}
          auditSearch={auditSearch}
          onAuditSearchChange={setAuditSearch}
          auditVerdictFilter={auditVerdictFilter}
          onAuditVerdictFilterChange={setAuditVerdictFilter}
          loading={loading}
          loadingMoreAudit={loadingMoreAudit}
          onRefresh={loadData}
          onLoadMore={handleLoadMoreAudit}
          replayResults={replayResults}
          replayingIds={replayingIds}
          onReplayDecision={handleReplayDecision}
        />
      )}
    </div>
  );
}
