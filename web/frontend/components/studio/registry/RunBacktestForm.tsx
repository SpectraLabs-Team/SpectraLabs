'use client';

import { Activity, Beaker, LoaderCircle, Square } from 'lucide-react';
import { LiveMarketRangePicker } from '../LiveMarketRangePicker';
import type { Job } from '@/lib/jobs';

export type BacktestStrategy = 'sma_cross' | 'zscore_reversion' | 'buy_and_hold' | 'equal_weight';

type BacktestJob = Job<{
  run_id: string;
  report: {
    metrics?: { sharpe?: number; total_return?: number; max_drawdown?: number };
    dataset_id?: string;
    strategy?: string;
  };
}>;

export function RunBacktestForm({
  selectedExperimentName,
  csv,
  onCsvChange,
  sampleCsv,
  onCsvMessage,
  strategy,
  onStrategyChange,
  fast,
  onFastChange,
  slow,
  onSlowChange,
  lookback,
  onLookbackChange,
  entryZ,
  onEntryZChange,
  allocation,
  onAllocationChange,
  rebalanceEvery,
  onRebalanceEveryChange,
  drift,
  onDriftChange,
  busy,
  activeJob,
  runId,
  onSubmit,
  onCancel,
}: {
  selectedExperimentName: string | null;
  csv: string;
  onCsvChange: (value: string) => void;
  sampleCsv: string;
  onCsvMessage: (msg: string) => void;
  strategy: BacktestStrategy;
  onStrategyChange: (value: BacktestStrategy) => void;
  fast: number;
  onFastChange: (value: number) => void;
  slow: number;
  onSlowChange: (value: number) => void;
  lookback: number;
  onLookbackChange: (value: number) => void;
  entryZ: number;
  onEntryZChange: (value: number) => void;
  allocation: number;
  onAllocationChange: (value: number) => void;
  rebalanceEvery: number;
  onRebalanceEveryChange: (value: number) => void;
  drift: number;
  onDriftChange: (value: number) => void;
  busy: boolean;
  activeJob: BacktestJob | null;
  runId: string;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <div data-tour="registry-runs" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <Beaker className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
        Run strategy backtest
      </h2>
      <p className="mt-1 text-xs text-ink/50">
        {selectedExperimentName ? `Recorded under ${selectedExperimentName}.` : 'No experiment selected: the run goes to Unsorted.'}{' '}
        Load live market bars by year range or paste OHLCV CSV, up to 10 MB.
      </p>
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <LiveMarketRangePicker
          compact
          defaultSymbol="SPY"
          onCsvLoaded={(loadedCsv, meta) => {
            onCsvChange(loadedCsv);
            onCsvMessage(`Loaded ${meta.rows} live bars for ${meta.symbol} (${meta.fromYear}–${meta.toYear}) into Dataset CSV.`);
          }}
        />
        <div>
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-ink/65">Dataset CSV</label>
            <button
              type="button"
              onClick={() => onCsvChange(sampleCsv)}
              className="font-mono text-[11px] font-medium text-emerald-900 dark:text-emerald-400 hover:underline"
            >
              + Load sample CSV (SPY daily)
            </button>
          </div>
          <textarea
            spellCheck={false}
            required
            value={csv}
            onChange={(event) => onCsvChange(event.target.value)}
            className="input mt-1 min-h-44 w-full resize-y whitespace-pre overflow-x-auto font-mono text-xs"
            placeholder={'timestamp,symbol,open,high,low,close,volume\n2026-01-01,AAPL,100,102,99,101,100000'}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-ink/65">
            Strategy
            <select
              value={strategy}
              onChange={(event) => onStrategyChange(event.target.value as BacktestStrategy)}
              className="input mt-1 w-full"
            >
              <option value="sma_cross">SMA Crossover (sma_cross)</option>
              <option value="zscore_reversion">Z-Score Mean Reversion (zscore_reversion)</option>
              <option value="buy_and_hold">Buy &amp; Hold Benchmark (buy_and_hold)</option>
              <option value="equal_weight">Equal Weight Rebalance (equal_weight)</option>
            </select>
          </label>
        </div>
        {strategy === 'sma_cross' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-ink/65">
              Fast SMA
              <input type="number" min={1} max={999} value={fast} onChange={(event) => onFastChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
            <label className="text-xs font-medium text-ink/65">
              Slow SMA
              <input type="number" min={2} max={1000} value={slow} onChange={(event) => onSlowChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
          </div>
        )}
        {strategy === 'zscore_reversion' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-ink/65">
              Lookback Bars
              <input type="number" min={3} max={5000} value={lookback} onChange={(event) => onLookbackChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
            <label className="text-xs font-medium text-ink/65">
              Entry Z-Score
              <input type="number" step="0.1" min={0.1} max={10} value={entryZ} onChange={(event) => onEntryZChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
          </div>
        )}
        {strategy === 'buy_and_hold' && (
          <div className="grid grid-cols-1 gap-3">
            <label className="text-xs font-medium text-ink/65">
              Cash Allocation (0.01–1.0)
              <input type="number" step="0.05" min={0.01} max={1} value={allocation} onChange={(event) => onAllocationChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
          </div>
        )}
        {strategy === 'equal_weight' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-ink/65">
              Rebalance Every (Bars)
              <input type="number" min={0} max={10000} value={rebalanceEvery} onChange={(event) => onRebalanceEveryChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
            <label className="text-xs font-medium text-ink/65">
              Drift Threshold
              <input type="number" step="0.01" min={0} max={1} value={drift} onChange={(event) => onDriftChange(Number(event.target.value))} className="input mt-1 w-full" />
            </label>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={busy} className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
            {busy ? 'Backtest running' : 'Queue backtest'}
          </button>
          {activeJob && !['succeeded', 'failed', 'cancelled'].includes(activeJob.status) && (
            <button type="button" onClick={onCancel} className="btn-secondary inline-flex items-center gap-2">
              <Square className="h-3.5 w-3.5" />Cancel
            </button>
          )}
          {activeJob && (
            <span className="font-mono text-xs text-ink/50">
              {activeJob.status} · {Math.round(activeJob.progress * 100)}%{runId ? ` · ${runId.slice(0, 8)}` : ''}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
