'use client';

import { AlertTriangle } from 'lucide-react';
import { InfoTip } from '@/components/ui/MetricInfo';
import type { OverfittingMetrics } from '@/lib/optimization';

export interface OverfittingResultsPanelProps {
  result: OverfittingMetrics;
}

export function OverfittingResultsPanel({ result }: OverfittingResultsPanelProps) {
  return (
    <div id="overfitting-results" className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
          <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">
            DSR (Deflated Sharpe) <InfoTip metric="dsr" />
          </span>
          <p className="mt-1 text-2xl font-bold text-emerald-900 dark:text-emerald-400">
            {(result.dsr * 100).toFixed(1)}%
          </p>
          <span className="text-[10px] text-emerald-600">Confidence above zero</span>
        </div>
        <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
          <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">
            PSR (Probabilistic SR) <InfoTip metric="psr" />
          </span>
          <p className="mt-1 text-2xl font-bold text-ink">{(result.psr * 100).toFixed(1)}%</p>
          <span className="text-[10px] text-ink/65">Higher moments adjusted</span>
        </div>
        <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
          <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">
            Min Track Record (MinTRL) <InfoTip metric="min_trl" />
          </span>
          <p className="mt-1 text-2xl font-bold text-ink">{result.min_trl.toFixed(1)}</p>
          <span className="text-[10px] text-ink/65">Obs periods required</span>
        </div>
        <div className="rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4">
          <span className="inline-flex items-center gap-1 text-[11px] text-ink/65 uppercase">
            CSCV PBO <InfoTip metric="pbo" />
          </span>
          <p className="mt-1 text-2xl font-bold text-rose-500">{(result.pbo * 100).toFixed(1)}%</p>
          <span className="text-[10px] text-rose-500 font-medium">Overfitting risk</span>
        </div>
      </div>

      <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs space-y-4">
        <h3 className="text-sm font-semibold text-ink">Statistical Diagnostics Summary</h3>
        <div className="grid grid-cols-2 gap-4 text-xs font-mono">
          <div className="rounded-lg bg-ink/[0.02] p-3">
            <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
              Best Observed Sharpe <InfoTip metric="best_sharpe" />
            </span>
            <strong className="text-base text-ink">{result.best_sharpe.toFixed(3)}</strong>
          </div>
          <div className="rounded-lg bg-ink/[0.02] p-3">
            <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
              Expected Max Sharpe (E[max]) <InfoTip metric="expected_max_sharpe" />
            </span>
            <strong className="text-base text-ink">{result.expected_max_sharpe.toFixed(3)}</strong>
          </div>
          <div className="rounded-lg bg-ink/[0.02] p-3">
            <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
              Sharpe Variance Across Trials <InfoTip metric="sharpe_variance" />
            </span>
            <strong className="text-base text-ink">{result.sharpe_variance.toFixed(4)}</strong>
          </div>
          <div className="rounded-lg bg-ink/[0.02] p-3">
            <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
              Total Trials Tested <InfoTip metric="num_trials" />
            </span>
            <strong className="text-base text-ink">{result.num_trials}</strong>
          </div>
          {result.dsr_autocorr != null && (
            <div className="rounded-lg bg-ink/[0.02] p-3">
              <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
                DSR (Autocorr-Adjusted)
              </span>
              <strong className="text-base text-ink">{(result.dsr_autocorr * 100).toFixed(1)}%</strong>
            </div>
          )}
          {result.n_eff != null && (
            <div className="rounded-lg bg-ink/[0.02] p-3">
              <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
                Effective Sample Size (N_eff)
              </span>
              <strong className="text-base text-ink">
                {result.n_eff.toFixed(1)} / {result.num_observations}
              </strong>
            </div>
          )}
          {result.m_eff != null && (
            <div className="rounded-lg bg-ink/[0.02] p-3">
              <span className="flex items-center gap-1 text-ink/65 text-[10px] uppercase font-sans">
                Effective Trials (M_eff)
              </span>
              <strong className="text-base text-ink">
                {result.m_eff.toFixed(1)} / {result.num_trials}
              </strong>
            </div>
          )}
        </div>
        {result.n_eff != null && result.n_eff < 0.7 * result.num_observations && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] leading-5 text-amber-800 dark:text-amber-200/90">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>
              Serial correlation detected (N<sub>eff</sub> &lt; 70% of observations). Prefer the autocorrelation-adjusted DSR above over the IID estimate.
            </span>
          </div>
        )}
        {result.m_eff != null && result.m_eff < 0.7 * result.num_trials && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] leading-5 text-amber-800 dark:text-amber-200/90">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>
              Strong trial correlation detected (M<sub>eff</sub> &lt; 70% of {result.num_trials} trials). Many parameter combinations move together, so effective independent breadth is lower than nominal trial count.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
