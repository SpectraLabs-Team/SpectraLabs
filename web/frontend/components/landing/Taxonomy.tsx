'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

const STAGES = [
  {
    num: '01',
    title: 'Research & Formulate',
    tab: 'Strategy Studio & Registry',
    href: '/studio',
    summary:
      'Write systematic rules in a restricted Python Safe-AST or Spectra DSL with inline diagnostics, parameter presets, and hypothesis lineage.',
    capabilities: [
      'Python Safe-AST & DSL editor with indicator autocomplete',
      'Immutable strategy version history and side-by-side diffs',
      'Experiment Registry tracking hypotheses and ancestor lineage',
    ],
  },
  {
    num: '02',
    title: 'Zero-Lookahead Backtest',
    tab: 'Backtests & Alpha Workbench',
    href: '/studio?tab=backtests',
    summary:
      'Simulate strategies bar-by-bar with explicit slippage, commissions, and borrow costs—enforcing strict causality at every timestamp.',
    capabilities: [
      'Event-driven chronological execution with zero look-ahead',
      'Alpha, Beta, Sharpe, Sortino, and trade-level attribution',
      'Alpha Workbench for signal IC, decay half-life, and quantile spreads',
    ],
  },
  {
    num: '03',
    title: 'Statistical Validation',
    tab: 'Optimization & Overfitting Lab',
    href: '/studio?tab=optimization',
    summary:
      'Stress parameter stability across rolling walk-forward windows and lock unseen market history inside a metered Holdout Vault.',
    capabilities: [
      'Grid & random sweeps with relative sensitivity heatmaps',
      'Walk-Forward rolling & anchored out-of-sample efficiency',
      'Deflated Sharpe (DSR), PBO / CSCV, and Holdout Vault budgets',
    ],
  },
  {
    num: '04',
    title: 'Tail Risk & Stress',
    tab: 'Risk Lab & Portfolio Studio',
    href: '/studio?tab=risk',
    summary:
      'Simulate millions of correlated terminal return paths in milliseconds to expose fat tails, concentration, and regime fragility.',
    capabilities: [
      '37M+ paths/sec Monte Carlo VaR & CVaR in std-only Rust',
      'Extreme Value Theory (EVT), Clayton/Student-t Copulas, GARCH(1,1) & HMM',
      'Portfolio HHI concentration diagnostics & historical stress shocks',
    ],
  },
  {
    num: '05',
    title: 'Paper & Execution Parity',
    tab: 'Paper Trading & Gap Analysis',
    href: '/studio?tab=paper',
    summary:
      'Transition validated strategies to live market feeds and Alpaca paper trading, decomposing real fill drift against backtest assumptions.',
    capabilities: [
      'Live market data ingestion across US & Indian equities and macro feeds',
      'Pre-trade VaR & gross leverage risk checks before order placement',
      'Backtest-to-Paper Gap Analysis decomposing slippage and cost drift',
    ],
  },
];

function StageVisual({ index, reduce }: { index: number; reduce: boolean | null }) {
  if (index === 0) {
    // 01: AST / Lineage Graph
    return (
      <svg viewBox="0 0 420 150" className="w-full" aria-hidden>
        <g stroke="#C8A96E" strokeOpacity="0.4" strokeWidth="1.2">
          <line x1="64" y1="75" x2="175" y2="38" />
          <line x1="64" y1="75" x2="175" y2="112" />
          <line x1="175" y1="38" x2="310" y2="38" />
          <line x1="175" y1="112" x2="310" y2="75" />
          <line x1="175" y1="112" x2="310" y2="118" />
        </g>
        {[
          { x: 64, y: 75, label: 'on_bar()' },
          { x: 175, y: 38, label: 'signal_ic' },
          { x: 175, y: 112, label: 'vol_scale' },
          { x: 310, y: 38, label: 'v1.04' },
          { x: 310, y: 75, label: 'Gen 2' },
          { x: 310, y: 118, label: 'Holdout' },
        ].map((n, i) => (
          <motion.g
            key={n.label}
            initial={reduce ? false : { opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.05, duration: 0.35 }}
          >
            <circle cx={n.x} cy={n.y} r="5.5" fill="#09090C" stroke="#C8A96E" strokeWidth="1.5" />
            <text x={n.x + 12} y={n.y + 4} className="fill-[#F4F0E8]/75 font-mono text-[10px]">
              {n.label}
            </text>
          </motion.g>
        ))}
      </svg>
    );
  }

  if (index === 1) {
    // 02: Causal Bar-by-Bar Cursor (no look-ahead)
    return (
      <svg viewBox="0 0 420 150" className="w-full" aria-hidden>
        <line x1="20" y1="120" x2="400" y2="120" stroke="#F4F0E8" strokeOpacity="0.16" />
        <line x1="252" y1="16" x2="252" y2="132" stroke="#C8A96E" strokeDasharray="3 3" />
        <text x="258" y="28" className="fill-[#C8A96E] font-mono text-[9.5px]">
          Causal Frontier (t)
        </text>
        <text x="392" y="138" textAnchor="end" className="fill-[#F4F0E8]/35 font-mono text-[9.5px]">
          Future Bars (Sealed)
        </text>
        {Array.from({ length: 18 }, (_, i) => {
          const x = 28 + i * 20;
          const h = 24 + ((i * 19) % 52);
          const past = x < 252;
          return (
            <rect
              key={i}
              x={x}
              y={110 - h}
              width="8"
              height={h}
              fill={past ? '#C8A96E' : '#F4F0E8'}
              fillOpacity={past ? 0.65 : 0.12}
            />
          );
        })}
      </svg>
    );
  }

  if (index === 2) {
    // 03: Combinatorial CSCV Matrix + Holdout Vault
    return (
      <svg viewBox="0 0 420 150" className="w-full" aria-hidden>
        {Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 8 }, (_, c) => {
            const isOos = (r + c) % 3 === 0;
            const isVault = c === 7;
            return (
              <rect
                key={`${r}-${c}`}
                x={28 + c * 42}
                y={22 + r * 18}
                width="34"
                height="12"
                rx="2"
                fill={isVault ? '#F4F0E8' : isOos ? '#C8A96E' : '#F4F0E8'}
                fillOpacity={isVault ? 0.12 : isOos ? 0.72 : 0.16}
                stroke={isVault ? '#C8A96E' : 'none'}
                strokeOpacity={0.5}
              />
            );
          }),
        )}
        <text x="28" y="142" className="fill-[#C8A96E] font-mono text-[9.5px]">
          In-Sample / Out-of-Sample Combinatorial Folds
        </text>
        <text x="360" y="142" textAnchor="end" className="fill-[#F4F0E8]/60 font-mono text-[9.5px]">
          Holdout Vault
        </text>
      </svg>
    );
  }

  if (index === 3) {
    // 04: Concentric Copula Tail Contours
    return (
      <svg viewBox="0 0 420 150" className="w-full" aria-hidden>
        <line x1="210" y1="12" x2="210" y2="138" stroke="#F4F0E8" strokeOpacity="0.12" />
        <line x1="40" y1="75" x2="380" y2="75" stroke="#F4F0E8" strokeOpacity="0.12" />
        {[1, 2, 3, 4].map((ring) => (
          <ellipse
            key={ring}
            cx="210"
            cy="75"
            rx={ring * 36}
            ry={ring * 16}
            transform="rotate(-14 210 75)"
            fill="none"
            stroke="#C8A96E"
            strokeOpacity={0.75 - ring * 0.14}
            strokeWidth="1.2"
          />
        ))}
        <text x="30" y="140" className="fill-[#F4F0E8]/55 font-mono text-[9.5px]">
          Student-t &amp; Clayton Copula Joint Tail Contours (99% VaR / CVaR)
        </text>
      </svg>
    );
  }

  // 05: Execution Gap Delta
  return (
    <svg viewBox="0 0 420 150" className="w-full" aria-hidden>
      <path d="M 24 112 C 110 96, 200 54, 388 32" fill="none" stroke="#F4F0E8" strokeOpacity="0.45" strokeDasharray="4 4" strokeWidth="1.5" />
      <path d="M 24 112 C 110 100, 200 66, 388 48" fill="none" stroke="#C8A96E" strokeWidth="2" />
      <text x="24" y="24" className="fill-[#F4F0E8]/55 font-mono text-[9.5px]">
        Dashed: Modeled Backtest · Solid: Paper Execution Telemetry
      </text>
    </svg>
  );
}

/**
 * Chapter II (Deep Charcoal): 5-Stage Quantitative Research Workflow.
 */
export function Taxonomy() {
  const reduce = useReducedMotion();
  const [activeIdx, setActiveIdx] = useState(0);
  const active = STAGES[activeIdx];

  return (
    <section
      id="taxonomy"
      className="scroll-mt-20 border-b border-[#F4F0E8]/10 bg-[#09090C] py-24 text-[#F4F0E8] lg:py-36"
      aria-labelledby="taxonomy-title"
    >
      <div className="mx-auto max-w-[1380px] px-6 sm:px-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-[#C8A96E]" aria-hidden />
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#C8A96E]">
                02 / Research Pipeline
              </p>
            </div>
            <h2
              id="taxonomy-title"
              className="mt-5 text-[2.2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#F4F0E8] sm:text-[3rem]"
            >
              Research, validate, and{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#C8A96E]">
                quantify risk
              </span>{' '}
              in one sequence.
            </h2>
          </div>

          <Link
            href="/studio"
            className="inline-flex items-center gap-2 self-start rounded-full border border-[#F4F0E8]/20 px-5 py-2.5 text-xs font-semibold text-[#F4F0E8] transition hover:border-[#C8A96E] hover:text-[#C8A96E] lg:self-auto"
          >
            Enter Quant Studio <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-16 grid gap-12 lg:grid-cols-12 lg:items-start">
          {/* Left: Hairline-ruled stage index (5 cols) */}
          <div
            role="tablist"
            aria-label="Quantitative research stages"
            className="divide-y divide-[#F4F0E8]/10 border-y border-[#F4F0E8]/10 lg:col-span-5"
          >
            {STAGES.map((stage, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={stage.num}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    'group flex w-full items-center justify-between gap-4 py-6 text-left transition-colors',
                    selected ? 'text-[#F4F0E8]' : 'text-[#F4F0E8]/45 hover:text-[#F4F0E8]/80',
                  )}
                >
                  <div className="flex items-baseline gap-5">
                    <span className={cn('font-mono text-xs', selected ? 'text-[#C8A96E]' : 'text-[#F4F0E8]/35')}>
                      {stage.num}
                    </span>
                    <span className="text-lg font-medium tracking-tight sm:text-[1.35rem]">{stage.title}</span>
                  </div>
                  <ArrowRight
                    className={cn(
                      'h-4 w-4 shrink-0 transition-transform duration-300',
                      selected
                        ? 'translate-x-0 text-[#C8A96E]'
                        : '-translate-x-2 opacity-0 group-hover:translate-x-0 group-hover:opacity-50',
                    )}
                  />
                </button>
              );
            })}
          </div>

          {/* Right: Active Stage Specification & Mathematical Diagram (7 cols) */}
          <motion.div
            key={active.num}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="border-t border-[#F4F0E8]/15 pt-8 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-12 lg:pt-0"
          >
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#C8A96E]">
              Stage {active.num} · {active.tab}
            </p>
            <h3 className="mt-3 text-2xl font-semibold tracking-tight text-[#F4F0E8] sm:text-3xl">
              {active.title}
            </h3>
            <p className="mt-4 max-w-xl text-[15.5px] leading-7 text-[#A1A1AA]">{active.summary}</p>

            {/* Mathematical Illustration */}
            <div className="mt-8 border-y border-[#F4F0E8]/10 bg-[#0E0E13] px-4 py-5">
              <StageVisual index={activeIdx} reduce={reduce} />
            </div>

            <ul className="mt-7 space-y-3">
              {active.capabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-3 text-sm text-[#F4F0E8]/80">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#C8A96E]" aria-hidden />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8">
              <Link
                href={active.href}
                className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#C8A96E] transition hover:text-[#F4F0E8]"
              >
                Open {active.tab} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
