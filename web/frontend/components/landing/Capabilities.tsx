'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

type Regime = 'overfit' | 'validated';

const REGIMES: Record<
  Regime,
  {
    label: string;
    eyebrow: string;
    headline: string;
    summary: string;
    mean: number;
    sigma: number;
    drift: number;
    vol: number;
    var99: string;
    dsr: string;
    pbo: string;
  }
> = {
  overfit: {
    label: 'Unchecked Parameter Sweep',
    eyebrow: 'In-sample illusion',
    headline: 'High backtest Sharpe. Fragile out-of-sample dispersion.',
    summary:
      'Testing dozens of parameter combinations on one historical slice fits noise. Once live, paths diverge sharply and left-tail drawdowns dominate.',
    mean: 0.36,
    sigma: 0.24,
    drift: 0.015,
    vol: 0.14,
    var99: '-18.4%',
    dsr: '0.21 (Fail)',
    pbo: '68% overfit risk',
  },
  validated: {
    label: 'Validated Strategy (DSR + Holdout)',
    eyebrow: 'Out-of-sample discipline',
    headline: 'Controlled path dispersion. Verified tail resilience.',
    summary:
      'Walk-forward windows, Deflated Sharpe adjustment, and a metered blind Holdout Vault confirm the underlying signal survives unseen regimes.',
    mean: 0.62,
    sigma: 0.125,
    drift: 0.085,
    vol: 0.055,
    var99: '-6.8%',
    dsr: '0.94 (Pass)',
    pbo: '11% overfit risk',
  },
};

function gaussian(x: number, mean: number, sigma: number) {
  const z = (x - mean) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}

function generateSamplePaths(seedBase: number, drift: number, vol: number, count = 14, steps = 40): string[] {
  const W = 540;
  const H = 132;
  const baseY = H * 0.58;
  const paths: string[] = [];

  for (let p = 0; p < count; p++) {
    let s = (seedBase + p * 7919) >>> 0;
    const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    let y = 0;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      if (i > 0) {
        const z = Math.sqrt(-2 * Math.log(rand() || 1e-12)) * Math.cos(2 * Math.PI * rand());
        y += drift / steps + (vol / Math.sqrt(steps)) * z;
      }
      const px = 12 + u * (W - 24);
      const py = Math.max(10, Math.min(H - 10, baseY - y * 240));
      pts.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
    }
    paths.push(pts.join(' '));
  }
  return paths;
}

/**
 * Chapter I (Warm Ivory): Why Quantitative Strategy Validation Matters.
 * Asymmetric editorial split + live Monte Carlo Path Dispersion & Return Density explorer.
 */
export function Capabilities() {
  const reduce = useReducedMotion();
  const [regime, setRegime] = useState<Regime>('validated');
  const current = REGIMES[regime];

  const { paths, curvePath, areaPath, tailPath } = useMemo(() => {
    const W = 540;
    const H = 176;
    const padX = 12;
    const baseY = H - 22;
    const maxY = 3.5;
    const pts: { x: number; y: number; u: number }[] = [];
    const steps = 96;

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const density = gaussian(u, current.mean, current.sigma);
      const px = padX + u * (W - padX * 2);
      const py = baseY - Math.min(1, density / maxY) * (H - 42);
      pts.push({ x: px, y: py, u });
    }

    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${baseY} L${pts[0].x.toFixed(1)},${baseY} Z`;
    const tailPts = pts.filter((p) => p.u <= 0.28);
    const tail =
      tailPts.length > 1
        ? `${tailPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} L${tailPts[tailPts.length - 1].x.toFixed(1)},${baseY} L${tailPts[0].x.toFixed(1)},${baseY} Z`
        : '';

    return {
      paths: generateSamplePaths(regime === 'validated' ? 104729 : 44111, current.drift, current.vol),
      curvePath: line,
      areaPath: area,
      tailPath: tail,
    };
  }, [current, regime]);

  return (
    <section
      id="features"
      className="scroll-mt-20 bg-[#F4F0E8] py-24 text-[#111115] lg:py-36"
    >
      <div className="mx-auto grid max-w-[1380px] gap-16 px-6 sm:px-10 lg:grid-cols-12 lg:items-start">
        {/* Left: Editorial Thesis (5 cols, sticky) */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="lg:sticky lg:top-28 lg:col-span-5"
        >
          <div className="flex items-center gap-3">
            <span className="h-px w-8 bg-[#8B6F3D]" aria-hidden />
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#8B6F3D]">
              01 / Why Validation Matters
            </p>
          </div>

          <h2 className="mt-5 text-[2.2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#111115] sm:text-[3rem]">
            Most backtests flatter the past. Markets punish the{' '}
            <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#8B6F3D]">
              overfit.
            </span>
          </h2>

          <p className="mt-6 text-[15.5px] leading-7 text-[#111115]/75">
            Running enough parameter sweeps on historical prices will always uncover a curve that looks profitable.
            Without statistical controls, it is impossible to separate real market structure from noise.
          </p>
          <p className="mt-4 text-[15.5px] leading-7 text-[#111115]/75">
            SpectraLabs embeds institutional validation directly into the research loop—enforcing zero look-ahead bias,
            measuring <strong className="font-semibold text-[#111115]">Deflated Sharpe</strong> and{' '}
            <strong className="font-semibold text-[#111115]">Probability of Backtest Overfitting</strong>, and locking
            unseen data inside a metered <strong className="font-semibold text-[#111115]">Holdout Vault</strong>.
          </p>
        </motion.div>

        {/* Right: Architectural Mathematical Explorer (7 cols) */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.75, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="border-t border-[#111115]/15 pt-8 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-12 lg:pt-0"
        >
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111115]/12 pb-6">
            <div>
              <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-[#8B6F3D]">
                {current.eyebrow}
              </p>
              <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-[#111115] sm:text-2xl">
                {current.headline}
              </h3>
            </div>

            <div
              role="tablist"
              aria-label="Validation regime comparison"
              className="inline-flex rounded-full border border-[#111115]/15 bg-[#EAE4D7] p-1"
            >
              {(['overfit', 'validated'] as const).map((key) => {
                const active = regime === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRegime(key)}
                    className={cn(
                      'rounded-full px-4 py-1.5 text-xs font-semibold transition-all',
                      active
                        ? 'bg-[#111115] text-[#F4F0E8]'
                        : 'text-[#111115]/60 hover:text-[#111115]',
                    )}
                  >
                    {REGIMES[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-4 text-sm leading-6 text-[#111115]/70">{current.summary}</p>

          {/* Simulated Out-of-Sample Path Fan */}
          <div className="mt-8">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-[#111115]/50">
              <span>Simulated Out-of-Sample Trajectories (14 Regimes)</span>
              <span>t₀ → t₂₅₂</span>
            </div>
            <svg viewBox="0 0 540 132" className="mt-2 w-full overflow-visible" aria-hidden>
              <line x1="12" y1="76" x2="528" y2="76" stroke="#111115" strokeOpacity="0.12" strokeDasharray="3 3" />
              {paths.map((d, i) => (
                <motion.path
                  key={`${regime}-${i}`}
                  d={d}
                  fill="none"
                  stroke={i === 0 ? '#111115' : regime === 'validated' ? '#8B6F3D' : '#9F1239'}
                  strokeOpacity={i === 0 ? 0.9 : 0.28 + (i % 4) * 0.08}
                  strokeWidth={i === 0 ? 1.8 : 1.0}
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, delay: i * 0.025, ease: 'easeOut' }}
                />
              ))}
            </svg>
          </div>

          {/* Terminal Return Density & Tail Risk */}
          <div className="mt-6 border-t border-[#111115]/10 pt-6">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-[#111115]/50">
              <span>Terminal Return Density</span>
              <span className="text-[#9F1239]">Shaded: Left-Tail 99% VaR / CVaR</span>
            </div>
            <svg viewBox="0 0 540 176" className="mt-2 w-full overflow-visible" aria-hidden>
              <line x1="12" y1="154" x2="528" y2="154" stroke="#111115" strokeOpacity="0.16" />
              <motion.path
                d={areaPath}
                fill="#111115"
                fillOpacity="0.06"
                animate={{ d: areaPath }}
                transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
              />
              {tailPath && (
                <motion.path
                  d={tailPath}
                  fill="#9F1239"
                  fillOpacity="0.22"
                  animate={{ d: tailPath }}
                  transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
                />
              )}
              <motion.path
                d={curvePath}
                fill="none"
                stroke="#111115"
                strokeWidth="1.9"
                animate={{ d: curvePath }}
                transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
              />
            </svg>
          </div>

          {/* Tabular Quantitative Metrics */}
          <dl className="mt-6 grid grid-cols-3 gap-6 border-t border-[#111115]/12 pt-6">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#111115]/50">99% Tail VaR</dt>
              <dd className="num mt-1.5 text-2xl font-semibold text-[#111115]">{current.var99}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#111115]/50">Deflated Sharpe</dt>
              <dd className="num mt-1.5 text-2xl font-semibold text-[#8B6F3D]">{current.dsr}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#111115]/50">CSCV / PBO</dt>
              <dd className="num mt-1.5 text-2xl font-semibold text-[#111115]">{current.pbo}</dd>
            </div>
          </dl>
        </motion.div>
      </div>
    </section>
  );
}
