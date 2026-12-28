'use client';

import { useId } from 'react';
import { Play } from 'lucide-react';
import type { DatasetVersion } from '@/lib/backtests';
import type { StrategySummary } from '@/lib/strategies';
import { LiveMarketRangePicker } from '../LiveMarketRangePicker';

const PARAM_GRID_TEMPLATES: Record<string, string> = {
  sma_cross: '{\n  "fast": [5, 10, 15],\n  "slow": [25, 40, 60]\n}',
  ema_cross: '{\n  "fast": [8, 12, 20],\n  "slow": [26, 50, 100]\n}',
  rsi_reversion: '{\n  "period": [10, 14],\n  "oversold": [25, 30],\n  "overbought": [70, 75]\n}',
  buy_and_hold: '{\n  "allocation": [0.5, 0.95]\n}',
};

interface SweepConfigFormProps {
  datasets: DatasetVersion[];
  strategies: StrategySummary[];
  sweepDatasetId: string;
  onSweepDatasetIdChange: (id: string) => void;
  sweepStrategy: string;
  onSweepStrategyChange: (strategy: string) => void;
  sweepObjective: 'sharpe' | 'total_return';
  onSweepObjectiveChange: (objective: 'sharpe' | 'total_return') => void;
  sweepMethod: 'grid' | 'random';
  onSweepMethodChange: (method: 'grid' | 'random') => void;
  sweepMaxTrials: number;
  onSweepMaxTrialsChange: (maxTrials: number) => void;
  sweepParamGridText: string;
  onSweepParamGridTextChange: (text: string) => void;
  loading: boolean;
  onSubmit: () => void;
  onDatasetsChanged: () => void;
}

export function SweepConfigForm({
  datasets,
  strategies,
  sweepDatasetId,
  onSweepDatasetIdChange,
  sweepStrategy,
  onSweepStrategyChange,
  sweepObjective,
  onSweepObjectiveChange,
  sweepMethod,
  onSweepMethodChange,
  sweepMaxTrials,
  onSweepMaxTrialsChange,
  sweepParamGridText,
  onSweepParamGridTextChange,
  loading,
  onSubmit,
  onDatasetsChanged,
}: SweepConfigFormProps) {
  const sweepDatasetSelectId = useId();
  const sweepStrategySelectId = useId();
  const sweepSearchMethodSelectId = useId();
  const sweepMaxTrialsInputId = useId();
  const sweepParamGridTextareaId = useId();

  return (
    <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
      <h2 className="text-sm font-semibold text-ink">New Parameter Sweep</h2>
      <p className="mt-1 text-xs text-ink/65">Run multi-trial grid or Monte Carlo random search across parameters.</p>

      <div className="mt-4 space-y-3 text-xs">
        <LiveMarketRangePicker
          compact
          onLoaded={onSweepDatasetIdChange}
          onDatasetsChanged={onDatasetsChanged}
        />
        <div>
          <label htmlFor={sweepDatasetSelectId} className="font-medium text-ink/80">Target Dataset</label>
          <select
            id={sweepDatasetSelectId}
            aria-label="Target Dataset"
            value={sweepDatasetId}
            onChange={(e) => onSweepDatasetIdChange(e.target.value)}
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
              onSweepStrategyChange(next);
              if (PARAM_GRID_TEMPLATES[next]) {
                onSweepParamGridTextChange(PARAM_GRID_TEMPLATES[next]);
              }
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
            <label htmlFor={sweepSearchMethodSelectId} className="font-medium text-ink/80">Search Method</label>
            <select
              id={sweepSearchMethodSelectId}
              aria-label="Search Method"
              value={sweepMethod}
              onChange={(e) => onSweepMethodChange(e.target.value as 'grid' | 'random')}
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
              onChange={(e) => onSweepMaxTrialsChange(Number(e.target.value))}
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
            onChange={(e) => onSweepParamGridTextChange(e.target.value)}
            className="mt-1 w-full font-mono text-[11px] rounded-lg border border-ink/[0.12] bg-ink/[0.02] p-2 text-ink outline-none focus:border-emerald-900/40 dark:border-emerald-500/40"
          />
          {(() => {
            let dims: number[] | null = null;
            let invalid = false;
            try {
              const parsed = JSON.parse(sweepParamGridText);
              if (parsed && typeof parsed === 'object') {
                const d = Object.values(parsed)
                  .filter((v): v is unknown[] => Array.isArray(v))
                  .map((v) => v.length);
                if (d.length > 0) dims = d;
              }
            } catch {
              invalid = true;
            }
            if (invalid) {
              return <p className="mt-1 text-[10.5px] text-loss">Invalid JSON format in parameter grid.</p>;
            }
            if (!dims) return null;
            const total = dims.reduce((a, b) => a * b, 1);
            const cap = Math.max(1, sweepMaxTrials || total);
            const willRun = sweepMethod === 'grid' ? Math.min(total, cap) : cap;
            return (
              <p className="mt-1 text-[10.5px] text-ink/55">
                {dims.join(' × ')} = <strong>{total}</strong> combinations · Max Trials ({cap}) → will run{' '}
                <strong>{willRun}</strong> {willRun === 1 ? 'trial' : 'trials'}
              </p>
            );
          })()}
        </div>

        <button
          type="button"
          onClick={onSubmit}
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 py-2 font-medium text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {loading ? 'Queuing...' : 'Launch Parameter Sweep'}
        </button>
      </div>
    </div>
  );
}
