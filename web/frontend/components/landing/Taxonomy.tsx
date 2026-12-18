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

const SAMPLE_CANDLES: { o: number; h: number; l: number; c: number; label: string }[] = [
  { o: 182, h: 186, l: 180, c: 185, label: 'T-10' },
  { o: 185, h: 189, l: 183, c: 184, label: 'T-9' },
  { o: 184, h: 191, l: 183, c: 190, label: 'T-8' },
  { o: 190, h: 194, l: 188, c: 193, label: 'T-7' },
  { o: 193, h: 195, l: 186, c: 188, label: 'T-6' },
  { o: 188, h: 193, l: 187, c: 192, label: 'T-5' },
  { o: 192, h: 198, l: 191, c: 197, label: 'T-4' },
  { o: 197, h: 201, l: 195, c: 196, label: 'T-3' },
  { o: 196, h: 204, l: 195, c: 203, label: 'T-2' },
  { o: 203, h: 207, l: 200, c: 205, label: 'T-1' },
  { o: 205, h: 209, l: 202, c: 208, label: 'T (Now)' },
  { o: 208, h: 213, l: 206, c: 211, label: 'T+1' },
  { o: 211, h: 214, l: 207, c: 209, label: 'T+2' },
  { o: 209, h: 216, l: 208, c: 215, label: 'T+3' },
];

const CORR_SYMBOLS = ['AAPL', 'NVDA', 'MSFT', 'TLT'];
const CORR_MATRIX = [
  [1.0, 0.71, 0.78, -0.32],
  [0.71, 1.0, 0.68, -0.28],
  [0.78, 0.68, 1.0, -0.35],
  [-0.32, -0.28, -0.35, 1.0],
];

function StageVisual({ index, reduce }: { index: number; reduce: boolean | null }) {
  const [hoveredCandle, setHoveredCandle] = useState<number>(10);

  if (index === 0) {
    // 01: Safe-AST Dependency Graph
    return (
      <svg viewBox="0 0 440 165" className="w-full" aria-hidden>
        <g stroke="#C8A96E" strokeOpacity="0.45" strokeWidth="1.2">
          <line x1="56" y1="82" x2="176" y2="42" />
          <line x1="56" y1="82" x2="176" y2="122" />
          <line x1="176" y1="42" x2="310" y2="42" />
          <line x1="176" y1="122" x2="310" y2="82" />
          <line x1="176" y1="122" x2="310" y2="124" />
        </g>
        {[
          { x: 56, y: 82, label: 'on_bar()', lx: 56, ly: 68, anchor: 'middle' as const },
          { x: 176, y: 42, label: 'sma(fast=10)', lx: 176, ly: 28, anchor: 'middle' as const },
          { x: 176, y: 122, label: 'vol_scale(20)', lx: 176, ly: 142, anchor: 'middle' as const },
          { x: 310, y: 42, label: 'v1.04 · Safe AST', lx: 322, ly: 46, anchor: 'start' as const },
          { x: 310, y: 82, label: 'Gen 2 Lineage', lx: 322, ly: 86, anchor: 'start' as const },
          { x: 310, y: 124, label: 'Param Preset', lx: 322, ly: 128, anchor: 'start' as const },
        ].map((n, i) => (
          <motion.g
            key={n.label}
            initial={reduce ? false : { opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.05, duration: 0.35 }}
          >
            <circle cx={n.x} cy={n.y} r="5.5" fill="#09090C" stroke="#C8A96E" strokeWidth="1.5" />
            <text
              x={n.lx}
              y={n.ly}
              textAnchor={n.anchor}
              className="fill-[#F4F0E8]/85 font-mono text-[10px]"
            >
              {n.label}
            </text>
          </motion.g>
        ))}
      </svg>
    );
  }

  if (index === 1) {
    // 02: Interactive OHLC Candlestick Chart + Causal Frontier
    const activeC = SAMPLE_CANDLES[hoveredCandle];
    const minP = 178;
    const maxP = 218;
    const toY = (p: number) => 136 - ((p - minP) / (maxP - minP)) * 106;

    return (
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#A1A1AA]">
          <span>
            SAMPLE OHLC · <strong className="text-[#F4F0E8]">{activeC.label}</strong> · O {activeC.o} H {activeC.h} L{' '}
            {activeC.l} C {activeC.c}
          </span>
          <span className="text-[#C8A96E]">Causal Frontier at T (Future Sealed)</span>
        </div>
        <svg viewBox="0 0 440 155" className="w-full" aria-hidden>
          <line x1="20" y1="140" x2="420" y2="140" stroke="#F4F0E8" strokeOpacity="0.14" />
          <line x1="322" y1="12" x2="322" y2="140" stroke="#C8A96E" strokeDasharray="3 3" />
          {SAMPLE_CANDLES.map((c, i) => {
            const x = 32 + i * 28;
            const past = i <= 10;
            const up = c.c >= c.o;
            const top = toY(Math.max(c.o, c.c));
            const bot = toY(Math.min(c.o, c.c));
            const bodyH = Math.max(3, bot - top);
            const color = !past ? '#F4F0E8' : up ? '#10B981' : '#F43F5E';
            return (
              <g
                key={c.label}
                onMouseEnter={() => setHoveredCandle(i)}
                className="cursor-pointer"
                opacity={past ? 1 : 0.22}
              >
                <line x1={x} y1={toY(c.h)} x2={x} y2={toY(c.l)} stroke={color} strokeWidth="1.2" />
                <rect x={x - 5} y={top} width="10" height={bodyH} fill={color} rx="1" />
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  if (index === 2) {
    // 03: Combinatorial CSCV Matrix + Holdout Vault Budget
    return (
      <svg viewBox="0 0 440 165" className="w-full" aria-hidden>
        {Array.from({ length: 6 }, (_, r) =>
          Array.from({ length: 8 }, (_, c) => {
            const isOos = (r + c) % 3 === 0;
            const isVault = c === 7;
            return (
              <rect
                key={`${r}-${c}`}
                x={26 + c * 46}
                y={20 + r * 19}
                width="36"
                height="12"
                rx="2"
                fill={isVault ? '#F4F0E8' : isOos ? '#C8A96E' : '#F4F0E8'}
                fillOpacity={isVault ? 0.14 : isOos ? 0.78 : 0.14}
                stroke={isVault ? '#C8A96E' : 'none'}
                strokeOpacity={0.6}
              />
            );
          }),
        )}
        <text x="26" y="152" className="fill-[#C8A96E] font-mono text-[9.5px]">
          CSCV Combinatorial Folds (IS / OOS) · DSR = 0.94
        </text>
        <text x="394" y="152" textAnchor="end" className="fill-[#F4F0E8]/65 font-mono text-[9.5px]">
          Holdout Vault
        </text>
      </svg>
    );
  }

  if (index === 3) {
    // 04: 4x4 Correlation Matrix Heatmap + Tail Contours
    return (
      <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
        <div>
          <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">
            Illustrative Correlation Matrix
          </p>
          <div className="grid grid-cols-5 gap-1 font-mono text-[10px] tabular-nums">
            <div />
            {CORR_SYMBOLS.map((s) => (
              <div key={s} className="text-center text-[#A1A1AA]">
                {s}
              </div>
            ))}
            {CORR_MATRIX.map((row, r) => (
              <div key={CORR_SYMBOLS[r]} className="contents">
                <div className="flex items-center text-[#A1A1AA]">{CORR_SYMBOLS[r]}</div>
                {row.map((val, c) => (
                  <div
                    key={`${r}-${c}`}
                    className="rounded py-1.5 text-center font-semibold"
                    style={{
                      backgroundColor:
                        val === 1
                          ? 'rgba(200, 169, 110, 0.35)'
                          : val > 0
                            ? `rgba(200, 169, 110, ${val * 0.35})`
                            : `rgba(244, 63, 94, ${Math.abs(val) * 0.45})`,
                      color: '#F4F0E8',
                    }}
                  >
                    {val.toFixed(2)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <svg viewBox="0 0 220 140" className="w-full" aria-hidden>
          <line x1="110" y1="12" x2="110" y2="128" stroke="#F4F0E8" strokeOpacity="0.12" />
          <line x1="18" y1="70" x2="202" y2="70" stroke="#F4F0E8" strokeOpacity="0.12" />
          {[1, 2, 3, 4].map((ring) => (
            <ellipse
              key={ring}
              cx="110"
              cy="70"
              rx={ring * 21}
              ry={ring * 10}
              transform="rotate(-16 110 70)"
              fill="none"
              stroke="#C8A96E"
              strokeOpacity={0.8 - ring * 0.15}
              strokeWidth="1.2"
            />
          ))}
          <text x="110" y="136" textAnchor="middle" className="fill-[#A1A1AA] font-mono text-[9px]">
            Student-t Copula Tail Contours
          </text>
        </svg>
      </div>
    );
  }

  // 05: Execution Gap Telemetry
  return (
    <svg viewBox="0 0 440 155" className="w-full" aria-hidden>
      <path
        d="M 24 118 C 120 100, 220 56, 404 30"
        fill="none"
        stroke="#F4F0E8"
        strokeOpacity="0.45"
        strokeDasharray="4 4"
        strokeWidth="1.5"
      />
      <path d="M 24 118 C 120 104, 220 68, 404 48" fill="none" stroke="#C8A96E" strokeWidth="2" />
      <text x="24" y="24" className="fill-[#F4F0E8]/60 font-mono text-[9.5px]">
        Dashed: Modeled Backtest · Solid: Paper Execution · Decomposed Slippage &amp; Cost Drift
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

          {/* Right: Active Stage Specification & Financial/Mathematical Diagram (7 cols) */}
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

            {/* Interactive Financial / Mathematical Visual */}
            <div className="mt-8 border-y border-[#F4F0E8]/10 bg-[#0E0E13] px-5 py-5">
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
