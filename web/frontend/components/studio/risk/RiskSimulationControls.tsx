'use client';

import {
  AlertTriangle,
  Cpu,
  Download,
  FileText,
  Info,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { PRESETS } from '@/lib/presets';
import { cn, confidenceLabel } from '@/lib/utils';
import { ErrorNote, GlassCard, RangeSlider, Spinner } from '@/components/ui/primitives';

export const RISK_SIMS = [10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];
export const RISK_HORIZON_PRESETS = [
  { value: 1, label: '1D' },
  { value: 5, label: '1W' },
  { value: 10, label: '10D' },
  { value: 21, label: '1M' },
  { value: 63, label: '1Q' },
  { value: 252, label: '1Y' },
];

export type DependenceModel = 'aggregate' | 'gaussian_copula' | 't_copula';

interface RiskSimulationControlsProps {
  auto: boolean;
  onToggleAuto: () => void;
  confidence: number;
  onConfidenceChange: (value: number) => void;
  simulations: number;
  onSimulationsChange: (value: number) => void;
  maxMonteCarloPaths: number;
  horizon: number;
  onHorizonChange: (value: number) => void;
  dependence: DependenceModel;
  onDependenceChange: (value: DependenceModel) => void;
  positionsCount: number;
  onLoadPreset: (id: string) => void;
  online: boolean;
  loading: boolean;
  dirty: boolean;
  hasResults: boolean;
  error: string | null;
  onRun: () => void;
  onOpenTearSheet: () => void;
  onExportJson: () => void;
}

export function RiskSimulationControls({
  auto,
  onToggleAuto,
  confidence,
  onConfidenceChange,
  simulations,
  onSimulationsChange,
  maxMonteCarloPaths,
  horizon,
  onHorizonChange,
  dependence,
  onDependenceChange,
  positionsCount,
  onLoadPreset,
  online,
  loading,
  dirty,
  hasResults,
  error,
  onRun,
  onOpenTearSheet,
  onExportJson,
}: RiskSimulationControlsProps) {
  return (
    <GlassCard as="section" data-tour="risk-controls" className="flex flex-col overflow-hidden !bg-white !p-0 shadow-xs dark:!bg-zinc-900 xl:sticky xl:top-16">
      {/* Pinned Card Header */}
      <div className="flex items-center justify-between border-b border-ink/[0.07] px-5 py-3.5 bg-zinc-50 dark:bg-zinc-800/60">
        <h2 className="text-sm font-semibold text-ink">Simulation</h2>
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-ink/60">
          Live
          <button
            type="button"
            role="switch"
            aria-checked={auto}
            onClick={onToggleAuto}
            className={cn('relative h-4 w-7 rounded-full transition-colors', auto ? 'bg-emerald-900 dark:bg-emerald-700' : 'bg-ink/15')}
          >
            <span className={cn('absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all', auto ? 'left-3.5' : 'left-0.5')} />
          </button>
        </label>
      </div>

      {/* Scrollable Parameters Area */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        <RangeSlider
          label="Confidence level"
          value={confidence}
          min={0.9}
          max={0.999}
          step={0.001}
          onChange={onConfidenceChange}
          display={confidenceLabel(confidence)}
          hint={<><span>90%</span><span>99.9%</span></>}
        />

        <RangeSlider
          label="Simulations"
          value={RISK_SIMS.indexOf(simulations)}
          min={0}
          max={RISK_SIMS.length - 1}
          step={1}
          onChange={(i) => onSimulationsChange(RISK_SIMS[i])}
          display={`${simulations.toLocaleString('en-US')} paths`}
          hint={
            <>
              <span>{maxMonteCarloPaths < 10_000 ? `${Math.round(maxMonteCarloPaths / 1000)}k` : '10k'}</span>
              <span>1M</span>
            </>
          }
        />

        <div>
          <RangeSlider label="Horizon" value={horizon} min={1} max={252} step={1} onChange={onHorizonChange} display={`${horizon} ${horizon === 1 ? 'day' : 'days'}`} />
          <div className="mt-2.5 flex flex-wrap gap-1">
            {RISK_HORIZON_PRESETS.map((h) => (
              <button
                key={h.value}
                type="button"
                onClick={() => onHorizonChange(h.value)}
                className={cn('rounded px-2 py-0.5 font-mono text-[10.5px] transition', horizon === h.value ? 'bg-ink/10 text-ink' : 'text-ink/50 hover:text-ink/90')}
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-ink/60">Cross-Asset Dependence</label>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-ink/[0.08] bg-ink/[0.03] p-1 text-[11px]">
            {(['aggregate', 'gaussian_copula', 't_copula'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onDependenceChange(d)}
                className={cn(
                  'rounded px-2 py-1 text-center font-mono capitalize transition',
                  dependence === d ? 'bg-emerald-900 font-semibold text-white shadow-sm dark:bg-emerald-700' : 'text-ink/60 hover:text-ink',
                )}
              >
                {d === 'gaussian_copula' ? 'Gaussian' : d === 't_copula' ? 't-Copula' : 'Aggregate'}
              </button>
            ))}
          </div>

          <div className="mt-2 rounded-lg border border-emerald-900/20 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/30 p-2.5 text-[11px] leading-relaxed text-ink/80">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-400">
              <Info className="h-3.5 w-3.5" />
              <span>Dependence Model Breakdown</span>
            </div>
            {dependence === 'aggregate' && (
              <div className="mt-1 space-y-0.5">
                <p>
                  <strong className="text-ink">Aggregate (1-Factor GBM):</strong> Synthesizes the portfolio into one weighted asset. Fast and baseline, but assumes linear diversification and zero asymmetric tail contagion.
                </p>
                <p className="text-[10px] text-ink/50">Best for: Fast portfolio-level sizing and single-asset sanity checks.</p>
              </div>
            )}
            {dependence === 'gaussian_copula' && (
              <div className="mt-1 space-y-0.5">
                <p>
                  <strong className="text-ink">Gaussian Copula:</strong> Preserves cross-asset pairwise correlations (&rho;<sub>ij</sub>). However, Gaussian tails are asymptotically independent, meaning it underestimates joint crashes when multiple assets fall simultaneously.
                </p>
                <p className="text-[10px] text-ink/50">Best for: Normal market regimes with stable historical correlation matrices.</p>
              </div>
            )}
            {dependence === 't_copula' && (
              <div className="mt-1 space-y-0.5">
                <p>
                  <strong className="text-ink">Student-t Copula (Recommended for Tail Risk):</strong> Features heavy joint tails (&nu; degrees of freedom). Captures non-linear systemic breakdown&mdash;when one asset plunges, correlated assets have a much higher probability of crashing together.
                </p>
                <p className="text-[10px] text-ink/50">Best for: Institutional risk audits, stress scenarios, and severe tail risk.</p>
              </div>
            )}
          </div>

          {positionsCount > 1 && dependence !== 'aggregate' && (
            <div className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
              <div className="flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Correlation Matrix Required for Multi-Asset Copula</span>
              </div>
              <p className="mt-1 text-ink/70">
                This portfolio contains {positionsCount} distinct assets. Cross-asset copulas evaluate joint tail dependence via an empirical correlation matrix (&rho;<sub>ij</sub>). Because the CSV provides individual asset volatilities without a correlation matrix, simulation runs in Aggregate GBM mode.
              </p>
            </div>
          )}
        </div>

        {/* Active Book Presets */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-ink/60">Portfolio Presets</label>
            <span className="text-[11px] font-mono text-ink/40">{positionsCount} pos</span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-ink/[0.08] bg-ink/[0.03] p-1 text-[11px]">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onLoadPreset(p.id)}
                title={`${p.name}: ${p.blurb}`}
                className="truncate rounded px-2 py-1 text-left font-medium text-ink/70 transition hover:bg-ink/[0.06] hover:text-ink focus:outline-none"
              >
                {p.name.split('·')[0].trim()}
              </button>
            ))}
          </div>
        </div>

        <p className="flex items-start gap-2 rounded-lg border border-ink/[0.07] bg-ink/[0.02] px-3 py-2 text-[11px] leading-4 text-ink/50">
          <Cpu className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-900 dark:text-emerald-400" />
          <span>
            Runs on all CPU cores. Results depend only on the seed and path count, so a run is reproducible on any machine.
          </span>
        </p>
      </div>

      {/* Pinned Sticky Action Footer - Always on screen */}
      <div className="border-t border-ink/[0.08] bg-white dark:bg-zinc-900 backdrop-blur-sm px-5 py-3.5 space-y-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onRun}
            disabled={!online || loading}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
          >
            {loading ? <Spinner /> : <Play className="h-4 w-4" />} {loading ? 'Simulating…' : 'Run simulation'}
          </button>
        </div>
        {dirty && !loading && (
          <p role="status" className="flex items-center gap-2 rounded-lg border border-caution/30 bg-caution/[0.07] px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            Parameters modified · Re-run simulation
          </p>
        )}
        {hasResults && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onOpenTearSheet}
              className="btn-secondary flex-1 justify-center text-xs font-medium border-emerald-900/30 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
            >
              <FileText className="h-3.5 w-3.5" /> Tear-Sheet &amp; PDF
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="btn-ghost px-2.5 border border-ink/10 text-xs"
              title="Download audit JSON"
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
          </div>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </GlassCard>
  );
}
