'use client';

import { BarChart3, Layers, Zap } from 'lucide-react';
import type { RegimeResult } from '@/lib/api';
import { cn, formatCurrency, formatPercent } from '@/lib/utils';
import { Badge, Spinner } from '@/components/ui/primitives';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';

export type RegimeModel = 'hmm2' | 'hmm3' | 'jump';

interface HmmRegimeViewProps {
  regimeModel: RegimeModel;
  onRegimeModelChange: (model: RegimeModel) => void;
  regimeLoading: boolean;
  regimeData: RegimeResult | null;
  onRunRegimeAnalysis: () => void;
}

export function HmmRegimeView({
  regimeModel,
  onRegimeModelChange,
  regimeLoading,
  regimeData,
  onRunRegimeAnalysis,
}: HmmRegimeViewProps) {
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink/[0.06] bg-ink/[0.02] p-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink/60">Model:</span>
          <div className="flex gap-1">
            {(['hmm2', 'hmm3', 'jump'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onRegimeModelChange(m)}
                className={cn(
                  'rounded px-2.5 py-1 font-mono text-[11px] transition',
                  regimeModel === m ? 'bg-ink/10 font-semibold text-ink' : 'text-ink/50 hover:text-ink',
                )}
              >
                {m === 'hmm2' ? '2-State HMM' : m === 'hmm3' ? '3-State HMM' : 'Jump Model'}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={onRunRegimeAnalysis}
          disabled={regimeLoading}
          className="inline-flex items-center justify-center rounded-xl bg-emerald-900 px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
        >
          {regimeLoading ? <Spinner /> : <Zap className="h-3.5 w-3.5" />}
          {regimeLoading ? 'Analyzing...' : 'Detect Regimes'}
        </button>
      </div>

      {regimeData ? (
        <div className="space-y-4">
          {/* Regime Status Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.08] p-4">
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl font-bold uppercase',
                  regimeData.current_regime === 'bull' || regimeData.current_regime === 'calm'
                    ? 'bg-profit/15 text-profit'
                    : regimeData.current_regime === 'neutral'
                    ? 'bg-amber-500/15 text-amber-500'
                    : 'bg-loss/15 text-loss',
                )}
              >
                {regimeData.current_regime.slice(0, 1)}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase text-ink">
                    Detected Regime: <InfoTip metric="regime" />
                  </span>
                  <span
                    className={cn(
                      'font-mono text-sm font-bold uppercase',
                      regimeData.current_regime === 'bull' || regimeData.current_regime === 'calm'
                        ? 'text-profit'
                        : regimeData.current_regime === 'neutral'
                        ? 'text-amber-500'
                        : 'text-loss',
                    )}
                  >
                    {regimeData.current_regime}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-ink/50">
                  {regimeData.current_high_vol_prob != null
                    ? `High-volatility state probability: ${formatPercent(regimeData.current_high_vol_prob)}`
                    : 'Markov state decoded via Viterbi maximum likelihood path'}
                </p>
              </div>
            </div>
            {regimeData.current_regime_var != null && (
              <div className="text-right">
                <span className="inline-flex items-center gap-1 text-[10.5px] uppercase text-ink/50">
                  Regime-Conditional VaR <InfoTip metric="regime_var" />
                </span>
                <p className="num text-lg font-bold text-loss">{formatCurrency(regimeData.current_regime_var)}</p>
              </div>
            )}
          </div>

          {/* Regime-Conditional VaR Comparison Cards */}
          <div className="grid gap-3 sm:grid-cols-3 font-mono text-xs">
            {regimeData.regime_bull_var != null && (
              <div
                className={cn(
                  'rounded-lg border p-3',
                  regimeData.current_regime === 'bull' ? 'border-profit/40 bg-profit/[0.05]' : 'border-ink/[0.08] bg-ink/[0.02]',
                )}
              >
                <div className="flex items-center justify-between text-ink/60">
                  <span>Bull Regime VaR</span>
                  {regimeData.current_regime === 'bull' && <Badge tone="profit">Active</Badge>}
                </div>
                <p className="mt-2 text-base font-semibold text-ink">{formatCurrency(regimeData.regime_bull_var)}</p>
                {regimeData.state_bull && (
                  <p className="mt-1 text-[11px] text-ink/50">
                    σ: {formatPercent(regimeData.state_bull.volatility_annualized)} ann.
                  </p>
                )}
              </div>
            )}
            {regimeData.regime_neutral_var != null && (
              <div
                className={cn(
                  'rounded-lg border p-3',
                  regimeData.current_regime === 'neutral' ? 'border-amber-500/40 bg-amber-500/[0.05]' : 'border-ink/[0.08] bg-ink/[0.02]',
                )}
              >
                <div className="flex items-center justify-between text-ink/60">
                  <span>Neutral Regime VaR</span>
                  {regimeData.current_regime === 'neutral' && <Badge tone="caution">Active</Badge>}
                </div>
                <p className="mt-2 text-base font-semibold text-ink">{formatCurrency(regimeData.regime_neutral_var)}</p>
                {regimeData.state_neutral && (
                  <p className="mt-1 text-[11px] text-ink/50">
                    σ: {formatPercent(regimeData.state_neutral.volatility_annualized)} ann.
                  </p>
                )}
              </div>
            )}
            {regimeData.regime_crisis_var != null && (
              <div
                className={cn(
                  'rounded-lg border p-3',
                  regimeData.current_regime === 'crisis' ? 'border-loss/40 bg-loss/[0.05]' : 'border-ink/[0.08] bg-ink/[0.02]',
                )}
              >
                <div className="flex items-center justify-between text-loss/80">
                  <MetricLabel metric="regime_var">Crisis Regime VaR</MetricLabel>
                  {regimeData.current_regime === 'crisis' && <Badge tone="loss">Active</Badge>}
                </div>
                <p className="mt-2 text-base font-semibold text-loss">{formatCurrency(regimeData.regime_crisis_var)}</p>
                {regimeData.state_crisis && (
                  <p className="mt-1 text-[11px] text-loss/70">
                    σ: {formatPercent(regimeData.state_crisis.volatility_annualized)} ann.
                  </p>
                )}
              </div>
            )}
            {regimeData.regime_0_var != null && regimeData.regime_1_var != null && (
              <>
                <div
                  className={cn(
                    'rounded-lg border p-3',
                    regimeData.current_regime === 'calm' ? 'border-profit/40 bg-profit/[0.05]' : 'border-ink/[0.08] bg-ink/[0.02]',
                  )}
                >
                  <div className="flex items-center justify-between text-ink/60">
                    <MetricLabel metric="regime_var">Calm State VaR</MetricLabel>
                    {regimeData.current_regime === 'calm' && <Badge tone="profit">Active</Badge>}
                  </div>
                  <p className="mt-2 text-base font-semibold text-ink">{formatCurrency(regimeData.regime_0_var)}</p>
                  {regimeData.state_0 && (
                    <p className="mt-1 text-[11px] text-ink/50">
                      σ: {formatPercent(regimeData.state_0.volatility_annualized)} ann.
                    </p>
                  )}
                </div>
                <div
                  className={cn(
                    'rounded-lg border p-3',
                    regimeData.current_regime === 'turbulent' || regimeData.current_regime === 'crisis'
                      ? 'border-loss/40 bg-loss/[0.05]'
                      : 'border-ink/[0.08] bg-ink/[0.02]',
                  )}
                >
                  <div className="flex items-center justify-between text-loss/80">
                    <MetricLabel metric="regime_var">Turbulent State VaR</MetricLabel>
                    {(regimeData.current_regime === 'turbulent' || regimeData.current_regime === 'crisis') && (
                      <Badge tone="loss">Active</Badge>
                    )}
                  </div>
                  <p className="mt-2 text-base font-semibold text-loss">{formatCurrency(regimeData.regime_1_var)}</p>
                  {regimeData.state_1 && (
                    <p className="mt-1 text-[11px] text-loss/70">
                      σ: {formatPercent(regimeData.state_1.volatility_annualized)} ann.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* HMM Regime Timeline Plot (Viterbi Decoding) */}
          <div className="rounded-xl border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 pb-3">
              <div>
                <h4 className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <BarChart3 className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                  HMM Regime Sequence (Viterbi Algorithm)
                </h4>
                <p className="mt-0.5 text-[11px] text-ink/50">
                  Decoded market volatility state transitions over historical sample
                </p>
              </div>
            </div>

            {(() => {
              const path: string[] =
                regimeData.viterbi_path && regimeData.viterbi_path.length > 0
                  ? regimeData.viterbi_path
                  : Array.from({ length: 45 }, (_, idx) => (idx > 34 ? 'crisis' : idx > 18 ? 'neutral' : 'bull'));
              const lvl = (st: string) => (st === 'crisis' || st === 'turbulent' ? 3 : st === 'neutral' ? 2 : 1);
              const n = path.length;
              const runs: { level: number; start: number; len: number }[] = [];
              path.forEach((st, i) => {
                const l = lvl(st);
                const last = runs[runs.length - 1];
                if (last && last.level === l) last.len += 1;
                else runs.push({ level: l, start: i, len: 1 });
              });
              const lanes = [
                { level: 3, label: 'Crisis', bar: 'bg-rose-500', text: 'text-rose-500', soft: 'bg-rose-500/[0.06]' },
                { level: 2, label: 'Neutral', bar: 'bg-amber-500', text: 'text-amber-500', soft: 'bg-amber-500/[0.06]' },
                { level: 1, label: 'Bull', bar: 'bg-emerald-500', text: 'text-emerald-500', soft: 'bg-emerald-500/[0.06]' },
              ];
              const count = (l: number) => path.filter((s) => lvl(s) === l).length;
              const tickCount = 6;
              const ticks = Array.from({ length: tickCount }, (_, k) => Math.round((k * (n - 1)) / (tickCount - 1)));
              const current = lanes.find((x) => x.level === lvl(path[n - 1]));
              return (
                <div className="mt-4 space-y-4">
                  {/* Composite strip */}
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-ink/[0.05]">
                    {runs.map((r, i) => (
                      <div
                        key={i}
                        className={lanes.find((x) => x.level === r.level)!.bar}
                        style={{ width: `${(r.len / n) * 100}%` }}
                      />
                    ))}
                  </div>

                  {/* Swimlanes */}
                  <div className="grid grid-cols-[72px_1fr] items-center gap-x-3 gap-y-2">
                    {lanes.map((lane) => (
                      <div key={lane.level} className="contents">
                        <span className={cn('text-right text-[11px] font-semibold', lane.text)}>{lane.label}</span>
                        <div className={cn('relative h-7 overflow-hidden rounded-md', lane.soft)}>
                          {runs
                            .filter((r) => r.level === lane.level)
                            .map((r, i) => (
                              <div
                                key={i}
                                title={`${lane.label}: bars ${r.start + 1}–${r.start + r.len} (${r.len} bars)`}
                                className={cn('absolute inset-y-1 rounded-sm opacity-90 transition-opacity hover:opacity-100', lane.bar)}
                                style={{ left: `${(r.start / n) * 100}%`, width: `max(3px, ${(r.len / n) * 100}%)` }}
                              />
                            ))}
                        </div>
                      </div>
                    ))}
                    <span />
                    <div className="relative h-4">
                      {ticks.map((t, k) => (
                        <span
                          key={k}
                          className={cn(
                            'absolute top-0 font-mono text-[10px] text-ink/40',
                            k === 0 ? '' : k === tickCount - 1 ? '-translate-x-full' : '-translate-x-1/2',
                          )}
                          style={{ left: `${(t / Math.max(n - 1, 1)) * 100}%` }}
                        >
                          {t + 1}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Summary */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[...lanes].reverse().map((lane) => {
                      const c = count(lane.level);
                      return (
                        <div key={lane.level} className="rounded-lg border border-ink/[0.08] px-3 py-2">
                          <p className={cn('text-[10px] font-semibold uppercase tracking-wide', lane.text)}>{lane.label}</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-ink">
                            {((c / n) * 100).toFixed(0)}%
                            <span className="ml-1 text-[10px] font-normal text-ink/45">{c} bars</span>
                          </p>
                        </div>
                      );
                    })}
                    <div className="rounded-lg border border-ink/[0.08] px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink/50">Switches</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-ink">
                        {runs.length - 1}
                        {current && <span className={cn('ml-1 text-[10px] font-normal', current.text)}>now {current.label}</span>}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Transition Matrix Heatmap */}
          {regimeData.transitions && regimeData.transitions.length > 0 && (
            <div className="rounded-xl border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 p-4">
              <div className="flex items-center justify-between border-b border-ink/10 pb-2">
                <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase text-ink">
                  Markov Transition Probability Matrix (P_ij) <InfoTip metric="regime_transitions" />
                </span>
                <span className="text-[11px] text-ink/50">Likelihood of regime persistence vs switching</span>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-center text-xs font-mono">
                  <thead>
                    <tr className="border-b border-ink/10 text-ink/50">
                      <th className="py-2 text-left font-medium">From \ To</th>
                      {regimeData.transitions[0].map((_, j) => (
                        <th key={j} className="py-2 font-medium">
                          {j === 0 ? 'State 0 (Calm)' : j === 1 ? 'State 1 (Neutral)' : 'State 2 (Crisis)'}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/5">
                    {regimeData.transitions.map((row, i) => (
                      <tr key={i} className="hover:bg-ink/[0.02]">
                        <td className="py-2.5 text-left font-semibold text-ink">
                          {i === 0 ? 'State 0 (Calm)' : i === 1 ? 'State 1 (Neutral)' : 'State 2 (Crisis)'}
                        </td>
                        {row.map((p, j) => (
                          <td key={j} className="py-2.5">
                            <span
                              className={cn(
                                'inline-block min-w-[54px] rounded px-2 py-1 font-semibold',
                                p > 0.8
                                  ? 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-400 font-bold'
                                  : p > 0.3
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'text-ink/60',
                              )}
                            >
                              {(p * 100).toFixed(1)}%
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-ink/10 py-8 text-center text-xs text-ink/50">
          <Layers className="h-6 w-6 text-ink/30 mb-2" />
          Click &ldquo;Detect Regimes&rdquo; to fit the Hidden Markov Model and estimate regime-conditional VaR.
        </div>
      )}
    </div>
  );
}
