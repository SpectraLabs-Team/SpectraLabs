'use client';

import { useId } from 'react';
import { Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import type { DatasetVersion } from '@/lib/backtests';
import type { StrategySummary } from '@/lib/strategies';
import type { WalkForwardReport } from '@/lib/optimization';

const PARAM_GRID_TEMPLATES: Record<string, string> = {
  sma_cross: '{\n  "fast": [5, 10, 15],\n  "slow": [25, 40, 60]\n}',
  ema_cross: '{\n  "fast": [8, 12, 20],\n  "slow": [26, 50, 100]\n}',
  rsi_reversion: '{\n  "period": [10, 14],\n  "oversold": [25, 30],\n  "overbought": [70, 75]\n}',
  buy_and_hold: '{\n  "allocation": [0.5, 0.95]\n}',
};

interface WalkForwardTabProps {
  datasets: DatasetVersion[];
  strategies: StrategySummary[];
  sweepDatasetId: string;
  onSweepDatasetIdChange: (id: string) => void;
  sweepStrategy: string;
  onSweepStrategyChange: (strategy: string) => void;
  sweepObjective: 'sharpe' | 'total_return';
  onSweepObjectiveChange: (objective: 'sharpe' | 'total_return') => void;
  sweepParamGridText: string;
  onSweepParamGridTextChange: (text: string) => void;
  wfTrainSize: number;
  onWfTrainSizeChange: (size: number) => void;
  wfTestSize: number;
  onWfTestSizeChange: (size: number) => void;
  wfMode: 'rolling' | 'anchored';
  onWfModeChange: (mode: 'rolling' | 'anchored') => void;
  loading: boolean;
  onQueueWalkForward: () => void;
  reports: WalkForwardReport[];
  selectedReportId: string | null;
  onSelectReportId: (id: string) => void;
  selectedReport: WalkForwardReport | null;
}

export function WalkForwardTab({
  datasets,
  strategies,
  sweepDatasetId,
  onSweepDatasetIdChange,
  sweepStrategy,
  onSweepStrategyChange,
  sweepObjective,
  onSweepObjectiveChange,
  sweepParamGridText,
  onSweepParamGridTextChange,
  wfTrainSize,
  onWfTrainSizeChange,
  wfTestSize,
  onWfTestSizeChange,
  wfMode,
  onWfModeChange,
  loading,
  onQueueWalkForward,
  reports,
  selectedReportId,
  onSelectReportId,
  selectedReport,
}: WalkForwardTabProps) {
  const wfDatasetSelectId = useId();
  const wfStrategySelectId = useId();
  const wfTrainSizeInputId = useId();
  const wfTestSizeInputId = useId();
  const wfModeSelectId = useId();

  return (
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
                onChange={(e) => onSweepDatasetIdChange(e.target.value)}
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
                  onSweepStrategyChange(next);
                  if (PARAM_GRID_TEMPLATES[next]) onSweepParamGridTextChange(PARAM_GRID_TEMPLATES[next]);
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
                onChange={(e) => onSweepObjectiveChange(e.target.value as 'sharpe' | 'total_return')}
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
                  onChange={(e) => onWfTrainSizeChange(Number(e.target.value))}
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
                  onChange={(e) => onWfTestSizeChange(Number(e.target.value))}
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
                onChange={(e) => onWfModeChange(e.target.value as 'rolling' | 'anchored')}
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
                onChange={(e) => onSweepParamGridTextChange(e.target.value)}
                className="mt-1 w-full font-mono text-[11px] rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-900 p-2 text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
              />
            </div>

            <button
              type="button"
              onClick={onQueueWalkForward}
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
                  onClick={() => onSelectReportId(r.id)}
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

            {/* Walk-Forward Timeline Chart */}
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
  );
}
