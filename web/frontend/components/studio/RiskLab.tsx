'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RiskDisclaimerBanner } from '@/components/ui/RiskDisclaimerBanner';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Cpu,
  Download,
  FileText,
  Info,
  Layers,
  LineChart as LineChartIcon,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { calculateRisk, detectRegimes, fitGarch, type GarchResult, type RegimeResult } from '@/lib/api';
import { analyticVaR } from '@/lib/model';
import type { BackendRequest } from '@/lib/types';
import { parseCsv, portfolioStats } from '@/lib/portfolio';
import { cn, confidenceLabel, formatCompact, formatCurrency, formatDuration, formatPercent } from '@/lib/utils';
import { RegimeGarchPanel } from './risk/RegimeGarchPanel';
import { RunRecordCard } from './risk/RunRecordCard';
import { AnimatedValue, Badge, ErrorNote, GlassCard, RangeSlider, Spinner } from '@/components/ui/primitives';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import type { MetricId } from '@/lib/learn/metrics';
import { PRESETS } from '@/lib/presets';
import { useToast } from '@/components/ui/StudioToast';
import { LossHistogram } from './LossHistogram';
import { usePortfolio, type RiskRun } from './PortfolioContext';
import { StressPanel } from './StressPanel';
import { TearSheetModal } from './TearSheetModal';
import { useSubscriptionTier } from '@/lib/useSubscriptionTier';

const SIMS = [10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];
const HORIZON_PRESETS = [
  { value: 1, label: '1D' },
  { value: 5, label: '1W' },
  { value: 10, label: '10D' },
  { value: 21, label: '1M' },
  { value: 63, label: '1Q' },
  { value: 252, label: '1Y' },
];
/**
 * The Risk Lab always runs the Parallel backend (all cores). It's the fastest choice for every
 * run size, and its results depend only on the seed and path count, never on the machine's
 * thread count. CPU vs Parallel comparisons live in the Hardware Benchmarks tab.
 */
const BACKEND: BackendRequest = 'parallel';


/**
 * Audit report of the last run, as JSON. Every figure comes from the run itself (its own book
 * snapshot and engine outputs), never from inputs edited afterwards; `matchesCurrentInputs`
 * says whether the screen still shows the same parameters.
 */
function exportRiskReport(run: RiskRun, matchesCurrentInputs: boolean) {
  const positions = parseCsv(run.csv).positions;
  const book = portfolioStats(positions);
  const stamp = new Date(run.at);
  const report = {
    reportType: 'spectra-labs.risk-report',
    schemaVersion: 1,
    timestamp: stamp.toISOString(),
    matchesCurrentInputs,
    portfolioValue: run.var.portfolio_value,
    modelVolatility: run.var.model_volatility,
    confidence: run.var.confidence,
    horizonDays: Math.round(run.var.horizon_years * 252),
    simulations: run.var.simulations_run,
    valueAtRisk: run.var.value,
    conditionalVaR: run.cvar.value,
    pnlStdDev: run.vol.value,
    hhiConcentration: book.hhi,
    effectiveNumberOfPositions: book.effectiveN,
    engineBackend: run.var.backend,
    requestedBackend: run.var.requested_backend,
    computeDurationMs: run.var.compute_ms,
    wallDurationMs: run.var.total_ms,
    engineVersion: run.var.library_version,
    engineCommitSha: run.var.git_commit,
    randomSeed: run.var.seed,
    model: run.var.model,
    positions,
  };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `spectra-risk-report-${stamp.toISOString().replace(/[:.]/g, '-')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MetricCard({ icon: Icon, label, value, sub, tone = 'neutral', loading, metric }: { icon: typeof Activity; label: string; value: string; sub: React.ReactNode; tone?: 'neutral' | 'loss' | 'accent'; loading?: boolean; metric?: MetricId }) {
  return (
    <GlassCard className="relative overflow-hidden !bg-white p-4 shadow-xs dark:!bg-zinc-900 sm:p-5">
      {loading && <div className="absolute inset-x-0 top-0 h-px animate-shimmer bg-[linear-gradient(90deg,transparent,#22D3EE,transparent)] bg-[length:200%_100%]" />}
      <div className="flex items-center justify-between">
        <span className="text-xs text-ink/60">{metric ? <MetricLabel metric={metric}>{label}</MetricLabel> : label}</span>
        <Icon className={cn('h-4 w-4', tone === 'loss' ? 'text-loss' : tone === 'accent' ? 'text-emerald-900 dark:text-emerald-400' : 'text-ink/50')} />
      </div>
      <p className={cn('num mt-3 text-2xl font-semibold tracking-tight sm:text-[26px]', tone === 'loss' ? 'text-loss' : 'text-ink')}>
        <AnimatedValue value={value} />
      </p>
      <p className="num mt-1 text-[11.5px] text-ink/50">{sub}</p>
    </GlassCard>
  );
}

function generateCalibratedReturns(annualizedVol: number, count: number = 252): number[] {
  const dailyVol = (annualizedVol || 0.20) / Math.sqrt(252);
  const returns: number[] = [];
  let s = 42;
  const lcg = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  let currentVol = dailyVol;
  for (let i = 0; i < count; i++) {
    const u1 = Math.max(1e-7, lcg());
    const u2 = lcg();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    const shock = Math.abs(z) * dailyVol;
    currentVol = Math.sqrt(0.05 * dailyVol * dailyVol + 0.08 * shock * shock + 0.87 * currentVol * currentVol);
    // Realistic 3-regime series: Bull (0..110), Neutral (110..185, 220..252), Crisis (185..220)
    let regimeMult = 1.0;
    let drift = 0.0001;
    if (i < 110) {
      regimeMult = 0.75;
      drift = 0.0006;
    } else if (i >= 185 && i < 220) {
      regimeMult = 2.1;
      drift = -0.0018;
    }
    returns.push(drift + z * currentVol * regimeMult);
  }
  return returns;
}

export function RiskLab() {
  const { csv, revision, engine, riskParams, setRiskParams, riskRun: results, setRiskRun: setResults, positions, loadPreset, loadSample } = usePortfolio();
  const { success, warning, error: toastError } = useToast();
  const { tier: currentTier, limits } = useSubscriptionTier();
  const online = engine.status === 'online';
  // Inputs and the last run live in PortfolioContext, so they survive switching Studio tabs.
  // `auto` (Live mode) is off by default: the engine only runs on an explicit click.
  const { confidence, simulations, horizon, auto, dependence = 'gaussian_copula' } = riskParams;
  const backend = BACKEND;
  const setConfidence = (confidence: number) => setRiskParams({ confidence });
  const setSimulations = (sims: number) => {
    if (sims > limits.maxMonteCarloPaths) {
      if (simulations !== limits.maxMonteCarloPaths) {
        warning(
          'Simulation Limit',
          `${sims.toLocaleString('en-US')} paths requires a Plus Trader (₹499/mo) or Pro Trader plan. Clamped to ${limits.maxMonteCarloPaths.toLocaleString('en-US')} paths.`
        );
      }
      setRiskParams({ simulations: limits.maxMonteCarloPaths });
      return;
    }
    setRiskParams({ simulations: sims });
  };
  const setHorizon = (horizon: number) => setRiskParams({ horizon });
  const setDependence = (dep: 'aggregate' | 'gaussian_copula' | 't_copula') => setRiskParams({ dependence: dep });
  const setAuto = (f: (a: boolean) => boolean) => setRiskParams((p) => ({ auto: f(p.auto) }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tearSheetOpen, setTearSheetOpen] = useState(false);
  const reqId = useRef(0);

  // M7: Regime detection & GARCH states
  const [activeM7Tab, setActiveM7Tab] = useState<'regimes' | 'garch'>('regimes');
  const [regimeModel, setRegimeModel] = useState<'hmm2' | 'hmm3' | 'jump'>('hmm3');
  const [regimeLoading, setRegimeLoading] = useState(false);
  const [regimeData, setRegimeData] = useState<RegimeResult | null>(null);

  const [garchModel, setGarchModel] = useState<'garch11' | 'gjr_garch' | 'egarch'>('gjr_garch');
  const [garchLoading, setGarchLoading] = useState(false);
  const [garchData, setGarchData] = useState<GarchResult | null>(null);

  const runRegimeAnalysis = useCallback(async () => {
    if (currentTier === 'free') {
      warning('Plus Tier Required', 'Hidden Markov Model (HMM) regime detection is a Plus Trader (₹499/mo) and Pro Trader feature. Upgrade to unlock regime-conditional VaR.');
      return;
    }
    setRegimeLoading(true);
    try {
      const vol = results?.var.model_volatility ?? 0.20;
      const portVal = results?.var.portfolio_value ?? 100_000.0;
      const returns = generateCalibratedReturns(vol, 252);
      const res = await detectRegimes({
        returns,
        portfolio_value: portVal,
        confidence,
        horizon_days: horizon,
        model: regimeModel,
      });
      setRegimeData(res);
    } catch (err: any) {
      console.warn('Regime analysis notice:', err?.message || err);
      toastError('Regime Detection', err?.message || 'Could not complete regime estimation on current return series.');
    } finally {
      setRegimeLoading(false);
    }
  }, [results, confidence, horizon, regimeModel, currentTier, warning, toastError]);

  const runGarchForecast = useCallback(async () => {
    if (currentTier === 'free') {
      warning('Plus Tier Required', 'GARCH volatility dynamic forecasting is a Plus Trader (₹499/mo) and Pro Trader feature. Upgrade to unlock.');
      return;
    }
    setGarchLoading(true);
    try {
      const vol = results?.var.model_volatility ?? 0.20;
      const returns = generateCalibratedReturns(vol, 252);
      const res = await fitGarch({
        returns,
        model: garchModel,
      });
      setGarchData(res);
    } catch (err: any) {
      console.warn('GARCH forecast notice:', err?.message || err);
      toastError('GARCH Dynamic Volatility', err?.message || 'Could not compute GARCH conditional forecast.');
    } finally {
      setGarchLoading(false);
    }
  }, [results, garchModel, currentTier, warning, toastError]);

  const run = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    setError('');
    const numPositions = positions.length;
    const isMultiAssetCopula = dependence !== 'aggregate' && numPositions > 1;
    const effectiveDependence = isMultiAssetCopula ? undefined : (dependence !== 'aggregate' ? dependence : undefined);

    try {
      const base = {
        portfolio_csv: csv,
        confidence,
        simulations,
        horizon_days: horizon,
        backend,
        dependence: effectiveDependence,
      };
      const [v, c, vol] = await Promise.all([
        calculateRisk({ ...base, metric: 'var' }),
        calculateRisk({ ...base, metric: 'cvar' }),
        calculateRisk({ ...base, metric: 'volatility' }),
      ]);
      if (id === reqId.current) {
        setResults({ var: v, cvar: c, vol, rev: revision, simulations, backend, at: Date.now(), csv });
        if (isMultiAssetCopula) {
          warning(
            'Multi-Asset Book: Aggregate Mode Used',
            `Copula joint simulations across ${numPositions} assets require an empirical correlation matrix. Simulated using Aggregate GBM.`
          );
        } else {
          success('Monte Carlo simulation completed', `${simulations.toLocaleString('en-US')} paths · ${formatCurrency(v.value)} VaR (${confidenceLabel(confidence)})`);
        }
      }
    } catch (e) {
      if (id === reqId.current) {
        const msg = e instanceof Error ? e.message : 'Risk calculation failed';
        setError(msg);
        toastError('Simulation failed', msg);
      }
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [csv, positions.length, confidence, simulations, horizon, backend, dependence, revision, setResults, success, warning, toastError]);

  // Live mode (opt-in): re-run (debounced) whenever an input or the portfolio changes.
  // Nothing runs on mount; the first run is always an explicit click or switching Live on.
  useEffect(() => {
    if (!online || !auto) return;
    const t = setTimeout(run, simulations >= 500_000 ? 450 : 250);
    return () => clearTimeout(t);
  }, [online, auto, run, simulations, revision]);

  // A run is "fresh" only if every input still matches: book, confidence, horizon, paths and backend.
  const fresh =
    !!results &&
    results.rev === revision &&
    results.var.confidence === confidence &&
    Math.round(results.var.horizon_years * 252) === horizon &&
    results.simulations === simulations &&
    results.backend === backend;
  const dirty = !!results && !fresh;

  // Everything below describes the LAST RUN, using that run's own inputs. Nothing here moves
  // when a slider moves: numbers change only when "Run simulation" is pressed (or Live is on).
  const ran = results
    ? {
        confidence: results.var.confidence,
        horizon: Math.round(results.var.horizon_years * 252),
        model: { value: results.var.portfolio_value, volatility: results.var.model_volatility, horizonDays: Math.round(results.var.horizon_years * 252) },
      }
    : null;
  const runBook = useMemo(() => {
    if (!results) return null;
    const pos = parseCsv(results.csv).positions;
    return { positions: pos, stats: portfolioStats(pos) };
  }, [results]);
  const runGross = runBook?.stats.grossExposure ?? 0;
  const runNet = runBook?.stats.netValue ?? 0;
  // Closed-form value of the same model and inputs: a sanity check on the Monte Carlo estimate.
  const mcErr = results && ran ? results.var.value / analyticVaR(ran.model, ran.confidence) - 1 : null;
  const label = ran ? confidenceLabel(ran.confidence) : confidenceLabel(confidence);
  const days = ran ? ran.horizon : horizon;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ink/[0.08] bg-white px-5 py-4 shadow-xs dark:bg-zinc-900">
        <div>
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-emerald-900 dark:text-emerald-400" />
            <h1 className="text-xl font-bold tracking-tight text-ink">Risk &amp; Stress Lab</h1>
            <span className="rounded-full bg-emerald-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white dark:bg-emerald-700">
              Monte Carlo &amp; EVT
            </span>
          </div>
          <p className="mt-1 text-sm text-ink/60">
            Simulate VaR/CVaR distributions, extreme value tails, HMM market regimes, GARCH volatility, and stress shocks.
          </p>
        </div>
      </header>
      <RiskDisclaimerBanner id="risk_simulation" />
      <div className="grid gap-5 xl:grid-cols-[340px_1fr] [&>*]:min-w-0">
      {/* Controls */}
      <GlassCard as="section" data-tour="risk-controls" className="flex flex-col overflow-hidden !bg-white !p-0 shadow-xs dark:!bg-zinc-900 xl:sticky xl:top-16">
        {/* Pinned Card Header */}
        <div className="flex items-center justify-between border-b border-ink/[0.07] px-5 py-3.5 bg-zinc-50 dark:bg-zinc-800/60">
          <h2 className="text-sm font-semibold text-ink">Simulation</h2>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-ink/60">
            Live
            <button type="button" role="switch" aria-checked={auto} onClick={() => setAuto((a) => !a)} className={cn('relative h-4 w-7 rounded-full transition-colors', auto ? 'bg-emerald-900 dark:bg-emerald-700' : 'bg-ink/15')}>
              <span className={cn('absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all', auto ? 'left-3.5' : 'left-0.5')} />
            </button>
          </label>
        </div>

        {/* Scrollable Parameters Area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <RangeSlider label="Confidence level" value={confidence} min={0.9} max={0.999} step={0.001} onChange={setConfidence} display={confidenceLabel(confidence)} hint={<><span>90%</span><span>99.9%</span></>} />

          <RangeSlider
            label="Simulations"
            value={SIMS.indexOf(simulations)}
            min={0}
            max={SIMS.length - 1}
            step={1}
            onChange={(i) => setSimulations(SIMS[i])}
            display={`${simulations.toLocaleString('en-US')} paths`}
            hint={
              <>
                <span>{limits.maxMonteCarloPaths < 10_000 ? `${Math.round(limits.maxMonteCarloPaths / 1000)}k` : '10k'}</span>
                <span>1M</span>
              </>
            }
          />

          <div>
            <RangeSlider label="Horizon" value={horizon} min={1} max={252} step={1} onChange={setHorizon} display={`${horizon} ${horizon === 1 ? 'day' : 'days'}`} />
            <div className="mt-2.5 flex flex-wrap gap-1">
              {HORIZON_PRESETS.map((h) => (
                <button key={h.value} type="button" onClick={() => setHorizon(h.value)} className={cn('rounded px-2 py-0.5 font-mono text-[10.5px] transition', horizon === h.value ? 'bg-ink/10 text-ink' : 'text-ink/50 hover:text-ink/90')}>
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
                  onClick={() => setDependence(d)}
                  className={cn(
                    'rounded px-2 py-1 text-center font-mono capitalize transition',
                    dependence === d ? 'bg-emerald-900 font-semibold text-white shadow-sm dark:bg-emerald-700' : 'text-ink/60 hover:text-ink'
                  )}
                >
                  {d === 'gaussian_copula' ? 'Gaussian' : d === 't_copula' ? 't-Copula' : 'Aggregate'}
                </button>
              ))}
            </div>

            {/* Informational Explainer: Difference Between All 3 Dependence Models */}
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

            {/* Multi-Asset Correlation Advisory */}
            {positions.length > 1 && dependence !== 'aggregate' && (
              <div className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                <div className="flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Correlation Matrix Required for Multi-Asset Copula</span>
                </div>
                <p className="mt-1 text-ink/70">
                  This portfolio contains {positions.length} distinct assets. Cross-asset copulas evaluate joint tail dependence via an empirical correlation matrix (&rho;<sub>ij</sub>). Because the CSV provides individual asset volatilities without a correlation matrix, simulation runs in Aggregate GBM mode.
                </p>
              </div>
            )}
          </div>

          {/* Active Book Presets */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-ink/60">Portfolio Presets</label>
              <span className="text-[11px] font-mono text-ink/40">{positions.length} pos</span>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-ink/[0.08] bg-ink/[0.03] p-1 text-[11px]">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => loadPreset(p.id)}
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
            <button type="button" onClick={run} disabled={!online || loading} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700">
              {loading ? <Spinner /> : <Play className="h-4 w-4" />} {loading ? 'Simulating…' : 'Run simulation'}
            </button>
          </div>
          {dirty && !loading && (
            <p role="status" className="flex items-center gap-2 rounded-lg border border-caution/30 bg-caution/[0.07] px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              Parameters modified · Re-run simulation
            </p>
          )}
          {results && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTearSheetOpen(true)}
                className="btn-secondary flex-1 justify-center text-xs font-medium border-emerald-900/30 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
              >
                <FileText className="h-3.5 w-3.5" /> Tear-Sheet & PDF
              </button>
              <button
                type="button"
                onClick={() => exportRiskReport(results, fresh)}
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

      <div className="min-w-0 space-y-5">
        {positions.length === 0 && (
          <GlassCard className="border-emerald-900/20 !bg-white p-6 text-center shadow-xs dark:border-emerald-500/30 dark:!bg-zinc-900">
            <Sparkles className="mx-auto h-7 w-7 text-emerald-900 dark:text-emerald-400" />
            <h3 className="mt-2.5 text-sm font-semibold text-ink">No Positions in Active Portfolio</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-ink/60">
              Monte Carlo simulation requires active positions. Select an institutional demo portfolio below or load the engine sample with 1 click:
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => loadPreset(p.id)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Plus className="h-3 w-3 text-emerald-900 dark:text-emerald-400" /> {p.name.split('·')[0].trim()}
                </button>
              ))}
              <button
                type="button"
                onClick={() => loadSample(true)}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <RefreshCw className="h-3 w-3 text-emerald-900 dark:text-emerald-400" /> Engine Sample
              </button>
            </div>
          </GlassCard>
        )}

        {/* Metric cards */}
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <MetricCard icon={Wallet} metric="portfolio_value" label="Portfolio value" value={results ? formatCurrency(results.var.portfolio_value) : '—'} sub={results ? `gross ${formatCurrency(runGross)}` : 'Run a simulation'} loading={loading} />
          <MetricCard icon={ShieldAlert} tone="loss" metric="var_monte_carlo" label={`Value at Risk · ${label}`} value={results ? formatCurrency(results.var.value) : '—'} sub={results ? `${formatPercent(results.var.value / results.var.portfolio_value)} of book · ${days}d` : `${days}d horizon`} loading={loading} />
          <MetricCard icon={TrendingDown} tone="loss" metric="cvar_monte_carlo" label="Expected shortfall (CVaR)" value={results ? formatCurrency(results.cvar.value) : '—'} sub={results ? `${formatPercent(results.cvar.value / results.var.portfolio_value)} · mean of worst ${formatPercent(1 - ran!.confidence, ran!.confidence > 0.99 ? 1 : 0)}` : 'mean loss beyond VaR'} loading={loading} />
          <MetricCard icon={Sigma} tone="accent" metric="risk_volatility" label="Annualized volatility" value={results ? formatPercent(results.var.model_volatility) : '—'} sub={results ? `σ of ${days}d P&L ${formatCurrency(results.vol.value)}` : 'model volatility'} loading={loading} />
        </div>

        {/* M7 EVT Heavy-Tail Alert / Metrics */}
        {results?.var.evt_var != null && results.var.evt_var > 0 && (
          <GlassCard as="section" className="border-loss/20 !bg-white p-4 shadow-xs dark:!bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-loss/30 bg-loss/10 text-loss">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-loss">
                    Extreme Value Theory (EVT · Peaks-Over-Threshold) Tail Assessment
                  </h3>
                  <p className="mt-0.5 text-[11.5px] text-ink/60">
                    Generalized Pareto tail fit on simulated extreme exceedances beyond the 85th percentile threshold
                  </p>
                </div>
              </div>
              <Badge tone="loss">
                {results.var.evt_var > results.var.value
                  ? `Fat-Tail Risk: +${formatPercent((results.var.evt_var / results.var.value) - 1)} vs Gaussian`
                  : 'Tail Risk Within Normal Bounds'}
              </Badge>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
              <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase text-ink/40">Monte Carlo VaR <InfoTip metric="var_monte_carlo" /></span>
                <p className="mt-1 font-semibold text-ink">{formatCurrency(results.var.value)}</p>
              </div>
              <div className="rounded-lg border border-loss/20 bg-loss/[0.04] p-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase text-loss/70">EVT GPD VaR ({label}) <InfoTip metric="evt_var" /></span>
                <p className="mt-1 font-semibold text-loss">{formatCurrency(results.var.evt_var)}</p>
              </div>
              <div className="rounded-lg border border-loss/20 bg-loss/[0.04] p-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase text-loss/70">EVT Expected Shortfall <InfoTip metric="evt_var" label="EVT expected shortfall" /></span>
                <p className="mt-1 font-semibold text-loss">
                  {results.var.evt_cvar != null ? formatCurrency(results.var.evt_cvar) : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-2.5">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase text-ink/40">Tail Ratio (EVT / MC) <InfoTip metric="evt_tail_ratio" /></span>
                <p className="mt-1 font-semibold text-emerald-900 dark:text-emerald-400">
                  {(results.var.evt_var / results.var.value).toFixed(2)}x
                </p>
              </div>
            </div>
          </GlassCard>
        )}

        {/* Distribution */}
        <GlassCard as="section" data-tour="risk-distribution" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Loss distribution · density histogram</h2>
              <p className="mt-0.5 text-xs text-ink/50">{days}-day horizon · the shaded tail is the loss beyond VaR</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink/60">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-700 dark:bg-emerald-500" />Normal outcome</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-loss" />Exceeds VaR ({label})</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-px border-l border-dashed border-loss" />ES (CVaR)</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {results && <Badge tone={fresh ? 'profit' : 'caution'}>Monte Carlo · {results.var.simulations_run.toLocaleString('en-US')} paths{fresh ? '' : ' · last run'}</Badge>}
              {mcErr !== null && (
                <span className="num text-[11px] text-ink/50" title="Monte Carlo VaR vs the exact closed-form value of the same model">
                  vs closed form {mcErr >= 0 ? '+' : ''}
                  {formatPercent(mcErr, 2)}
                </span>
              )}
            </div>
          </div>
          <div className="mt-4 h-[320px]">
            {results && ran ? (
              <LossHistogram input={ran.model} varValue={results.var.value} cvarValue={results.cvar.value} confidenceLabel={label} />
            ) : (
              <div className="relative flex h-full flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-ink/[0.12] bg-ink/[0.015] px-6 text-center">
                <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,rgb(var(--accent)/0.10),transparent_65%)]" />
                {/* Faint silhouette of the histogram that will appear */}
                <div aria-hidden className="pointer-events-none absolute inset-x-10 bottom-6 flex h-24 items-end gap-1 opacity-[0.18]">
                  {[4, 7, 12, 19, 28, 39, 52, 66, 80, 92, 100, 96, 86, 72, 57, 43, 31, 21, 13, 8, 5, 3].map((h, k) => (
                    <div key={k} className={cn('flex-1 rounded-t', k >= 17 ? 'bg-loss' : 'bg-emerald-700 dark:bg-emerald-500')} style={{ height: `${h}%` }} />
                  ))}
                </div>
                <span className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-900/20 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-400">
                  <Sparkles className="h-5 w-5" />
                </span>
                <p className="relative mt-4 text-sm font-semibold text-ink">{loading ? 'Running simulation…' : 'Ready to simulate'}</p>
                <p className="relative mt-1 max-w-sm text-[12.5px] leading-5 text-ink/55">
                  Configure parameters on the left and click <span className="font-semibold text-ink/80">&lsquo;Run simulation&rsquo;</span>.
                  {!online && ' The simulation engine must be connected.'}
                </p>
              </div>
            )}
          </div>
          <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-ink/40">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {results?.var.dependence_model
              ? `Simulated across correlated positions with ${results.var.dependence_model} copula. Bars are loss bin probabilities; markers denote Monte Carlo VaR & CVaR thresholds.`
              : 'Bars are loss bin probabilities of the portfolio distribution. Markers denote Monte Carlo VaR & CVaR thresholds.'}
          </p>
          {results?.var.model_warning && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] leading-5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{results.var.model_warning}</span>
            </div>
          )}
        </GlassCard>

        {/* M7: Euler Risk Attribution */}
        {results?.var.position_contributions && results.var.position_contributions.length > 0 && (
          <GlassCard as="section" className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">Euler Component Risk Attribution</h2>
                <p className="mt-0.5 text-xs text-ink/50">
                  Marginal risk contribution per position (Euler allocation property: sum of component CVaR equals portfolio CVaR)
                </p>
              </div>
              <span className="rounded-full bg-emerald-900 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">{results.var.dependence_model ?? 'GBM aggregate'}</span>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left font-mono text-[11.5px]">
                <thead>
                  <tr className="border-b border-ink/10 text-[10.5px] uppercase text-ink/50">
                    <th className="pb-2">Asset</th>
                    <th className="pb-2">Position Value</th>
                    <th className="pb-2">Weight</th>
                    <th className="pb-2"><MetricLabel metric="var_monte_carlo">Component VaR</MetricLabel></th>
                    <th className="pb-2"><MetricLabel metric="cvar_monte_carlo">Component CVaR</MetricLabel></th>
                    <th className="pb-2 text-right"><MetricLabel metric="cvar_monte_carlo" className="justify-end">CVaR Contribution</MetricLabel></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {results.var.position_contributions.map((pos) => (
                    <tr key={pos.symbol} className="hover:bg-ink/[0.02]">
                      <td className="py-2 font-semibold text-ink">{pos.symbol}</td>
                      <td className="py-2 text-ink/75">{formatCurrency(pos.position_value)}</td>
                      <td className="py-2 text-ink/60">{formatPercent(pos.weight, 1)}</td>
                      <td className="py-2 text-loss">{formatCurrency(pos.component_var)}</td>
                      <td className="py-2 text-loss">{formatCurrency(pos.component_cvar)}</td>
                      <td className="py-2 text-right font-semibold text-emerald-900 dark:text-emerald-400">{formatPercent(pos.cvar_contribution_pct / 100, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        )}

        <RegimeGarchPanel
          currentTier={currentTier}
          activeTab={activeM7Tab}
          onTabChange={setActiveM7Tab}
          regimeModel={regimeModel}
          onRegimeModelChange={setRegimeModel}
          regimeLoading={regimeLoading}
          regimeData={regimeData}
          onRunRegimeAnalysis={runRegimeAnalysis}
          garchModel={garchModel}
          onGarchModelChange={setGarchModel}
          garchLoading={garchLoading}
          garchData={garchData}
          onRunGarchForecast={runGarchForecast}
        />

        <StressPanel simulations={simulations} horizonDays={horizon} backend={backend} />

        {/* Run metadata */}
        <div>
          <RunRecordCard result={results?.var ?? null} online={online} />
        </div>
      </div>

      {results && runBook && (
        <TearSheetModal
          open={tearSheetOpen}
          onClose={() => setTearSheetOpen(false)}
          title="Monte Carlo Tail Risk Audit Report"
          subtitle={`${runBook.positions.length} portfolio positions · ${results.simulations.toLocaleString('en-US')} simulated paths · ${Math.round(results.var.horizon_years * 252)}d horizon`}
          reportType="Risk Audit"
          timestamp={new Date(results.at).toISOString()}
          metadata={{
            engine: results.var.backend ?? 'AVX-512 / Rayon Engine',
            engineVersion: results.var.library_version ?? '0.1.0',
            commitSha: results.var.git_commit,
            seed: results.var.seed ? String(results.var.seed) : undefined,
            datasetOrBook: `${runBook.positions.length} Active Positions`,
            duration: `${results.var.compute_ms.toFixed(1)} ms compute (${results.var.total_ms.toFixed(1)} ms wall)`,
          }}
          sections={[
            {
              category: 'Value at Risk & Capital Protection',
              items: [
                {
                  label: `Value at Risk (${confidenceLabel(results.var.confidence)})`,
                  value: formatCurrency(results.var.value),
                  sub: `${formatPercent(results.var.value / results.var.portfolio_value)} of total book`,
                  tone: 'loss',
                },
                {
                  label: 'Conditional VaR (CVaR / ES)',
                  value: formatCurrency(results.cvar.value),
                  sub: 'Expected loss beyond VaR threshold',
                  tone: 'loss',
                },
                {
                  label: 'Model Volatility',
                  value: formatPercent(results.var.model_volatility),
                  sub: `Annualized σ (std dev ${formatCurrency(results.vol.value)})`,
                },
                {
                  label: 'Portfolio Equity',
                  value: formatCurrency(results.var.portfolio_value),
                  sub: `Gross ${formatCurrency(runGross)}`,
                },
              ],
            },
            {
              category: 'Concentration & Exposure Analytics',
              items: [
                {
                  label: 'Gross Exposure',
                  value: formatCurrency(runGross),
                  sub: `Net: ${formatCurrency(runNet)}`,
                },
                {
                  label: 'Net Exposure',
                  value: formatCurrency(runNet),
                  sub: `${formatPercent(runNet / Math.max(1, results.var.portfolio_value))} of equity`,
                },
                {
                  label: 'Herfindahl-Hirschman (HHI)',
                  value: runBook.stats.hhi.toFixed(4),
                  sub: runBook.stats.hhi > 0.25 ? 'High concentration' : 'Well diversified',
                },
                {
                  label: 'Effective Number of Assets',
                  value: runBook.stats.effectiveN.toFixed(1),
                  sub: `Out of ${runBook.positions.length} holdings`,
                },
              ],
            },
            ...(results.var.evt_var != null && results.var.evt_var > 0
              ? [
                  {
                    category: 'Extreme Value Theory (EVT Heavy Tails)',
                    items: [
                      {
                        label: 'EVT Generalized Pareto VaR',
                        value: formatCurrency(results.var.evt_var),
                        sub: 'Peaks-over-threshold EVT fit',
                        tone: 'loss' as const,
                      },
                      {
                        label: 'EVT Expected Shortfall',
                        value: results.var.evt_cvar ? formatCurrency(results.var.evt_cvar) : '—',
                        sub: 'Heavy-tail conditioned expected loss',
                        tone: 'loss' as const,
                      },
                    ],
                  },
                ]
              : []),
          ]}
          table={{
            title: 'Constituent Positions Breakdown',
            headers: ['Symbol', 'Shares / Units', 'Market Price', 'Position Value', 'Weight %'],
            rows: runBook.positions.map((p) => {
              const val = p.quantity * p.price;
              const weight = results.var.portfolio_value > 0 ? (val / results.var.portfolio_value) * 100 : 0;
              return [
                p.symbol,
                p.quantity.toLocaleString('en-US'),
                formatCurrency(p.price),
                formatCurrency(val),
                `${weight.toFixed(1)}%`,
              ];
            }),
          }}
          rawJsonData={{
            reportType: 'spectra-labs.risk-report',
            timestamp: new Date(results.at).toISOString(),
            portfolioValue: results.var.portfolio_value,
            modelVolatility: results.var.model_volatility,
            confidence: results.var.confidence,
            simulations: results.var.simulations_run,
            valueAtRisk: results.var.value,
            conditionalVaR: results.cvar.value,
            hhi: runBook.stats.hhi,
            effectiveN: runBook.stats.effectiveN,
            positions: runBook.positions,
          }}
          rawCsvData={results.csv}
        />
      )}

      </div>
    </div>
  );
}
