'use client';

import { useState, useEffect, useCallback, useId, useRef } from 'react';
import { RiskDisclaimerBanner } from '@/components/ui/RiskDisclaimerBanner';
import { DataFreshnessBadge } from '@/components/ui/DataFreshnessBadge';
import {
  Sliders,
  Play,
  RotateCcw,
  ShieldCheck,
  Lock,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Info,
  Clock,
  Layers,
  Sparkles,
  TrendingUp,
  Percent,
  Download,
  FileText,
} from 'lucide-react';
import {
  listSweeps,
  getSweep,
  queueSweep,
  listWalkForwards,
  getWalkForward,
  queueWalkForward,
  computeOverfitting,
  listHoldouts,
  getHoldout,
  sealHoldout,
  evaluateHoldout,
  type OptimizationSweep,
  type SweepDetail,
  type WalkForwardReport,
  type OverfittingMetrics,
  type HoldoutVault,
  type HoldoutDetail,
} from '@/lib/optimization';
import { listDatasets, type DatasetVersion } from '@/lib/backtests';
import { LiveMarketRangePicker } from './LiveMarketRangePicker';
import { listStrategies, type StrategySummary } from '@/lib/strategies';
import { cn } from '@/lib/utils';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import { RunReports } from '@/components/studio/RunReports';
import { useSubscriptionTier } from '@/lib/useSubscriptionTier';

import { getHeatmapStyle } from './optimization/heatmap';

export function OptimizationLab() {
  const { limits } = useSubscriptionTier();
  const [activeTab, setActiveTab] = useState<'sweeps' | 'walkforward' | 'overfitting' | 'holdout'>('sweeps');
  const [datasets, setDatasets] = useState<DatasetVersion[]>([]);
  const [strategies, setStrategies] = useState<StrategySummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sweeps State
  const [sweeps, setSweeps] = useState<OptimizationSweep[]>([]);
  const [selectedSweepId, setSelectedSweepId] = useState<string | null>(null);
  const [selectedSweepDetail, setSelectedSweepDetail] = useState<SweepDetail | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ x: number; y: number } | null>(null);
  const [copiedParams, setCopiedParams] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }, []);
  // Bumped after an export so the saved-report list reloads (M16).
  const [reportsRefresh, setReportsRefresh] = useState(0);
  const refreshReportsSoon = () => setTimeout(() => setReportsRefresh((n) => n + 1), 1500);
  const [sweepDatasetId, setSweepDatasetId] = useState<string>('');
  const [sweepStrategy, setSweepStrategy] = useState<string>('sma_cross');
  const [sweepParamGridText, setSweepParamGridText] = useState<string>(
    JSON.stringify({ fast: [5, 10, 15, 20], slow: [25, 30, 40, 50] }, null, 2)
  );
  const [sweepMethod, setSweepMethod] = useState<'grid' | 'random'>('grid');
  const [sweepObjective, setSweepObjective] = useState<'sharpe' | 'total_return'>('sharpe');
  const [sweepMaxTrials, setSweepMaxTrials] = useState<number>(16);

  // Walk-Forward State
  const [reports, setReports] = useState<WalkForwardReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<WalkForwardReport | null>(null);
  const [wfTrainSize, setWfTrainSize] = useState<number>(200);
  const [wfTestSize, setWfTestSize] = useState<number>(50);
  const [wfMode, setWfMode] = useState<'rolling' | 'anchored'>('rolling');

  // Overfitting Diagnostic State
  const [overfittingResult, setOverfittingResult] = useState<OverfittingMetrics | null>(null);
  const [simTrials, setSimTrials] = useState<number>(25);
  const [simObs, setSimObs] = useState<number>(120);

  // Holdout Vault State
  const [holdouts, setHoldouts] = useState<HoldoutVault[]>([]);
  const [selectedHoldoutId, setSelectedHoldoutId] = useState<string | null>(null);
  const [selectedHoldoutDetail, setSelectedHoldoutDetail] = useState<HoldoutDetail | null>(null);
  const [sealName, setSealName] = useState<string>('');
  const [sealBudget, setSealBudget] = useState<number>(5);
  const [sealNotes, setSealNotes] = useState<string>('');
  const [holdoutSucceededOnly, setHoldoutSucceededOnly] = useState<boolean>(true);
  const [holdoutStrategy, setHoldoutStrategy] = useState<string>('buy_and_hold');
  const [holdoutEvalStrategies, setHoldoutEvalStrategies] = useState<Record<string, string>>({});

  const sweepDatasetSelectId = useId();
  const sweepStrategySelectId = useId();
  const sweepSearchMethodSelectId = useId();
  const sweepMaxTrialsInputId = useId();
  const sweepParamGridTextareaId = useId();
  const wfDatasetSelectId = useId();
  const wfStrategySelectId = useId();
  const wfTrainSizeInputId = useId();
  const wfTestSizeInputId = useId();
  const wfModeSelectId = useId();
  const simTrialsInputId = useId();
  const simObsInputId = useId();
  const sealNameInputId = useId();
  const sealDatasetSelectId = useId();
  const sealBudgetInputId = useId();
  const sealNotesTextareaId = useId();
  const holdoutStrategySelectId = useId();

  const refreshSweeps = useCallback(() => {
    listSweeps()
      .then((items) => {
        setSweeps(items);
        if (items.length > 0 && !selectedSweepId) {
          setSelectedSweepId(items[0].id);
        }
      })
      .catch((e: Error) => setError(e.message));
  }, [selectedSweepId]);

  const refreshWalkForwards = useCallback(() => {
    listWalkForwards()
      .then((items) => {
        setReports(items);
        if (items.length > 0 && !selectedReportId) {
          setSelectedReportId(items[0].id);
        }
      })
      .catch(() => {});
  }, [selectedReportId]);

  const refreshHoldouts = useCallback(() => {
    listHoldouts()
      .then((items) => {
        setHoldouts(items);
        if (items.length > 0 && !selectedHoldoutId) {
          setSelectedHoldoutId(items[0].id);
        }
      })
      .catch(() => {});
  }, [selectedHoldoutId]);

  // Initial load
  useEffect(() => {
    listDatasets().then((items) => {
      setDatasets(items);
      if (items.length > 0) {
        setSweepDatasetId(items[0].id);
      }
    }).catch(() => {});

    listStrategies().then((items) => {
      setStrategies(items);
    }).catch(() => {});

    refreshSweeps();
    refreshWalkForwards();
    refreshHoldouts();
  }, [refreshSweeps, refreshWalkForwards, refreshHoldouts]);

  useEffect(() => {
    if (selectedSweepId) {
      getSweep(selectedSweepId)
        .then(setSelectedSweepDetail)
        .catch(() => setSelectedSweepDetail(null));
    }
  }, [selectedSweepId]);

  useEffect(() => {
    if (selectedReportId) {
      getWalkForward(selectedReportId)
        .then(setSelectedReport)
        .catch(() => setSelectedReport(null));
    }
  }, [selectedReportId]);

  useEffect(() => {
    if (selectedHoldoutId) {
      getHoldout(selectedHoldoutId)
        .then(setSelectedHoldoutDetail)
        .catch(() => setSelectedHoldoutDetail(null));
    }
  }, [selectedHoldoutId]);

  // Queue parameter sweep
  const handleQueueSweep = async () => {
    if (!sweepDatasetId) {
      setError('Please select or upload a dataset in Data Studio first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const grid = JSON.parse(sweepParamGridText);
      const effectiveMaxTrials =
        limits.maxOptimizationTrials === Infinity
          ? sweepMethod === 'random'
            ? sweepMaxTrials
            : undefined
          : Math.min(sweepMaxTrials, limits.maxOptimizationTrials);
      await queueSweep({
        dataset_version_id: sweepDatasetId,
        strategy: sweepStrategy,
        param_grid: grid,
        method: effectiveMaxTrials !== undefined && sweepMethod === 'grid' ? 'random' : sweepMethod,
        max_trials: effectiveMaxTrials,
        objective: sweepObjective,
      });
      refreshSweeps();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Invalid parameters');
    } finally {
      setLoading(false);
    }
  };

  // Queue walk forward
  const handleQueueWalkForward = async () => {
    if (!sweepDatasetId) {
      setError('Please select or upload a dataset in Data Studio first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const grid = JSON.parse(sweepParamGridText);
      await queueWalkForward({
        dataset_version_id: sweepDatasetId,
        strategy: sweepStrategy,
        mode: wfMode,
        train_size: Number(wfTrainSize),
        test_size: Number(wfTestSize),
        param_grid: grid,
        objective: sweepObjective,
      });
      refreshWalkForwards();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Invalid walk-forward parameters');
    } finally {
      setLoading(false);
    }
  };

  // Run live overfitting simulation
  const handleRunOverfitting = async () => {
    setLoading(true);
    try {
      // Generate synthetic trials return matrix
      const matrix: number[][] = [];
      for (let t = 0; t < simTrials; t++) {
        const row: number[] = [];
        const trueMean = (Math.random() - 0.45) * 0.002;
        const vol = 0.015 + Math.random() * 0.005;
        for (let i = 0; i < simObs; i++) {
          row.push(trueMean + (Math.random() - 0.5) * vol);
        }
        matrix.push(row);
      }
      const res = await computeOverfitting({
        returns_matrix: matrix,
        benchmark_sharpe: 0.0,
        confidence: 0.95,
      });
      setOverfittingResult(res);
      setTimeout(() => document.getElementById('overfitting-results')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not compute overfitting statistics');
    } finally {
      setLoading(false);
    }
  };

  // Seal holdout
  const handleSealHoldout = async () => {
    if (!sealName.trim()) return;
    setLoading(true);
    try {
      await sealHoldout({
        name: sealName.trim(),
        dataset_version_id: sweepDatasetId,
        budget: Number(sealBudget),
        notes: sealNotes.trim(),
      });
      setSealName('');
      refreshHoldouts();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to seal holdout');
    } finally {
      setLoading(false);
    }
  };

  // Evaluate holdout
  const handleEvaluateHoldout = async (holdoutId: string) => {
    setLoading(true);
    try {
      const evalStrategy = holdoutStrategy;
      const result = await evaluateHoldout(holdoutId, { strategy: evalStrategy });
      if (result && typeof result === 'object' && 'id' in result && typeof result.id === 'string') {
        setHoldoutEvalStrategies((prev) => ({ ...prev, [result.id as string]: evalStrategy }));
      }
      if (selectedHoldoutId === holdoutId) {
        getHoldout(holdoutId).then(setSelectedHoldoutDetail);
      }
      refreshHoldouts();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Holdout evaluation failed or budget exhausted');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <RiskDisclaimerBanner id="backtest_hypothetical" />
      {/* Top Header */}
      <div className="flex flex-col gap-3 border-b border-ink/[0.08] pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink">Optimization & Statistical Validation Lab</h1>
          <p className="text-sm text-ink/60">
            Multi-parameter sweeps, walk-forward out-of-sample efficiency, and Bailey &amp; López de Prado overfitting defense.
          </p>
        </div>

        {/* Tab navigation pills */}
        <div className="flex w-fit max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-ink/[0.08] bg-white dark:bg-panel p-1">
          <button
            type="button"
            onClick={() => setActiveTab('sweeps')}
            className={cn(
              'flex whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
              activeTab === 'sweeps' ? 'bg-emerald-900 text-white dark:bg-emerald-700 shadow-sm' : 'text-ink/60 hover:text-ink'
            )}
          >
            <Sliders className="h-3.5 w-3.5" />
            Parameter Sweeps
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('walkforward')}
            className={cn(
              'flex whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
              activeTab === 'walkforward' ? 'bg-emerald-900 text-white dark:bg-emerald-700 shadow-sm' : 'text-ink/60 hover:text-ink'
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            Walk-Forward
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overfitting')}
            className={cn(
              'flex whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
              activeTab === 'overfitting' ? 'bg-emerald-900 text-white dark:bg-emerald-700 shadow-sm' : 'text-ink/60 hover:text-ink'
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Overfitting (PSR / DSR)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('holdout')}
            className={cn(
              'flex whitespace-nowrap items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
              activeTab === 'holdout' ? 'bg-emerald-900 text-white dark:bg-emerald-700 shadow-sm' : 'text-ink/60 hover:text-ink'
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Holdout Vault
          </button>
        </div>
      </div>

      {/* Clear 4-Mode Guide Strip */}
      <div className="hidden md:grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            id: 'sweeps' as const,
            title: '1. Parameter Sweeps',
            desc: 'Test parameter combinations (Grid or Random) and visualize sensitivity heatmaps.',
          },
          {
            id: 'walkforward' as const,
            title: '2. Walk-Forward',
            desc: 'Roll train/test windows to check whether parameters generalize out-of-sample.',
          },
          {
            id: 'overfitting' as const,
            title: '3. Overfitting (PSR / DSR)',
            desc: 'Measure Deflated Sharpe & PBO to catch false discoveries from searching many trials.',
          },
          {
            id: 'holdout' as const,
            title: '4. Holdout Vault',
            desc: 'Seal an untouched dataset with a strict run budget for final blind validation.',
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={cn(
              'rounded-xl border p-3 text-left transition',
              activeTab === item.id
                ? 'border-emerald-900/40 dark:border-emerald-500/40/40 bg-emerald-900/[0.06]'
                : 'border-ink/[0.08] bg-white dark:bg-zinc-900/60 hover:border-ink/20'
            )}
          >
            <p className="text-xs font-semibold text-ink">{item.title}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-ink/60">{item.desc}</p>
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError('')}
            className="shrink-0 rounded p-0.5 hover:bg-rose-500/20"
          >
            ×
          </button>
        </div>
      )}

      {/* TAB 1: PARAMETER SWEEPS */}
      {activeTab === 'sweeps' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Controls & Queue form */}
          <div className="space-y-4 lg:col-span-4">
            <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
              <h2 className="text-sm font-semibold text-ink">New Parameter Sweep</h2>
              <p className="mt-1 text-xs text-ink/65">Run multi-trial grid or Monte Carlo random search across parameters.</p>

              <div className="mt-4 space-y-3 text-xs">
                <LiveMarketRangePicker
                  compact
                  onLoaded={(id) => setSweepDatasetId(id)}
                  onDatasetsChanged={() => {
                    listDatasets().then(setDatasets).catch(() => undefined);
                  }}
                />
                <div>
                  <label htmlFor={sweepDatasetSelectId} className="font-medium text-ink/80">Target Dataset</label>
                  <select
                    id={sweepDatasetSelectId}
                    aria-label="Target Dataset"
                    value={sweepDatasetId}
                    onChange={(e) => setSweepDatasetId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  >
                    {datasets.length === 0 ? (
                      <option value="" disabled>No datasets available — upload one in Data Studio</option>
                    ) : (
                      datasets.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.dataset_name} (v{d.version} · {d.row_count} bars)
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor={sweepStrategySelectId} className="font-medium text-ink/80">Strategy</label>
                  <select
                    id={sweepStrategySelectId}
                    aria-label="Strategy"
                    value={sweepStrategy}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSweepStrategy(next);
                      const templates: Record<string, string> = {
                        sma_cross: '{\n  "fast": [5, 10, 15],\n  "slow": [25, 40, 60]\n}',
                        ema_cross: '{\n  "fast": [8, 12, 20],\n  "slow": [26, 50, 100]\n}',
                        rsi_reversion: '{\n  "period": [10, 14],\n  "oversold": [25, 30],\n  "overbought": [70, 75]\n}',
                        buy_and_hold: '{\n  "allocation": [0.5, 0.95]\n}',
                      };
                      if (templates[next]) setSweepParamGridText(templates[next]);
                    }}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  >
                    <option value="sma_cross">sma_cross (Dual SMA Moving Average)</option>
                    <option value="ema_cross">ema_cross (Exponential Moving Average)</option>
                    <option value="rsi_reversion">rsi_reversion (RSI Mean Reversion)</option>
                    <option value="buy_and_hold">buy_and_hold (Benchmark)</option>
                    {strategies.map((s) => (
                      <option key={s.id} value={`custom:${s.id}`}>Custom: {s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-medium text-ink/80">Objective Metric</label>
                  <select
                    aria-label="Objective Metric"
                    value={sweepObjective}
                    onChange={(e) => setSweepObjective(e.target.value as 'sharpe' | 'total_return')}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  >
                    <option value="sharpe">Sharpe Ratio</option>
                    <option value="total_return">Total Return</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={sweepSearchMethodSelectId} className="font-medium text-ink/80">Search Method</label>
                    <select
                      id={sweepSearchMethodSelectId}
                      aria-label="Search Method"
                      value={sweepMethod}
                      onChange={(e) => setSweepMethod(e.target.value as 'grid' | 'random')}
                      className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                    >
                      <option value="grid">Grid Search</option>
                      <option value="random">Random Sampling</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={sweepMaxTrialsInputId} className="font-medium text-ink/80">Max Trials</label>
                    <input
                      id={sweepMaxTrialsInputId}
                      aria-label="Max Trials"
                      type="number"
                      value={sweepMaxTrials}
                      onChange={(e) => setSweepMaxTrials(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor={sweepParamGridTextareaId} className="font-medium text-ink/80">Parameter Grid (JSON array of values)</label>
                  <textarea
                    id={sweepParamGridTextareaId}
                    aria-label="Parameter Grid"
                    rows={4}
                    value={sweepParamGridText}
                    onChange={(e) => setSweepParamGridText(e.target.value)}
                    className="mt-1 w-full font-mono text-[11px] rounded-lg border border-ink/[0.12] bg-ink/[0.02] p-2 text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  />
                  {(() => {
                    try {
                      const parsed = JSON.parse(sweepParamGridText);
                      if (parsed && typeof parsed === 'object') {
                        const dims = Object.values(parsed)
                          .filter((v): v is unknown[] => Array.isArray(v))
                          .map((v) => v.length);
                        if (dims.length > 0) {
                          const total = dims.reduce((a, b) => a * b, 1);
                          const cap = Math.max(1, sweepMaxTrials || total);
                          const willRun = sweepMethod === 'grid' ? Math.min(total, cap) : cap;
                          return (
                            <p className="mt-1 text-[10.5px] text-ink/55">
                              {dims.join(' × ')} = <strong>{total}</strong> combinations · Max Trials ({cap}) → will run{' '}
                              <strong>{willRun}</strong> {willRun === 1 ? 'trial' : 'trials'}
                            </p>
                          );
                        }
                      }
                    } catch {
                      return <p className="mt-1 text-[10.5px] text-loss">Invalid JSON format in parameter grid.</p>;
                    }
                    return null;
                  })()}
                </div>

                <button
                  type="button"
                  onClick={handleQueueSweep}
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 py-2 font-medium text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {loading ? 'Queuing...' : 'Launch Parameter Sweep'}
                </button>
              </div>
            </div>

            {/* Sweep History List */}
            <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 shadow-xs">
              <div className="flex items-center justify-between pb-2">
                <span className="text-xs font-semibold text-ink">Sweep History</span>
                <button type="button" aria-label="Refresh sweep history" onClick={refreshSweeps} className="text-ink/60 hover:text-ink">
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {sweeps.map((s) => {
                  const ds = datasets.find((d) => d.id === s.dataset_version_id);
                  const datasetLabel = ds?.dataset_name ?? s.dataset_version_id.slice(0, 8);
                  const gridKeys = Object.keys(s.param_grid ?? {});
                  const customStrat = s.strategy_id ? strategies.find((st) => st.id === s.strategy_id)?.name : undefined;
                  const strategyLabel =
                    customStrat ??
                    (gridKeys.includes('oversold') || gridKeys.includes('overbought')
                      ? 'rsi_reversion'
                      : gridKeys.includes('allocation')
                        ? 'buy_and_hold'
                        : gridKeys.includes('fast') && gridKeys.includes('slow')
                          ? 'ma_cross'
                          : 'built-in');
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSweepId(s.id)}
                      className={cn(
                        'w-full text-left rounded-xl p-2.5 text-xs transition border',
                        selectedSweepId === s.id
                          ? 'border-emerald-900/40 dark:border-emerald-500/40 bg-emerald-900/[0.06] text-emerald-900 dark:text-emerald-400 font-medium'
                          : 'border-ink/[0.05] hover:bg-ink/[0.02] text-ink'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[11px] text-ink" title={`${strategyLabel} · ${datasetLabel}`}>
                          {strategyLabel} · <span className="font-normal text-ink/70">{datasetLabel}</span>
                        </span>
                        <span className={cn('shrink-0 px-1.5 py-0.5 rounded text-[10px]', s.status === 'succeeded' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600')}>
                          {s.status}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-ink/60 text-[11px]">
                        <span className="uppercase tracking-wider text-[9.5px] font-medium text-ink/50">{s.method}</span>
                        <span>{s.trial_count} trials · {s.objective || 'sharpe'}</span>
                        {s.best_objective != null && (
                          <span>Best SR: {s.best_objective.toFixed(2)}</span>
                        )}
                      </div>
                      {s.created_at && (
                        <div className="mt-0.5 text-[10px] text-ink/50">
                          {new Date(s.created_at).toLocaleString()}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Results: Sensitivity Heatmap & Trials Table */}
          <div className="space-y-6 lg:col-span-8">
            {selectedSweepDetail ? (
              <>
                {/* Headline Overfitting Metrics for this sweep */}
                <div className="flex items-center justify-between gap-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 flex-1">
                    <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-3.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/65 uppercase">Best Sharpe <InfoTip metric="best_sharpe" /></span>
                      <p className="mt-1 text-lg font-bold text-ink">
                        {selectedSweepDetail.sweep.best_objective?.toFixed(2) ?? '—'}
                      </p>
                      <span className="text-[10px] text-emerald-600">Trial #{selectedSweepDetail.sweep.best_trial_num ?? 1}</span>
                    </div>
                    <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-3.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/65 uppercase">Deflated Sharpe (DSR) <InfoTip metric="dsr" /></span>
                      <p className="mt-1 text-lg font-bold text-emerald-900 dark:text-emerald-400">
                        {selectedSweepDetail.sweep.dsr != null ? `${(selectedSweepDetail.sweep.dsr * 100).toFixed(1)}%` : '—'}
                      </p>
                      <span className="text-[10px] text-ink/65">Multi-testing penalized</span>
                    </div>
                    <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-3.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/65 uppercase">Probabilistic SR (PSR) <InfoTip metric="psr" /></span>
                      <p className="mt-1 text-lg font-bold text-ink">
                        {selectedSweepDetail.sweep.psr != null ? `${(selectedSweepDetail.sweep.psr * 100).toFixed(1)}%` : '—'}
                      </p>
                      <span className="text-[10px] text-ink/65">Non-normal confidence</span>
                    </div>
                    <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-3.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink/65 uppercase">CSCV PBO <InfoTip metric="pbo" /></span>
                      <p className="mt-1 text-lg font-bold text-rose-500">
                        {selectedSweepDetail.sweep.pbo != null ? `${(selectedSweepDetail.sweep.pbo * 100).toFixed(1)}%` : '—'}
                      </p>
                      <span className="text-[10px] text-ink/65">Overfitting probability</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="text-xs text-ink/60">
                    Sweep status: <span className="font-semibold text-ink">{selectedSweepDetail.sweep.status}</span> · Method: <span className="font-mono text-ink">{selectedSweepDetail.sweep.method}</span> · Trials: <span className="font-bold text-ink">{selectedSweepDetail.sweep.trial_count}</span> · Child runs: <span className="font-bold text-emerald-900 dark:text-emerald-400">{selectedSweepDetail.child_runs?.length ?? selectedSweepDetail.trials.length}</span>
                    {selectedSweepDetail.sweep.best_params && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(JSON.stringify(selectedSweepDetail.sweep.best_params, null, 2));
                          setCopiedParams(true);
                          if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                          copyTimerRef.current = setTimeout(() => setCopiedParams(false), 2000);
                        }}
                        className="ml-2 inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded border border-emerald-900/30 bg-emerald-900/10 px-2 py-0.5 text-[10px] font-medium text-emerald-900 hover:bg-emerald-900/20 dark:border-emerald-400/30 dark:text-emerald-300"
                        title="Copy best parameters JSON"
                      >
                        {copiedParams ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            Copied!
                          </>
                        ) : (
                          'Copy Best Params'
                        )}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/engine/api/v1/optimization/sweep/${selectedSweepDetail.sweep.id}/export?format=pdf`}
                      download
                      onClick={refreshReportsSoon}
                      className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
                      title="Export 1-page validation report as PDF (saved as a new version)"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Export Report (PDF)
                    </a>
                    <a
                      href={`/api/engine/api/v1/optimization/sweep/${selectedSweepDetail.sweep.id}/export?format=csv`}
                      download
                      onClick={refreshReportsSoon}
                      className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-medium text-ink shadow-xs transition hover:bg-ink/[0.04]"
                      title="Export validation report as CSV (saved as a new version)"
                    >
                      <Download className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />
                      Export (CSV)
                    </a>
                  </div>
                </div>

                <RunReports runKind="sweep" runId={selectedSweepDetail.sweep.id} refreshKey={reportsRefresh} />

                {/* 2D SENSITIVITY HEATMAP */}
                {selectedSweepDetail.sensitivity ? (
                  <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                          <Flame className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                          2D Parameter Sensitivity Heatmap
                        </h3>
                        <p className="text-xs text-ink/65">
                          Parameter stability matrix ({selectedSweepDetail.sensitivity.axis_x} vs {selectedSweepDetail.sensitivity.axis_y}). Click any cell to drill down to its child trials.
                        </p>
                      </div>
                      {selectedCell && (
                        <button
                          type="button"
                          onClick={() => setSelectedCell(null)}
                          className="rounded-md border border-emerald-900/40 dark:border-emerald-500/40/30 bg-emerald-900/10 px-2 py-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-400 hover:bg-emerald-900/20"
                        >
                          Clear drill-down ({selectedSweepDetail.sensitivity.axis_x}={selectedCell.x}, {selectedSweepDetail.sensitivity.axis_y}={selectedCell.y})
                        </button>
                      )}
                    </div>

                    <div className="mt-5 overflow-x-auto">
                      <div className="inline-block min-w-full">
                        <div className="flex flex-col items-center">
                          {/* Y-axis label */}
                          <div className="text-[11px] font-semibold text-ink/60 mb-1">
                            ↑ {selectedSweepDetail.sensitivity.axis_y}
                          </div>

                          <div className="flex">
                            {/* Y-axis values (ascending bottom-to-top to match ↑ label) */}
                            <div className="flex flex-col justify-around pr-2 text-[10px] font-mono text-ink/65">
                              {[...selectedSweepDetail.sensitivity.values_y].reverse().map((y) => (
                                <div key={y} className="h-9 flex items-center">{y}</div>
                              ))}
                            </div>

                            {/* Heatmap Grid */}
                            {(() => {
                              const flatVals = selectedSweepDetail.sensitivity.matrix
                                .flat()
                                .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
                              const minVal = flatVals.length ? Math.min(...flatVals) : 0;
                              const maxVal = flatVals.length ? Math.max(...flatVals) : 1;
                              return (
                                <div className="flex flex-col gap-1">
                                  {[...selectedSweepDetail.sensitivity.matrix].reverse().map((row, revIdx) => {
                                    const rIdx = selectedSweepDetail.sensitivity!.matrix.length - 1 - revIdx;
                                    return (
                                    <div key={rIdx} className="flex gap-1">
                                      {row.map((val, cIdx) => {
                                        const x_val = selectedSweepDetail.sensitivity?.values_x[cIdx];
                                        const y_val = selectedSweepDetail.sensitivity?.values_y[rIdx];
                                        const isSelected = selectedCell && selectedCell.x === x_val && selectedCell.y === y_val;
                                        const cellStyle = getHeatmapStyle(val, minVal, maxVal);
                                        return (
                                          <button
                                            type="button"
                                            key={cIdx}
                                            onClick={() => {
                                              if (x_val !== undefined && y_val !== undefined) {
                                                setSelectedCell(isSelected ? null : { x: x_val, y: y_val });
                                              }
                                            }}
                                            style={cellStyle}
                                            title={`X (${selectedSweepDetail.sensitivity?.axis_x}): ${x_val}, Y (${selectedSweepDetail.sensitivity?.axis_y}): ${y_val} → Sharpe: ${val?.toFixed(2) ?? 'N/A'} (Click to drill down)`}
                                            className={cn(
                                              'h-9 w-12 rounded flex items-center justify-center font-mono text-[10px] font-medium transition hover:scale-105 cursor-pointer',
                                              val === null && 'bg-ink/[0.03]',
                                              isSelected && 'ring-2 ring-accent ring-offset-2 scale-105 shadow-md font-bold'
                                            )}
                                          >
                                            {val !== null ? val.toFixed(2) : '·'}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>

                          {/* X-axis values */}
                          <div className="flex gap-1 pl-6 pt-1 text-[10px] font-mono text-ink/65">
                            {selectedSweepDetail.sensitivity.values_x.map((x) => (
                              <div key={x} className="w-12 text-center">{x}</div>
                            ))}
                          </div>
                          {/* X-axis label */}
                          <div className="text-[11px] font-semibold text-ink/60 mt-1">
                            {selectedSweepDetail.sensitivity.axis_x} →
                          </div>
                          {(() => {
                            const flat = selectedSweepDetail.sensitivity.matrix.flat().filter((v): v is number => v !== null);
                            const minVal = flat.length ? Math.min(...flat) : 0;
                            const maxVal = flat.length ? Math.max(...flat) : 1;
                            return (
                              <div className="mt-2 flex items-center justify-center gap-2 text-[10px] font-mono text-ink/55">
                                <span>Low ({minVal.toFixed(2)})</span>
                                <span className="inline-flex h-2.5 w-28 overflow-hidden rounded-full">
                                  <span className="flex-1 bg-[#be123c]" />
                                  <span className="flex-1 bg-[#ea580c]" />
                                  <span className="flex-1 bg-[#f59e0b]" />
                                  <span className="flex-1 bg-[#84cc16]" />
                                  <span className="flex-1 bg-[#059669]" />
                                </span>
                                <span>High ({maxVal.toFixed(2)})</span>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Trials Ranking Table */}
                {(() => {
                  const filteredTrials = selectedSweepDetail.trials.filter((t) => {
                    if (!selectedCell || !selectedSweepDetail.sensitivity) return true;
                    const xParam = selectedSweepDetail.sensitivity.axis_x;
                    const yParam = selectedSweepDetail.sensitivity.axis_y;
                    return (
                      t.params[xParam] === selectedCell.x && t.params[yParam] === selectedCell.y
                    );
                  });

                  return (
                    <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold text-ink">
                            Trials Ledger ({filteredTrials.length} {selectedCell ? 'filtered' : 'of ' + selectedSweepDetail.trials.length} trials)
                          </h3>
                          {selectedCell && (
                            <p className="text-xs text-emerald-900 dark:text-emerald-400 mt-0.5">
                              Drill-down active: showing trials with {selectedSweepDetail.sensitivity?.axis_x}={selectedCell.x} and {selectedSweepDetail.sensitivity?.axis_y}={selectedCell.y}
                            </p>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 text-[11px] text-ink/50 sm:hidden">
                        Swipe horizontally to view all columns →
                      </p>
                      <div className="mt-2 overflow-x-auto sm:mt-3">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-ink/[0.08] text-ink/65 text-[11px]">
                              <th className="py-2">#</th>
                              <th className="py-2">Child Run</th>
                              <th className="py-2">Parameters</th>
                              <th className="py-2 text-right"><MetricLabel metric="sharpe_ratio" className="justify-end">Sharpe</MetricLabel></th>
                              <th className="py-2 text-right"><MetricLabel metric="total_return" className="justify-end">Return</MetricLabel></th>
                              <th className="py-2 text-right"><MetricLabel metric="max_drawdown" className="justify-end">Max DD</MetricLabel></th>
                              <th className="py-2 text-right">Mean Return</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-ink/[0.04]">
                            {filteredTrials.slice(0, 50).map((t) => {
                              const childRun =
                                selectedSweepDetail.child_runs?.[t.trial_num - 1] ||
                                selectedSweepDetail.child_runs?.find(
                                  (c) => c.params && JSON.stringify(c.params) === JSON.stringify(t.params)
                                );
                              return (
                                <tr key={t.id} className="hover:bg-ink/[0.02]">
                                  <td className="py-2 font-mono font-medium text-ink/80">#{t.trial_num}</td>
                                  <td className="py-2 font-mono text-[11px]">
                                    {childRun ? (
                                      <span className="inline-flex items-center gap-1.5" title={`Child run ID: ${childRun.id} (Trial #${t.trial_num})`}>
                                        <span className="font-medium text-emerald-900 dark:text-emerald-400">Run #{childRun.id.slice(0, 8)}</span>
                                        <span className="text-[10px] text-ink/50">T{t.trial_num}</span>
                                        <span className="rounded bg-emerald-500/10 px-1 py-0.5 text-[9px] text-emerald-600 font-sans">succeeded</span>
                                      </span>
                                    ) : (
                                      <span className="text-ink/60" title={`Trial ID: ${t.id}`}>Trial #{t.trial_num} · {t.id.slice(-4)}</span>
                                    )}
                                  </td>
                                  <td className="py-2 font-mono text-[11px] text-ink/70">
                                    {Object.entries(t.params).map(([k, v]) => `${k}=${v}`).join(', ')}
                                  </td>
                                  <td className="py-2 text-right font-mono font-bold text-ink">
                                    {t.objective_value != null ? t.objective_value.toFixed(2) : '—'}
                                  </td>
                                  <td className="py-2 text-right font-mono text-ink/70">
                                    {t.metrics.total_return ? `${(t.metrics.total_return * 100).toFixed(1)}%` : '—'}
                                  </td>
                                  <td className="py-2 text-right font-mono text-rose-500">
                                    {t.metrics.max_drawdown ? `-${(t.metrics.max_drawdown * 100).toFixed(1)}%` : '—'}
                                  </td>
                                  <td className="py-2 text-right font-mono text-ink/60">
                                    {t.returns_mean != null ? `${(t.returns_mean * 100).toFixed(3)}%` : '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {/* Holdout History for this finished sweep */}
                {selectedSweepDetail.holdout_history && selectedSweepDetail.holdout_history.length > 0 && (
                  <div className="rounded-2xl border border-emerald-900/40 dark:border-emerald-500/40/30 bg-emerald-900/5 p-5 shadow-xs" aria-label="Sweep Holdout History">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-400">
                          <Lock className="h-4 w-4" />
                          Holdout Vault History ({selectedSweepDetail.holdout_history.length} unlock{selectedSweepDetail.holdout_history.length === 1 ? '' : 's'})
                        </h3>
                        <p className="mt-0.5 text-xs text-ink/60">
                          Audited out-of-sample holdout evaluations for this target dataset and strategy.
                        </p>
                      </div>
                      <DataFreshnessBadge status="historical" />
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {selectedSweepDetail.holdout_history.map((evalItem) => (
                        <div key={evalItem.id} className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-3.5 text-xs shadow-2xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-ink">Unlock #{evalItem.evaluation_num}</span>
                            <span className="rounded bg-emerald-900/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-900 dark:text-emerald-400">
                              DSR: {evalItem.dsr != null ? `${(evalItem.dsr * 100).toFixed(1)}%` : '—'}
                            </span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-ink/60">
                            <div>
                              <span className="text-[10px] uppercase text-ink/60">Holdout Sharpe</span>
                              <p className="font-mono font-medium text-ink">
                                {typeof evalItem.metrics?.sharpe === 'number' ? evalItem.metrics.sharpe.toFixed(2) : '—'}
                              </p>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-ink/60">Total Return</span>
                              <p className="font-mono font-medium text-ink">
                                {typeof evalItem.metrics?.total_return === 'number' ? `${(evalItem.metrics.total_return * 100).toFixed(1)}%` : '—'}
                              </p>
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between border-t border-ink/[0.04] pt-2 text-[10px] text-ink/65">
                            <span>Evaluated</span>
                            <span>{new Date(evalItem.evaluated_at).toLocaleDateString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-ink/[0.12] text-xs text-ink/60">
                Select or queue a parameter sweep to inspect sensitivity heatmap and trial statistics.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: WALK-FORWARD VALIDATION */}
      {activeTab === 'walkforward' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Walk-forward Form */}
          <div className="space-y-4 lg:col-span-4">
            <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
              <h2 className="text-sm font-semibold text-ink">Walk-Forward Validation</h2>
              <p className="mt-1 text-xs text-ink/65">Stitch non-overlapping out-of-sample test windows to compute Walk-Forward Efficiency (WFE). Strategy: <span className="font-mono text-ink">{sweepStrategy}</span></p>

              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label htmlFor={wfDatasetSelectId} className="font-medium text-ink/80">Target Dataset</label>
                  <select
                    id={wfDatasetSelectId}
                    aria-label="Target Dataset"
                    value={sweepDatasetId}
                    onChange={(e) => setSweepDatasetId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none"
                  >
                    {datasets.length === 0 ? (
                      <option value="" disabled>No datasets available — upload one in Data Studio</option>
                    ) : (
                      datasets.map((d) => (
                        <option key={d.id} value={d.id}>{d.dataset_name} (v{d.version})</option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor={wfStrategySelectId} className="font-medium text-ink/80">Strategy</label>
                  <select
                    id={wfStrategySelectId}
                    aria-label="Walk-Forward Strategy"
                    value={sweepStrategy}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSweepStrategy(next);
                      const templates: Record<string, string> = {
                        sma_cross: '{\n  "fast": [5, 10, 15],\n  "slow": [25, 40, 60]\n}',
                        ema_cross: '{\n  "fast": [8, 12, 20],\n  "slow": [26, 50, 100]\n}',
                        rsi_reversion: '{\n  "period": [10, 14],\n  "oversold": [25, 30],\n  "overbought": [70, 75]\n}',
                        buy_and_hold: '{\n  "allocation": [0.5, 0.95]\n}',
                      };
                      if (templates[next]) setSweepParamGridText(templates[next]);
                    }}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  >
                    <option value="sma_cross">sma_cross (Dual SMA Moving Average)</option>
                    <option value="ema_cross">ema_cross (Exponential Moving Average)</option>
                    <option value="rsi_reversion">rsi_reversion (RSI Mean Reversion)</option>
                    <option value="buy_and_hold">buy_and_hold (Benchmark)</option>
                    {strategies.map((s) => (
                      <option key={s.id} value={`custom:${s.id}`}>Custom: {s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-medium text-ink/80">Objective Metric</label>
                  <select
                    aria-label="Objective Metric"
                    value={sweepObjective}
                    onChange={(e) => setSweepObjective(e.target.value as 'sharpe' | 'total_return')}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  >
                    <option value="sharpe">Sharpe Ratio</option>
                    <option value="total_return">Total Return</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={wfTrainSizeInputId} className="font-medium text-ink/80">Train Window (bars)</label>
                    <input
                      id={wfTrainSizeInputId}
                      aria-label="Train Window"
                      type="number"
                      value={wfTrainSize}
                      onChange={(e) => setWfTrainSize(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor={wfTestSizeInputId} className="font-medium text-ink/80">Test Window (bars)</label>
                    <input
                      id={wfTestSizeInputId}
                      aria-label="Test Window"
                      type="number"
                      value={wfTestSize}
                      onChange={(e) => setWfTestSize(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor={wfModeSelectId} className="font-medium text-ink/80">Window Mode</label>
                  <select
                    id={wfModeSelectId}
                    aria-label="Window Mode"
                    value={wfMode}
                    onChange={(e) => setWfMode(e.target.value as 'rolling' | 'anchored')}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2 py-1.5 text-xs text-ink"
                  >
                    <option value="rolling">Rolling (Sliding Train Window)</option>
                    <option value="anchored">Anchored (Expanding Train Window)</option>
                  </select>
                </div>

                <div>
                  <label className="font-medium text-ink/80">Parameter Grid (JSON)</label>
                  <textarea
                    aria-label="Walk-Forward Parameter Grid"
                    rows={5}
                    value={sweepParamGridText}
                    onChange={(e) => setSweepParamGridText(e.target.value)}
                    className="mt-1 w-full font-mono text-[11px] rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 p-2 text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleQueueWalkForward}
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 py-2 font-medium text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50"
                >
                  <Layers className="h-3.5 w-3.5" />
                  {loading ? 'Running...' : 'Run Walk-Forward Analysis'}
                </button>
              </div>
            </div>

            {/* Reports List */}
            <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 shadow-xs">
              <span className="text-xs font-semibold text-ink">Walk-Forward Reports</span>
              <div className="mt-2 space-y-1.5 max-h-60 overflow-y-auto">
                {reports.map((r) => {
                  const isPos = (r.in_sample_sharpe ?? 0) > 0 && (r.out_of_sample_sharpe ?? 0) > 0;
                  const wfe = isPos ? r.efficiency_ratio : null;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedReportId(r.id)}
                      className={cn(
                        'w-full text-left rounded-xl p-2.5 text-xs transition border',
                        selectedReportId === r.id
                          ? 'border-emerald-900/40 dark:border-emerald-500/40 bg-emerald-900/[0.06] text-emerald-900 dark:text-emerald-400 font-medium'
                          : 'border-ink/[0.05] hover:bg-ink/[0.02] text-ink'
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold uppercase text-[10px]">{r.mode}</span>
                        <span className={cn('text-[10px] font-medium', isPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                          WFE: {wfe != null ? `${(wfe * 100).toFixed(0)}%` : 'N/A'}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-ink/65 text-[11px]">
                        <span>Folds: {r.folds?.length ?? 0}</span>
                        <span>OOS SR: {r.out_of_sample_sharpe?.toFixed(2) ?? '—'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Report Detail View */}
          <div className="space-y-6 lg:col-span-8">
            {selectedReport ? (
              <>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <MetricLabel metric="walk_forward_efficiency" className="text-xs text-ink/65">Walk-Forward Efficiency (WFE)</MetricLabel>
                    {(() => {
                      const isPos = (selectedReport.in_sample_sharpe ?? 0) > 0 && (selectedReport.out_of_sample_sharpe ?? 0) > 0;
                      const wfe = isPos ? selectedReport.efficiency_ratio : null;
                      return (
                        <>
                          <p className={cn('mt-1 text-2xl font-bold', isPos ? 'text-emerald-900 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                            {wfe != null ? `${(wfe * 100).toFixed(1)}%` : 'N/A'}
                          </p>
                          <span className={cn('text-[10px] font-medium', !isPos ? 'text-rose-600 dark:text-rose-400' : (wfe ?? 0) >= 0.5 ? 'text-emerald-600' : 'text-amber-600')}>
                            {!isPos ? 'Unprofitable (IS/OOS ≤ 0)' : (wfe ?? 0) >= 0.5 ? 'Robust (≥ 50%)' : 'Overfit Decay (< 50%)'}
                          </span>
                        </>
                      );
                    })()}
                  </div>
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <span className="inline-flex items-center gap-1 text-xs text-ink/65">In-Sample Mean Sharpe <InfoTip metric="is_oos_sharpe" /></span>
                    <p className="mt-1 text-2xl font-bold text-ink">
                      {selectedReport.in_sample_sharpe?.toFixed(2) ?? '—'}
                    </p>
                    <span className="text-[10px] text-ink/65">Training optimum</span>
                  </div>
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <span className="inline-flex items-center gap-1 text-xs text-ink/65">Out-of-Sample Mean Sharpe <InfoTip metric="is_oos_sharpe" /></span>
                    <p className={cn('mt-1 text-2xl font-bold', (selectedReport.out_of_sample_sharpe ?? 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                      {selectedReport.out_of_sample_sharpe?.toFixed(2) ?? '—'}
                    </p>
                    <span className="text-[10px] text-ink/65">Realized forward performance</span>
                  </div>
                </div>

                {/* Walk-Forward Timeline Chart (Task 9) */}
                <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
                        <Layers className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                        Walk-Forward Window Timeline ({selectedReport.folds?.length ?? 0} Windows)
                      </h3>
                      <p className="text-xs text-ink/65">
                        Progression across sliding windows. In-sample optimization (blue) paired with out-of-sample forward evaluation (emerald).
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px]">
                      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500/70" />In-Sample (Train)</span>
                      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Out-of-Sample (Test)</span>
                    </div>
                  </div>

                  {/* Visual timeline bars */}
                  <div className="mt-5 space-y-4">
                    {selectedReport.folds?.map((f) => {
                      const maxExtent = Math.max(...(selectedReport.folds?.map((x) => x.test_end) ?? [100]));
                      const leftTrain = `${(f.train_begin / maxExtent) * 100}%`;
                      const widthTrain = `${Math.max(2, ((f.train_end - f.train_begin) / maxExtent) * 100)}%`;
                      const leftTest = `${(f.test_begin / maxExtent) * 100}%`;
                      const widthTest = `${Math.max(2, ((f.test_end - f.test_begin) / maxExtent) * 100)}%`;

                      return (
                        <div key={f.fold} className="rounded-xl border border-ink/[0.06] bg-ink/[0.02] p-3 text-xs space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-ink">Window / Fold #{f.fold}</span>
                            <div className="flex items-center gap-4">
                              <span className="text-ink/60"><MetricLabel metric="is_oos_sharpe" className="text-ink/60">IS Sharpe</MetricLabel>: <strong className="text-ink">{f.in_sample_objective.toFixed(2)}</strong></span>
                              <span className="text-ink/60"><MetricLabel metric="is_oos_sharpe" className="text-ink/60">OOS Sharpe</MetricLabel>: <strong className={cn('font-bold', f.out_of_sample_objective > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{f.out_of_sample_objective.toFixed(2)}</strong></span>
                            </div>
                          </div>

                          {/* Graphical timeline track */}
                          <div className="relative h-6 w-full rounded-md bg-ink/[0.06] overflow-hidden">
                            <div
                              style={{ left: leftTrain, width: widthTrain }}
                              className="absolute top-0 bottom-0 bg-blue-500/35 border-r border-blue-500/60 flex items-center px-1.5 text-[9px] font-mono text-ink truncate"
                              title={`Window #${f.fold} Train: [${f.train_begin}..${f.train_end}] (IS Sharpe: ${f.in_sample_objective.toFixed(2)})`}
                            >
                              Train [{f.train_begin}..{f.train_end}]
                            </div>
                            <div
                              style={{ left: leftTest, width: widthTest }}
                              className="absolute top-0 bottom-0 bg-emerald-500 flex items-center px-1.5 text-[9px] font-mono text-white truncate font-medium"
                              title={`Window #${f.fold} Test: [${f.test_begin}..${f.test_end}] (OOS Sharpe: ${f.out_of_sample_objective.toFixed(2)})`}
                            >
                              Test
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-ink/65 pt-0.5">
                            <span className="font-mono">Fitted: {JSON.stringify(f.best_params)}</span>
                            <span>Efficiency: {(f.in_sample_objective > 0 ? (f.out_of_sample_objective / f.in_sample_objective * 100).toFixed(0) : 0)}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-ink/[0.12] text-xs text-ink/60">
                Launch or select a walk-forward analysis to review fold progression and efficiency ratio.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OVERFITTING DIAGNOSTICS */}
      {activeTab === 'overfitting' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">Overfitting Simulation Lab</h2>
                <DataFreshnessBadge status="simulated" label="Synthetic Demo" className="shrink-0" />
              </div>
              <p className="mt-1 text-xs text-ink/65">Uses a synthetically generated return matrix to demonstrate Probabilistic Sharpe, Deflated Sharpe, and CSCV PBO. For real sweep statistics, run a parameter sweep in the first tab.</p>

              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor={simTrialsInputId} className="font-medium text-ink/80">Number of Tested Trials (N)</label>
                    <span className="font-mono text-[10px] text-ink/60">trial count</span>
                  </div>
                  <input
                    id={simTrialsInputId}
                    aria-label="Number of Tested Trials"
                    type="number"
                    value={simTrials}
                    onChange={(e) => setSimTrials(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink"
                  />
                  <p className="mt-1 text-[10.5px] leading-4 text-ink/60">
                    Total candidate strategies tested (parameter N in López de Prado&apos;s Deflated Sharpe Ratio to discount for multiple-testing selection bias).
                  </p>
                </div>
                <div>
                  <label htmlFor={simObsInputId} className="font-medium text-ink/80">Observations Per Trial</label>
                  <input
                    id={simObsInputId}
                    aria-label="Observations Per Trial"
                    type="number"
                    value={simObs}
                    onChange={(e) => setSimObs(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleRunOverfitting}
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 py-2 font-medium text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {loading ? 'Evaluating...' : 'Compute Overfitting Statistics'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 text-xs text-ink/60 space-y-2">
              <span className="font-semibold text-ink flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />
                Bailey &amp; López de Prado Formulas
              </span>
              <p className="text-[11px] leading-relaxed">
                <strong>Deflated Sharpe Ratio (DSR)</strong> penalizes for the number of trials tested and the variance of the Sharpe estimates, neutralizing selection bias under multiple testing.
              </p>
              <p className="text-[11px] leading-relaxed">
                <strong>Combinatorially Symmetric Cross-Validation (CSCV)</strong> generates 16 combinatorial partitionings to directly measure the probability that in-sample winner underperforms the median out-of-sample (PBO).
              </p>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-8">
            {overfittingResult ? (
              <div id="overfitting-results" className="space-y-6">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">DSR (Deflated Sharpe) <InfoTip metric="dsr" /></span>
                    <p className="mt-1 text-2xl font-bold text-emerald-900 dark:text-emerald-400">{(overfittingResult.dsr * 100).toFixed(1)}%</p>
                    <span className="text-[10px] text-emerald-600">Confidence above zero</span>
                  </div>
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">PSR (Probabilistic SR) <InfoTip metric="psr" /></span>
                    <p className="mt-1 text-2xl font-bold text-ink">{(overfittingResult.psr * 100).toFixed(1)}%</p>
                    <span className="text-[10px] text-ink/65">Higher moments adjusted</span>
                  </div>
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">Min Track Record (MinTRL) <InfoTip metric="min_trl" /></span>
                    <p className="mt-1 text-2xl font-bold text-ink">{overfittingResult.min_trl.toFixed(1)}</p>
                    <span className="text-[10px] text-ink/65">Obs periods required</span>
                  </div>
                  <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">CSCV PBO <InfoTip metric="pbo" /></span>
                    <p className="mt-1 text-2xl font-bold text-rose-500">{(overfittingResult.pbo * 100).toFixed(1)}%</p>
                    <span className="text-[10px] text-rose-500 font-medium">Overfitting risk</span>
                  </div>
                </div>

                <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs space-y-4">
                  <h3 className="text-sm font-semibold text-ink">Statistical Diagnostics Summary</h3>
                  <div className="grid grid-cols-2 gap-4 text-xs font-mono">
                    <div className="rounded-lg bg-ink/[0.02] p-3">
                      <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">Best Observed Sharpe <InfoTip metric="best_sharpe" /></span>
                      <strong className="text-base text-ink">{overfittingResult.best_sharpe.toFixed(3)}</strong>
                    </div>
                    <div className="rounded-lg bg-ink/[0.02] p-3">
                      <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">Expected Max Sharpe (E[max]) <InfoTip metric="expected_max_sharpe" /></span>
                      <strong className="text-base text-ink">{overfittingResult.expected_max_sharpe.toFixed(3)}</strong>
                    </div>
                    <div className="rounded-lg bg-ink/[0.02] p-3">
                      <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">Sharpe Variance Across Trials <InfoTip metric="sharpe_variance" /></span>
                      <strong className="text-base text-ink">{overfittingResult.sharpe_variance.toFixed(4)}</strong>
                    </div>
                    <div className="rounded-lg bg-ink/[0.02] p-3">
                      <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">Total Trials Tested <InfoTip metric="num_trials" /></span>
                      <strong className="text-base text-ink">{overfittingResult.num_trials}</strong>
                    </div>
                    {overfittingResult.dsr_autocorr != null && (
                      <div className="rounded-lg bg-ink/[0.02] p-3">
                        <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">DSR (Autocorr-Adjusted)</span>
                        <strong className="text-base text-ink">{(overfittingResult.dsr_autocorr * 100).toFixed(1)}%</strong>
                      </div>
                    )}
                    {overfittingResult.n_eff != null && (
                      <div className="rounded-lg bg-ink/[0.02] p-3">
                        <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">Effective Sample Size (N_eff)</span>
                        <strong className="text-base text-ink">
                          {overfittingResult.n_eff.toFixed(1)} / {overfittingResult.num_observations}
                        </strong>
                      </div>
                    )}
                  </div>
                  {overfittingResult.n_eff != null &&
                    overfittingResult.n_eff < 0.7 * overfittingResult.num_observations && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] leading-5 text-amber-800 dark:text-amber-200/90">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                        <span>
                          Serial correlation detected (N<sub>eff</sub> &lt; 70% of observations). Prefer the autocorrelation-adjusted DSR above over the IID estimate.
                        </span>
                      </div>
                    )}
                </div>
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-ink/[0.12] text-xs text-ink/60">
                Click &ldquo;Compute Overfitting Statistics&rdquo; to evaluate Deflated Sharpe and CSCV PBO.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HOLDOUT VAULT */}
      {activeTab === 'holdout' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Seal Holdout Form */}
          <div className="space-y-4 lg:col-span-4">
            <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
              <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                Seal New Holdout Dataset
              </h2>
              <p className="mt-1 text-xs text-ink/65">
                Metered out-of-sample data with an immutable evaluation budget. Once exhausted, further runs are permanently blocked.
              </p>

              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label htmlFor={sealNameInputId} className="font-medium text-ink/80">Holdout Name</label>
                  <input
                    id={sealNameInputId}
                    aria-label="Holdout Name"
                    type="text"
                    placeholder="e.g. 2026-Q1 Blind Holdout"
                    value={sealName}
                    onChange={(e) => setSealName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>

                <div>
                  <label htmlFor={sealDatasetSelectId} className="font-medium text-ink/80">Source Dataset Version</label>
                  <select
                    id={sealDatasetSelectId}
                    aria-label="Source Dataset Version"
                    value={sweepDatasetId}
                    onChange={(e) => setSweepDatasetId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink"
                  >
                    {datasets.length === 0 && (
                      <option value="" disabled>No datasets available — upload one in Data</option>
                    )}
                    {datasets.map((d) => (
                      <option key={d.id} value={d.id}>{d.dataset_name} (v{d.version})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={sealBudgetInputId} className="font-medium text-ink/80">Evaluation Budget (Times)</label>
                  <input
                    id={sealBudgetInputId}
                    aria-label="Evaluation Budget"
                    type="number"
                    min={1}
                    max={20}
                    value={sealBudget}
                    onChange={(e) => setSealBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>

                <div>
                  <label htmlFor={sealNotesTextareaId} className="font-medium text-ink/80">Vault Notes</label>
                  <textarea
                    id={sealNotesTextareaId}
                    aria-label="Vault Notes"
                    rows={2}
                    placeholder="Verification purpose, lockdown reason..."
                    value={sealNotes}
                    onChange={(e) => setSealNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 p-2 text-xs text-ink"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSealHoldout}
                  disabled={loading || !sealName.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 py-2 font-medium text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Seal Holdout Dataset
                </button>
              </div>
            </div>

            {/* Holdouts List */}
            <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 shadow-xs">
              <span className="text-xs font-semibold text-ink">Sealed Holdouts</span>
              <div className="mt-2 space-y-1.5 max-h-60 overflow-y-auto">
                {holdouts.length === 0 && (
                  <div className="rounded-xl border border-dashed border-ink/[0.12] bg-ink/[0.015] p-3 text-[11px] text-ink/60">
                    No sealed holdouts yet. Enter a name above and click <span className="font-medium text-ink">Seal Holdout Dataset</span> to lock one.
                  </div>
                )}
                {holdouts.map((h) => {
                  const exhausted = h.evaluations_used >= h.budget;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setSelectedHoldoutId(h.id)}
                      className={cn(
                        'w-full text-left rounded-xl p-2.5 text-xs transition border',
                        selectedHoldoutId === h.id
                          ? 'border-emerald-900/40 dark:border-emerald-500/40 bg-emerald-900/[0.06] text-emerald-900 dark:text-emerald-400 font-medium'
                          : 'border-ink/[0.05] hover:bg-ink/[0.02] text-ink'
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink">{h.name}</span>
                        <span className={cn('px-1.5 py-0.5 rounded text-[10px]', exhausted ? 'bg-rose-500/10 text-rose-600' : 'bg-emerald-500/10 text-emerald-600')}>
                          {h.evaluations_used} / {h.budget} used
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Holdout Detail & Evaluations */}
          <div className="space-y-6 lg:col-span-8">
            {selectedHoldoutDetail ? (
              <div className="space-y-6">
                <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-base font-bold text-ink">{selectedHoldoutDetail.holdout.name}</h3>
                    <p className="text-xs text-ink/65 mt-0.5">
                      Sealed: {new Date(selectedHoldoutDetail.holdout.sealed_at).toLocaleDateString()} · Budget: {selectedHoldoutDetail.holdout.evaluations_used} of {selectedHoldoutDetail.holdout.budget} consumed · Next run: <span className="font-mono text-ink/80">{holdoutStrategy}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor={holdoutStrategySelectId} className="sr-only">Holdout Strategy</label>
                    <select
                      id={holdoutStrategySelectId}
                      aria-label="Holdout Strategy"
                      value={holdoutStrategy}
                      onChange={(e) => setHoldoutStrategy(e.target.value)}
                      className="rounded-xl border border-ink/[0.12] bg-white dark:bg-zinc-900 px-3 py-2 text-xs text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
                    >
                      <option value="buy_and_hold">buy_and_hold (Benchmark)</option>
                      <option value="sma_cross">sma_cross (Dual SMA Moving Average)</option>
                      <option value="ema_cross">ema_cross (Exponential Moving Average)</option>
                      <option value="rsi_reversion">rsi_reversion (RSI Mean Reversion)</option>
                      {strategies.map((s) => (
                        <option key={s.id} value={`custom:${s.id}`}>Custom: {s.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleEvaluateHoldout(selectedHoldoutDetail.holdout.id)}
                      disabled={loading || selectedHoldoutDetail.holdout.evaluations_used >= selectedHoldoutDetail.holdout.budget}
                      className="flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {selectedHoldoutDetail.holdout.evaluations_used >= selectedHoldoutDetail.holdout.budget ? 'Budget Exhausted' : 'Evaluate Strategy'}
                    </button>
                  </div>
                </div>

                {/* Audit trail */}
                <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-semibold text-ink uppercase tracking-wider">Evaluation Audit Trail</h4>
                      <p className="text-[11px] text-ink/65 mt-0.5">Audited access history and run telemetry for this sealed holdout.</p>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-ink/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={holdoutSucceededOnly}
                        onChange={(e) => setHoldoutSucceededOnly(e.target.checked)}
                        className="rounded border-ink/20 text-emerald-900 dark:text-emerald-400 focus:ring-accent"
                      />
                      <span>Filter succeeded runs only</span>
                    </label>
                  </div>
                  <div className="mt-3">
                    {(() => {
                      const displayedEvals = selectedHoldoutDetail.evaluations.filter((ev) => {
                        const m = (ev.metrics as Record<string, unknown>) ?? {};
                        const status = ev.status ?? (m.valid !== false ? 'succeeded' : 'failed');
                        if (holdoutSucceededOnly && status !== 'succeeded') return false;
                        return true;
                      });

                      if (displayedEvals.length === 0) {
                        return (
                          <p className="text-xs text-ink/60 py-3">
                            {selectedHoldoutDetail.evaluations.length === 0
                              ? 'No evaluations run yet. Holdout remains pristine.'
                              : 'No evaluations match the succeeded filter.'}
                          </p>
                        );
                      }

                      return (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-ink/[0.08] text-ink/65 text-[11px]">
                                <th className="py-2">#</th>
                                <th className="py-2">Strategy</th>
                                <th className="py-2">Status</th>
                                <th className="py-2">Evaluated At</th>
                                <th className="py-2 text-right"><MetricLabel metric="sharpe_ratio" className="justify-end">Sharpe</MetricLabel></th>
                                <th className="py-2 text-right"><MetricLabel metric="total_return" className="justify-end">Return</MetricLabel></th>
                                <th className="py-2 text-right"><MetricLabel metric="max_drawdown" className="justify-end">Max DD</MetricLabel></th>
                                <th className="py-2 text-right">Run Link</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-ink/[0.04]">
                              {displayedEvals.map((ev) => {
                                const m = (ev.metrics as Record<string, unknown>) ?? {};
                                const status = ev.status ?? (m.valid !== false ? 'succeeded' : 'failed');
                                const runId = ev.run_id ?? ev.id;
                                const strategyName =
                                  (ev as { strategy?: string; strategy_name?: string }).strategy ??
                                  (ev as { strategy?: string; strategy_name?: string }).strategy_name ??
                                  (typeof m.strategy === 'string' ? m.strategy : undefined) ??
                                  holdoutEvalStrategies[ev.id] ??
                                  'buy_and_hold';
                                return (
                                  <tr key={ev.id} className="hover:bg-ink/[0.02]">
                                    <td className="py-2 font-mono font-medium text-ink/80">#{ev.evaluation_num}</td>
                                    <td className="py-2 font-mono text-[11px] text-ink/80">{strategyName}</td>
                                    <td className="py-2">
                                      <span className={cn(
                                        'px-1.5 py-0.5 rounded text-[10px] font-medium uppercase tracking-wider',
                                        status === 'succeeded' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'
                                      )}>
                                        {status}
                                      </span>
                                    </td>
                                    <td className="py-2 text-ink/60 text-[11px]">
                                      {new Date(ev.evaluated_at).toLocaleString()}
                                    </td>
                                    <td className="py-2 text-right font-mono font-bold text-ink">
                                      {typeof m.sharpe === 'number' ? m.sharpe.toFixed(2) : '—'}
                                    </td>
                                    <td className="py-2 text-right font-mono text-ink/70">
                                      {typeof m.total_return === 'number' ? `${(m.total_return * 100).toFixed(1)}%` : '—'}
                                    </td>
                                    <td className="py-2 text-right font-mono text-rose-500">
                                      {typeof m.max_drawdown === 'number' ? `-${(m.max_drawdown * 100).toFixed(1)}%` : '—'}
                                    </td>
                                    <td className="py-2 text-right">
                                      <a
                                        href={`/studio?tab=registry&runId=${runId}`}
                                        className="text-emerald-900 dark:text-emerald-400 hover:underline text-[11px] font-mono inline-flex items-center gap-1"
                                      >
                                        View Run →
                                      </a>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-ink/[0.12] px-6 text-center text-xs text-ink/60">
                <p className="font-medium text-ink/80">No holdout selected</p>
                <p>Select a sealed holdout on the left, or create a new one using <span className="font-medium text-ink">Seal Holdout Dataset</span> to start metered blind validation.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
