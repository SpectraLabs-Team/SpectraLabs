'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  DollarSign,
  Layers,
  Mail,
  Play,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge, ErrorNote, GlassCard, Spinner } from '@/components/ui/primitives';
import { cn, formatCurrency, formatNumber, formatPercent } from '@/lib/utils';
import type { paths } from '@/lib/generated/engine-api';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';

type GapReportDetail = paths['/api/v1/paper/gap/reports/{id}']['get']['responses']['200']['content']['application/json'];
type GapReportSummary = paths['/api/v1/paper/gap/reports']['get']['responses']['200']['content']['application/json'][number];

interface Props {
  strategyId?: string;
  runId?: string;
  readOnly?: boolean;
}

interface GapDigest {
  workspace_id: string;
  period_start: string;
  period_end: string;
  total_reports: number;
  total_warnings: number;
  total_breaches: number;
  max_tracking_error_pct: number;
  max_slippage_drift_bps: number;
  max_timing_latency_ms: number;
  warnings: Array<{
    report_id: string;
    strategy_id: string;
    code: string;
    severity: string;
    message: string;
    metric_name: string;
    threshold: number;
    actual_value: number;
    created_at: string;
  }>;
}

export function BacktestToPaperGap({ strategyId, runId, readOnly = false }: Props) {
  const [reports, setReports] = useState<GapReportSummary[]>([]);
  const [selectedReport, setSelectedReport] = useState<GapReportDetail | null>(null);
  const [digest, setDigest] = useState<GapDigest | null>(null);
  const [dispatchingDigest, setDispatchingDigest] = useState(false);
  const [digestDispatchResult, setDigestDispatchResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Execution verification tolerance thresholds
  const [maxSlippageBps, setMaxSlippageBps] = useState(10.0);
  const [maxTrackingErrorPct, setMaxTrackingErrorPct] = useState(3.0);
  const [minFillRatio, setMinFillRatio] = useState(0.95);
  const [showConfig, setShowConfig] = useState(false);

  // Forward Live Paper Monitoring session (user-chosen duration in days)
  const [monitorDays, setMonitorDays] = useState<number>(2);
  const [monitorSymbol, setMonitorSymbol] = useState<string>('AAPL');
  const [monitorSession, setMonitorSession] = useState<{
    symbol: string;
    days: number;
    startedAt: number;
    endsAt: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const effectiveStrategyId = strategyId || runId;
  const monitorStorageKey = `spectra_gap_monitor_${effectiveStrategyId || 'workspace'}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(monitorStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.startedAt === 'number' && typeof parsed.endsAt === 'number') {
          setMonitorSession(parsed);
        }
      }
    } catch {}
  }, [monitorStorageKey]);

  useEffect(() => {
    if (!monitorSession) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, [monitorSession]);

  const startMonitoring = () => {
    const startedAt = Date.now();
    const endsAt = startedAt + monitorDays * 86_400_000;
    const next = {
      symbol: monitorSymbol.trim().toUpperCase() || 'AAPL',
      days: monitorDays,
      startedAt,
      endsAt,
    };
    setMonitorSession(next);
    setNowMs(startedAt);
    try {
      window.localStorage.setItem(monitorStorageKey, JSON.stringify(next));
    } catch {}
  };

  const stopMonitoring = () => {
    setMonitorSession(null);
    try {
      window.localStorage.removeItem(monitorStorageKey);
    } catch {}
  };

  const parityScore = useMemo(() => {
    if (!selectedReport) return null;
    const trackingPenalty = Math.min(40, (selectedReport.tracking_error_pct || 0) * 10);
    const slippagePenalty = Math.min(30, (selectedReport.mean_slippage_drift_bps || 0) * 2);
    const fillPenalty = Math.min(30, Math.max(0, (1 - (selectedReport.fill_ratio || 1)) * 100));
    const finalScore = Math.max(0, Math.round(100 - trackingPenalty - slippagePenalty - fillPenalty));
    const grade =
      finalScore >= 92 ? 'A+' : finalScore >= 85 ? 'A' : finalScore >= 75 ? 'B' : finalScore >= 60 ? 'C' : 'F';
    const tone =
      finalScore >= 85 ? 'text-profit' : finalScore >= 75 ? 'text-amber-500' : 'text-loss';
    return {
      score: finalScore,
      grade,
      tone,
      trackingPenalty: Number(trackingPenalty.toFixed(1)),
      slippagePenalty: Number(slippagePenalty.toFixed(1)),
      fillPenalty: Number(fillPenalty.toFixed(1)),
    };
  }, [selectedReport]);

  const cumulativeGapSeries = useMemo(() => {
    const trades = (selectedReport?.report as { matched_trades?: Array<{ gap_bps?: number; symbol?: string; date?: string; backtest_price?: number; paper_price?: number; slippage_bps?: number; qty?: number; side?: string; latency_ms?: number }> } | undefined)?.matched_trades;
    if (!Array.isArray(trades) || trades.length === 0) return [];
    let cumGap = 0;
    let cumSlippageCost = 0;
    return trades.map((t: any, idx: number) => {
      cumGap += Number(t.pnl_gap ?? 0);
      cumSlippageCost += Math.abs(Number(t.price_delta ?? 0) * Number(t.qty ?? 0));
      return {
        trade: `#${idx + 1} ${t.symbol ?? ''}`.trim(),
        cumGap: Number(cumGap.toFixed(2)),
        slippageCost: Number(cumSlippageCost.toFixed(2)),
      };
    });
  }, [selectedReport]);

  const loadDigest = useCallback(async () => {
    try {
      const res = await fetch('/api/engine/api/v1/paper/gap/digest');
      if (res.ok) {
        const d = (await res.json()) as GapDigest;
        setDigest(d);
      }
    } catch {}
  }, []);

  const handleDispatchDigest = async () => {
    setDispatchingDigest(true);
    setDigestDispatchResult(null);
    try {
      const res = await fetch('/api/engine/api/v1/paper/gap/digest/dispatch', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const statusMsg =
        data.status === 'nothing_to_send'
          ? 'No warnings or breaches in the last 24h — no email needed.'
          : data.status === 'already_sent'
          ? `Digest already sent for this window (${data.warning_count} warnings, ${data.breach_count} breaches).`
          : data.status === 'alerts_off'
          ? 'Email alerts are disabled in Notification Settings.'
          : data.status === 'failed'
          ? 'Email delivery failed — check Notification Settings.'
          : `Digest queued for email delivery (${data.warning_count} warnings, ${data.breach_count} breaches).`;
      setDigestDispatchResult(statusMsg);
      loadDigest();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to dispatch gap digest');
    } finally {
      setDispatchingDigest(false);
    }
  };

  const loadDetail = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/engine/api/v1/paper/gap/reports/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as GapReportDetail;
      setSelectedReport(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load report detail');
    }
  }, []);

  const runAnalysis = useCallback(async () => {
    setAnalyzing(true);
    setError(null);
    try {
      const targetStrat = effectiveStrategyId || '00000000-0000-0000-0000-000000000000';
      const res = await fetch('/api/engine/api/v1/paper/gap/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          strategy_id: targetStrat,
          backtest_run_id: runId || (effectiveStrategyId ? effectiveStrategyId : undefined),
          max_slippage_drift_bps: maxSlippageBps,
          max_timing_latency_ms: 1000.0,
          max_tracking_error_pct: maxTrackingErrorPct,
          min_fill_ratio: minFillRatio,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as GapReportDetail;
      setSelectedReport(data);
      // Reload reports list
      const url = effectiveStrategyId
        ? `/api/engine/api/v1/paper/gap/reports?strategy_id=${encodeURIComponent(effectiveStrategyId)}`
        : '/api/engine/api/v1/paper/gap/reports';
      const repRes = await fetch(url);
      if (repRes.ok) {
        const reps = (await repRes.json()) as GapReportSummary[];
        setReports(reps);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  }, [effectiveStrategyId, maxSlippageBps, maxTrackingErrorPct, minFillRatio, runId]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    loadDigest();
    try {
      const url = effectiveStrategyId
        ? `/api/engine/api/v1/paper/gap/reports?strategy_id=${encodeURIComponent(effectiveStrategyId)}`
        : '/api/engine/api/v1/paper/gap/reports';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as GapReportSummary[];
      setReports(data);
      if (data.length > 0) {
        setSelectedReport((prev) => {
          if (!prev) loadDetail(data[0].id);
          return prev;
        });
      } else if (readOnly) {
        // Auto-run analysis if readOnly and no reports exist yet
        runAnalysis();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load gap reports');
    } finally {
      setLoading(false);
    }
  }, [effectiveStrategyId, loadDetail, loadDigest, readOnly, runAnalysis]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">Backtest-to-Paper Gap Analysis</h2>
            {readOnly && (
              <Badge tone="neutral" className="text-[10px]">
                Read-Only
              </Badge>
            )}
          </div>
          <p className="text-xs text-ink/60">
            Compare trade fills, slippage, price drift and P&L between paper execution and backtests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadReports}
            disabled={loading || analyzing}
            className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', (loading || analyzing) && 'animate-spin')} /> Refresh
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => setShowConfig(!showConfig)}
                className="btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Thresholds</span>
              </button>
              <button
                type="button"
                onClick={runAnalysis}
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 transition disabled:opacity-45 flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> {analyzing ? 'Analyzing...' : 'Run Gap Comparison'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Forward Live Paper Monitoring Window */}
      {!readOnly && (
        <GlassCard className="p-4 border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                <CalendarClock className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-ink">Forward Live Paper Monitoring Window</h3>
                <p className="mt-0.5 text-[11.5px] text-ink/60">
                  Test your strategy on live market data for a chosen duration (e.g. 2 days) before risking real capital, then compare actual fills vs. backtest.
                </p>
              </div>
            </div>

            {!monitorSession ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={monitorSymbol}
                  onChange={(e) => setMonitorSymbol(e.target.value.toUpperCase())}
                  placeholder="Symbol (AAPL)"
                  className="w-24 rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                  aria-label="Monitoring target symbol"
                />
                <select
                  value={monitorDays}
                  onChange={(e) => setMonitorDays(Number(e.target.value))}
                  className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
                  aria-label="Monitoring duration in days"
                >
                  <option value={1}>1 Day Monitor</option>
                  <option value={2}>2 Days Monitor</option>
                  <option value={5}>5 Days Monitor</option>
                  <option value={14}>14 Days Monitor</option>
                  <option value={30}>30 Days Monitor</option>
                </select>
                <button
                  type="button"
                  onClick={startMonitoring}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 transition disabled:opacity-45 flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <Play className="h-3.5 w-3.5" /> Start {monitorDays}d Live Monitor
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-right font-mono text-[11px]">
                  <span className="font-semibold text-profit">
                    {nowMs >= monitorSession.endsAt ? 'Window Complete' : 'Monitoring Live'} · {monitorSession.symbol} ({monitorSession.days}d)
                  </span>
                  <div className="text-ink/55">
                    {(() => {
                      const total = Math.max(1, monitorSession.endsAt - monitorSession.startedAt);
                      const elapsed = Math.min(total, Math.max(0, nowMs - monitorSession.startedAt));
                      const pct = Math.round((elapsed / total) * 100);
                      const remHrs = Math.max(0, Math.ceil((monitorSession.endsAt - nowMs) / 3_600_000));
                      return `${pct}% elapsed · ${remHrs}h remaining`;
                    })()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={runAnalysis}
                  disabled={analyzing}
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  Check Fills &amp; Compare
                </button>
                <button
                  type="button"
                  onClick={stopMonitoring}
                  className="inline-flex items-center gap-1 rounded-lg border border-loss/30 bg-loss/10 px-2.5 py-1.5 text-xs font-medium text-loss hover:bg-loss/20"
                >
                  <Square className="h-3 w-3" /> Stop
                </button>
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {/* Threshold Configuration Drawer */}
      {showConfig && !readOnly && (
        <GlassCard className="p-4 border border-accent/20 bg-accent/[0.02]">
          <div className="flex items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-accent" />
              <h3 className="text-xs font-semibold text-ink">Execution Verification Tolerances</h3>
            </div>
            <span className="text-[11px] font-mono text-ink/50">SEBI / Quant Parity Presets</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] text-ink/60 mb-1">Max Slippage Drift (bps)</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="50"
                  step="0.5"
                  value={maxSlippageBps}
                  onChange={(e) => setMaxSlippageBps(parseFloat(e.target.value) || 10)}
                  className="w-full rounded border border-ink/15 bg-panel px-2.5 py-1 text-xs font-mono text-ink"
                />
                <span className="text-xs font-mono text-ink/50">bps</span>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-ink/60 mb-1">Max Tracking Error (%)</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min="0.5"
                  max="20"
                  step="0.5"
                  value={maxTrackingErrorPct}
                  onChange={(e) => setMaxTrackingErrorPct(parseFloat(e.target.value) || 3)}
                  className="w-full rounded border border-ink/15 bg-panel px-2.5 py-1 text-xs font-mono text-ink"
                />
                <span className="text-xs font-mono text-ink/50">%</span>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-ink/60 mb-1">Min Fill Ratio (%)</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min="50"
                  max="100"
                  step="1"
                  value={Math.round(minFillRatio * 100)}
                  onChange={(e) => setMinFillRatio((parseFloat(e.target.value) || 95) / 100)}
                  className="w-full rounded border border-ink/15 bg-panel px-2.5 py-1 text-xs font-mono text-ink"
                />
                <span className="text-xs font-mono text-ink/50">%</span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={runAnalysis}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-accent/90 disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" /> Apply &amp; Re-run Verification
            </button>
          </div>
        </GlassCard>
      )}

      {/* Daily Gap Warning Digest Card (M10) */}
      <GlassCard className="p-4 border-ink/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle className={cn('h-4 w-4', (digest?.total_breaches ?? 0) > 0 ? 'text-loss animate-pulse' : (digest?.total_warnings ?? 0) > 0 ? 'text-amber-500' : 'text-emerald-500')} />
            <div>
              <h3 className="text-xs font-semibold text-ink">Daily Gap Warning Digest (Workspace 24h)</h3>
              <p className="text-[11px] text-ink/60">
                {digest
                  ? `${digest.total_reports} reports analyzed · ${digest.total_warnings} warnings · ${digest.total_breaches} breaches`
                  : 'Monitoring workspace backtest-to-paper execution drift'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDispatchDigest}
            disabled={dispatchingDigest}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface/80 px-2.5 py-1 text-xs font-medium text-ink shadow-xs hover:bg-surface disabled:opacity-50"
          >
            <Mail className="h-3.5 w-3.5" />
            <span>{digestDispatchResult ? digestDispatchResult : dispatchingDigest ? 'Delivering...' : 'Deliver Digest via Email'}</span>
          </button>
        </div>

        {digest && (digest.total_warnings > 0 || digest.total_breaches > 0) && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg bg-surface/60 p-2.5 border border-ink/5 text-xs">
              <span className="text-ink/60">Max Slippage Drift</span>
              <p className="font-mono font-semibold text-ink">{digest.max_slippage_drift_bps.toFixed(1)} bps</p>
            </div>
            <div className="rounded-lg bg-surface/60 p-2.5 border border-ink/5 text-xs">
              <span className="text-ink/60">Max Tracking Error</span>
              <p className="font-mono font-semibold text-ink">{digest.max_tracking_error_pct.toFixed(2)}%</p>
            </div>
          </div>
        )}
      </GlassCard>

      {error && <ErrorNote>{error}</ErrorNote>}

      {selectedReport && (
        <div className="space-y-6">
          {/* Execution Parity & Realism Scorecard Banner */}
          {parityScore && (
            <GlassCard className="p-4 border-l-4 border-l-accent bg-panel/40">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10">
                    <ShieldCheck className="h-6 w-6 text-accent" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">Execution Parity Scorecard</span>
                      <span className={`font-mono text-sm font-bold ${parityScore.tone}`}>
                        Grade {parityScore.grade} ({parityScore.score}/100)
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink/60">
                      {parityScore.score >= 85
                        ? 'High execution fidelity: Model assumptions closely mirror live fill telemetry with minimal friction.'
                        : parityScore.score >= 70
                        ? 'Moderate execution gap: Slippage or fill ratio drift detected; review trade-by-trade breakdown below.'
                        : 'Significant execution divergence: Alpha decay or fee divergence exceeds modeled bounds.'}
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-ink/65">
                      Score Formula: 100 − {parityScore.trackingPenalty} (tracking error) − {parityScore.slippagePenalty} (slippage drift) − {parityScore.fillPenalty} (missed fills) = <strong>{parityScore.score}/100</strong>
                      <span className="ml-2 text-ink/45">(Scale: ≥92 A+ · ≥85 A · ≥75 B · ≥60 C)</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <div className="rounded-lg border border-ink/10 bg-panel/80 px-2.5 py-1 text-center">
                    <span className="block text-[10px] text-ink/40 uppercase">Tolerance Check</span>
                    <span className="font-semibold text-ink">
                      {selectedReport.alert_status === 'normal' ? 'Compliant' : 'Breached'}
                    </span>
                  </div>
                </div>
              </div>
            </GlassCard>
          )}

          {/* Top Status & Key Metrics */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <GlassCard className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-4">
              <div className="flex items-center justify-between text-xs text-ink/60">
                <span>Alert Status</span>
                {selectedReport.alert_status === 'normal' && (
                  <Badge tone="profit" className="text-[10px]">
                    <CheckCircle2 className="mr-1 h-3 w-3 inline" /> Normal
                  </Badge>
                )}
                {selectedReport.alert_status === 'warning' && (
                  <Badge tone="caution" className="text-[10px]">
                    <AlertTriangle className="mr-1 h-3 w-3 inline" /> Warning
                  </Badge>
                )}
                {selectedReport.alert_status === 'breach' && (
                  <Badge tone="loss" className="text-[10px]">
                    <AlertCircle className="mr-1 h-3 w-3 inline" /> Breach
                  </Badge>
                )}
              </div>
              <div className="mt-2 text-xl font-bold font-mono text-ink">
                {selectedReport.alert_status.toUpperCase()}
              </div>
              <p className="mt-1 text-[11px] text-ink/50"><MetricLabel metric="tracking_error">Tracking error</MetricLabel> {formatPercent(selectedReport.tracking_error_pct / 100)}</p>
            </GlassCard>

            <GlassCard className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-4">
              <div className="flex items-center justify-between text-xs text-ink/60">
                <span className="inline-flex items-center gap-1">Total P&L Gap <InfoTip metric="pnl_gap" /></span>
                <DollarSign className="h-4 w-4 text-ink/40" />
              </div>
              <div className={cn('mt-2 text-xl font-bold font-mono', selectedReport.total_pnl_gap >= 0 ? 'text-profit' : 'text-loss')}>
                {formatCurrency(selectedReport.total_pnl_gap)}
              </div>
              <p className="mt-1 text-[11px] text-ink/50">Paper vs backtest P&L discrepancy</p>
            </GlassCard>

            <GlassCard className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-4">
              <div className="flex items-center justify-between text-xs text-ink/60">
                <span className="inline-flex items-center gap-1">Mean Slippage Drift <InfoTip metric="slippage_drift" /></span>
                <TrendingDown className="h-4 w-4 text-ink/40" />
              </div>
              <div className="mt-2 text-xl font-bold font-mono text-ink">
                {selectedReport.mean_slippage_drift_bps.toFixed(2)} bps
              </div>
              <p className="mt-1 text-[11px] text-ink/50">Realized vs modeled spread</p>
            </GlassCard>

            <GlassCard className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-4">
              <div className="flex items-center justify-between text-xs text-ink/60">
                <span className="inline-flex items-center gap-1">Fill Ratio <InfoTip metric="orders_fills" /></span>
                <CheckCircle2 className="h-4 w-4 text-ink/40" />
              </div>
              <div className="mt-2 text-xl font-bold font-mono text-ink">
                {formatPercent(selectedReport.fill_ratio)}
              </div>
              <p className="mt-1 text-[11px] text-ink/50">Matched execution volume</p>
            </GlassCard>
          </div>

          {/* Gap Attribution Waterfall Breakdown */}
          <GlassCard className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-5">
            <h3 className="text-sm font-semibold text-ink">Gap Attribution by Cause</h3>
            <p className="text-xs text-ink/60">Decomposition of dollar difference between paper execution and backtest simulation.</p>

            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/60">Transaction Costs <InfoTip metric="fees" label="Transaction Costs" /></span>
                <div className="mt-1 text-base font-semibold font-mono text-ink">
                  {formatCurrency(selectedReport.cost_gap)}
                </div>
                <span className="text-[10px] text-ink/40">Fees & borrow delta</span>
              </div>

              <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/60">Slippage & Spread <InfoTip metric="slippage" label="Slippage & Spread" /></span>
                <div className="mt-1 text-base font-semibold font-mono text-ink">
                  {formatCurrency(selectedReport.slippage_gap)}
                </div>
                <span className="text-[10px] text-ink/40">Realized market impact</span>
              </div>

              <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/60">Order Timing Drift <InfoTip metric="timing_latency" label="Order Timing Drift" /></span>
                <div className="mt-1 text-base font-semibold font-mono text-ink">
                  {formatCurrency(selectedReport.timing_delay_gap)}
                </div>
                <span className="text-[10px] text-ink/40">Price drift before fill</span>
              </div>

              <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/60">Missed / Unfilled <InfoTip metric="missed_fills" label="Missed / Unfilled" /></span>
                <div className="mt-1 text-base font-semibold font-mono text-ink">
                  {formatCurrency(selectedReport.missed_fills_gap)}
                </div>
                <span className="text-[10px] text-ink/40">Rejections & partials</span>
              </div>
            </div>
          </GlassCard>

          {/* Cumulative P&L Divergence History Chart */}
          {cumulativeGapSeries.length > 0 && (
            <GlassCard className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-5">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-ink">Cumulative Backtest vs. Paper P&amp;L Gap History</h3>
                <p className="text-xs text-ink/60">
                  Tracks how dollar P&amp;L divergence and cumulative slippage friction evolve across matched trades.
                </p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={cumulativeGapSeries} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="trade" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                    <Tooltip formatter={(v: any) => [`$${Number(v).toFixed(2)}`, '']} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="cumGap"
                      name="Cumulative P&L Gap ($)"
                      stroke="#0ea5e9"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="slippageCost"
                      name="Cumulative Slippage Cost ($)"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </GlassCard>
          )}

          {/* Trade-by-trade alignment table */}
          {Array.isArray((selectedReport.report as { matched_trades?: unknown[] } | undefined)?.matched_trades) && (
            <GlassCard className="overflow-hidden p-0">
              <div className="border-b border-ink/[0.06] px-5 py-3.5">
                <h3 className="text-sm font-semibold text-ink">Matched Trade Comparisons</h3>
                <p className="text-xs text-ink/60">Trade-by-trade fill price and P&amp;L divergence across workspace paper trades.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-ink/[0.06] bg-ink/[0.02] text-ink/60">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Symbol</th>
                      <th className="px-4 py-2.5 font-medium">Side</th>
                      <th className="px-4 py-2.5 font-medium text-right">Qty</th>
                      <th className="px-4 py-2.5 font-medium text-right">Paper Price</th>
                      <th className="px-4 py-2.5 font-medium text-right">Backtest Price</th>
                      <th className="px-4 py-2.5 font-medium text-right"><span className="inline-flex items-center gap-1">Price Delta <InfoTip metric="slippage_drift" label="Price Delta" /></span></th>
                      <th className="px-4 py-2.5 font-medium text-right"><span className="inline-flex items-center gap-1">P&L Gap <InfoTip metric="pnl_gap" label="P&L Gap" /></span></th>
                      <th className="px-4 py-2.5 font-medium text-right">Parity Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/[0.04]">
                    {(((selectedReport.report as { matched_trades?: Array<{ symbol: string; side: string; qty: number; paper_price: number; backtest_price: number; price_delta: number; pnl_gap: number }> } | undefined)?.matched_trades) ?? []).map((t, idx) => (
                      <tr key={idx} className="hover:bg-ink/[0.02]">
                        <td className="px-4 py-2 font-mono font-medium text-ink">{t.symbol}</td>
                        <td className="px-4 py-2">
                          <span className={cn('font-semibold uppercase text-[10px]', t.side === 'buy' ? 'text-profit' : 'text-loss')}>
                            {t.side}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-ink/80">{formatNumber(t.qty)}</td>
                        <td className="px-4 py-2 text-right font-mono text-ink">{formatCurrency(t.paper_price)}</td>
                        <td className="px-4 py-2 text-right font-mono text-ink/70">{formatCurrency(t.backtest_price)}</td>
                        <td className={cn('px-4 py-2 text-right font-mono font-medium', t.price_delta > 0 ? 'text-loss' : 'text-profit')}>
                          {t.price_delta > 0 ? `+${t.price_delta.toFixed(4)}` : t.price_delta.toFixed(4)}
                        </td>
                        <td className={cn('px-4 py-2 text-right font-mono font-semibold', t.pnl_gap >= 0 ? 'text-profit' : 'text-loss')}>
                          {formatCurrency(t.pnl_gap)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <span className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-mono font-medium', Math.abs(t.price_delta || 0) <= 0.05 ? 'bg-profit/10 text-profit' : 'bg-amber-500/10 text-amber-500')}>
                            {Math.abs(t.price_delta || 0) <= 0.05 ? 'Aligned' : 'Drifted'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* Comprehensive Empty State */}
      {!selectedReport && !loading && (
        <GlassCard className="p-8 text-center border-dashed border-[#DDE5DF] dark:border-ink/20 bg-white dark:bg-panel">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Scale className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-ink">Execution Parity &amp; Gap Verification</h3>
          <p className="mx-auto mt-2 max-w-lg text-xs text-ink/60">
            Verify execution fidelity before deploying real capital. The Backtest-to-Paper Gap engine decomposes slippage, market impact, exchange fee delta, and timing drift between simulated backtest assumptions and actual fill telemetry.
          </p>
          <div className="mx-auto mt-6 flex max-w-md justify-center gap-4 text-left text-xs font-mono text-ink/70">
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Real Slippage Drift</div>
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Tracking Error %</div>
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Fill Realism</div>
          </div>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={runAnalysis}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 transition disabled:opacity-45 inline-flex items-center gap-2 px-4 py-2 text-xs"
            >
              {analyzing ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {analyzing ? 'Verifying Telemetry...' : 'Run Real Parity Verification'}
            </button>
          </div>
        </GlassCard>
      )}
    </div>
  );
}
