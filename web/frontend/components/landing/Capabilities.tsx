'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

type Regime = 'overfit' | 'validated';

const REGIMES: Record<
  Regime,
  {
    label: string;
    tag: string;
    headline: string;
    summary: string;
    mean: number;
    sigma: number;
    var99: string;
    dsr: string;
    pbo: string;
  }
> = {
  overfit: {
    label: 'Unchecked Backtest',
    tag: 'In-sample illusion',
    headline: 'High backtest Sharpe. Fragile live tail.',
    summary:
      'Testing dozens of parameter combinations on one historical slice inflates apparent returns while hiding left-tail drawdowns.',
    mean: 0.38,
    sigma: 0.24,
    var99: '-18.4%',
    dsr: '0.21 (Fail)',
    pbo: '68% overfit risk',
  },
  validated: {
    label: 'Validated Strategy',
    tag: 'DSR + Holdout Vault',
    headline: 'Tighter dispersion. Controlled tail risk.',
    summary:
      'Walk-forward windows, Deflated Sharpe adjustment, and a metered blind Holdout Vault confirm the signal survives out-of-sample.',
    mean: 0.62,
    sigma: 0.13,
    var99: '-6.8%',
    dsr: '0.94 (Pass)',
    pbo: '11% overfit risk',
  },
};

function gaussian(x: number, mean: number, sigma: number) {
  const z = (x - mean) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}

/**
 * Section 2 & 3: What problem SpectraLabs solves & why quantitative validation matters.
 * Features an interactive probability density comparison (Unchecked vs. Validated).
 */
export function Capabilities() {
  const reduce = useReducedMotion();
  const [regime, setRegime] = useState<Regime>('validated');
  const current = REGIMES[regime];

  const { curvePath, areaPath, tailPath } = useMemo(() => {
    const W = 520;
    const H = 220;
    const padX = 16;
    const baseY = H - 24;
    const maxY = 3.4;
    const pts: { x: number; y: number; u: number }[] = [];
    const steps = 90;

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const density = gaussian(u, current.mean, current.sigma);
      const px = padX + u * (W - padX * 2);
      const py = baseY - Math.min(1, density / maxY) * (H - 48);
      pts.push({ x: px, y: py, u });
    }

    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${baseY} L${pts[0].x.toFixed(1)},${baseY} Z`;

    // Highlight left tail (u <= 0.28) representing 99% VaR / CVaR drawdown region
    const tailPts = pts.filter((p) => p.u <= 0.28);
    const tail =
      tailPts.length > 1
        ? `${tailPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} L${tailPts[tailPts.length - 1].x.toFixed(1)},${baseY} L${tailPts[0].x.toFixed(1)},${baseY} Z`
        : '';

    return { curvePath: line, areaPath: area, tailPath: tail };
  }, [current]);

  return (
    <section id="features" className="scroll-mt-24 border-b border-ink/[0.08] py-24 lg:py-32">
      <div className="mx-auto grid max-w-[1360px] gap-14 px-6 sm:px-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
        {/* Left: Narrative on Problem & Validation */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.6 }}
        >
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-accent">
            01 · The Problem &amp; Validation
          </p>
          <h2 className="mt-4 text-3xl font-bold leading-[1.12] tracking-tight text-ink sm:text-[2.65rem]">
            Most backtests fail in live markets for one reason: overfitting.
          </h2>
          <p className="mt-6 text-[15.5px] leading-7 text-ink/70">
            Running enough parameter sweeps on historical prices will always find a curve that looks profitable. Without
            statistical controls, it is nearly impossible to tell real market edge from noise.
          </p>
          <p className="mt-4 text-[15.5px] leading-7 text-ink/70">
            SpectraLabs embeds institutional validation directly into the research loop—enforcing zero look-ahead bias,
            measuring <strong className="font-semibold text-ink">Deflated Sharpe</strong> and{' '}
            <strong className="font-semibold text-ink">Probability of Backtest Overfitting</strong>, and locking
            out-of-sample data inside a metered <strong className="font-semibold text-ink">Holdout Vault</strong>.
          </p>

          <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-ink/10 pt-6">
            <div>
              <dt className="font-mono text-[10.5px] uppercase tracking-wider text-ink/50">99% Tail VaR</dt>
              <dd className="num mt-1.5 text-xl font-bold text-ink">{current.var99}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10.5px] uppercase tracking-wider text-ink/50">Deflated Sharpe</dt>
              <dd className="num mt-1.5 text-xl font-bold text-accent">{current.dsr}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10.5px] uppercase tracking-wider text-ink/50">CSCV / PBO</dt>
              <dd className="num mt-1.5 text-xl font-bold text-ink">{current.pbo}</dd>
            </div>
          </dl>
        </motion.div>

        {/* Right: Interactive Return & Tail-Risk Distribution Canvas */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.65, delay: 0.1 }}
          className="relative overflow-hidden rounded-2xl border border-ink/12 bg-panel/70 p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[10.5px] uppercase tracking-widest text-ink/50">{current.tag}</p>
              <h3 className="mt-1 text-lg font-semibold text-ink">{current.headline}</h3>
            </div>

            <div
              role="tablist"
              aria-label="Validation regime comparison"
              className="inline-flex rounded-full border border-ink/12 bg-canvas/80 p-1"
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
                      'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all',
                      active
                        ? 'bg-accent text-onaccent shadow-sm'
                        : 'text-ink/65 hover:text-ink',
                    )}
                  >
                    {REGIMES[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-3 text-xs leading-5 text-ink/60">{current.summary}</p>

          <div className="mt-6">
            <svg viewBox="0 0 520 220" className="w-full overflow-visible" aria-hidden>
              <defs>
                <linearGradient id="distFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(56, 189, 248)" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="rgb(56, 189, 248)" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="tailFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(244, 63, 94)" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="rgb(244, 63, 94)" stopOpacity="0.06" />
                </linearGradient>
              </defs>

              {/* Baseline axis */}
              <line x1="16" y1="196" x2="504" y2="196" stroke="currentColor" strokeOpacity="0.16" />

              {/* Area + Tail Risk Region */}
              <motion.path
                d={areaPath}
                fill="url(#distFill)"
                animate={{ d: areaPath }}
                transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
              />
              {tailPath && (
                <motion.path
                  d={tailPath}
                  fill="url(#tailFill)"
                  animate={{ d: tailPath }}
                  transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
                />
              )}
              <motion.path
                d={curvePath}
                fill="none"
                stroke="rgb(56, 189, 248)"
                strokeWidth="2.2"
                animate={{ d: curvePath }}
                transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
              />

              {/* Labels */}
              <text x="20" y="213" className="fill-rose-400 font-mono text-[10px]">
                Left Tail (VaR / CVaR)
              </text>
              <text x="500" y="213" textAnchor="end" className="fill-current opacity-45 font-mono text-[10px]">
                Out-of-Sample Return Density
              </text>
            </svg>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
