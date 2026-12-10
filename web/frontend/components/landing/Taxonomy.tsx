'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

const STAGES = [
  {
    num: '01',
    title: 'Formulate & Code',
    tab: 'Strategy Studio & Experiment Registry',
    href: '/studio',
    summary:
      'Write systematic rules in a restricted Python Safe-AST or Spectra DSL with inline diagnostics, parameter presets, and hypothesis lineage.',
    capabilities: [
      'Python Safe-AST & DSL editor with indicator autocomplete',
      'Immutable strategy version history and side-by-side diffs',
      'Experiment Registry with hypothesis tracking and ancestor lineage',
    ],
  },
  {
    num: '02',
    title: 'Zero-Lookahead Backtest',
    tab: 'Backtests & Alpha Workbench',
    href: '/studio?tab=backtests',
    summary:
      'Simulate strategies on historical bars with explicit slippage, commissions, and borrow costs—never leaking future prices into decisions.',
    capabilities: [
      'Event-driven bar-by-bar execution with realistic friction models',
      'Alpha, Beta, Sharpe, Sortino, and trade-level attribution tearsheets',
      'Alpha Workbench for signal IC, multi-horizon decay, and quantile spreads',
    ],
  },
  {
    num: '03',
    title: 'Statistical Defense',
    tab: 'Optimization & Overfitting Lab',
    href: '/studio?tab=optimization',
    summary:
      'Test parameter stability across rolling windows and guard against false discoveries before ever looking at your final holdout data.',
    capabilities: [
      'Grid & random parameter sweeps with relative sensitivity heatmaps',
      'Walk-Forward rolling & anchored out-of-sample efficiency',
      'Deflated Sharpe (DSR), PBO / CSCV, and metered Holdout Vault budgets',
    ],
  },
  {
    num: '04',
    title: 'Tail Risk & Stress',
    tab: 'Risk Lab & Portfolio Studio',
    href: '/studio?tab=risk',
    summary:
      'Measure portfolio exposure, concentration, and extreme tail losses across millions of simulated market paths in milliseconds.',
    capabilities: [
      'Monte Carlo VaR & Expected Shortfall (CVaR) in std-only Rust',
      'Extreme Value Theory (EVT), Clayton/Student-t Copulas, GARCH(1,1) & HMM',
      'Portfolio HHI concentration diagnostics & historical/custom stress shocks',
    ],
  },
  {
    num: '05',
    title: 'Paper & Execution Parity',
    tab: 'Paper Trading & Gap Analysis',
    href: '/studio?tab=paper',
    summary:
      'Bridge simulation to live market conditions using Alpaca paper trading, live market bars, and Backtest-to-Paper Gap Analysis.',
    capabilities: [
      'Live market data ingestion across US & Indian equities and macro feeds',
      'Pre-trade VaR & gross leverage risk checks before order placement',
      'Gap Analysis decomposing slippage, fees, and fill drift vs. backtests',
    ],
  },
];

/**
 * Section 4 & 5: How SpectraLabs helps users research and validate strategies,
 * presented as an interactive 5-stage pipeline rather than a repetitive card grid.
 */
export function Taxonomy() {
  const reduce = useReducedMotion();
  const [activeIdx, setActiveIdx] = useState(0);
  const active = STAGES[activeIdx];

  return (
    <section id="taxonomy" className="scroll-mt-24 border-b border-ink/[0.08] py-24 lg:py-32" aria-labelledby="taxonomy-title">
      <div className="mx-auto max-w-[1360px] px-6 sm:px-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-accent">
              02 · Research Workflow
            </p>
            <h2 id="taxonomy-title" className="mt-4 text-3xl font-bold leading-[1.12] tracking-tight text-ink sm:text-[2.65rem]">
              Five disciplined stages from hypothesis to paper execution.
            </h2>
          </div>
          <Link
            href="/studio"
            className="inline-flex items-center gap-2 self-start rounded-full border border-ink/15 px-5 py-2.5 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent lg:self-auto"
          >
            Open Quant Studio <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          {/* Left: Interactive Stage Index */}
          <div role="tablist" aria-label="Quantitative workflow stages" className="divide-y divide-ink/10 border-y border-ink/10">
            {STAGES.map((stage, idx) => {
              const isSelected = idx === activeIdx;
              return (
                <button
                  key={stage.num}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveIdx(idx)}
                  className={cn(
                    'group flex w-full items-center justify-between gap-4 py-5 text-left transition-colors',
                    isSelected ? 'text-ink' : 'text-ink/50 hover:text-ink/85',
                  )}
                >
                  <div className="flex items-baseline gap-5">
                    <span className={cn('font-mono text-xs transition-colors', isSelected ? 'text-accent' : 'text-ink/35')}>
                      {stage.num}
                    </span>
                    <span className="text-lg font-semibold tracking-tight sm:text-xl">{stage.title}</span>
                  </div>
                  <ArrowRight
                    className={cn(
                      'h-4 w-4 shrink-0 transition-transform duration-300',
                      isSelected ? 'translate-x-0 text-accent' : '-translate-x-2 opacity-0 group-hover:translate-x-0 group-hover:opacity-60',
                    )}
                  />
                </button>
              );
            })}
          </div>

          {/* Right: Active Stage Specification */}
          <motion.div
            key={active.num}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl border border-ink/12 bg-panel/65 p-7 sm:p-10"
          >
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-accent">
                Stage {active.num} · {active.tab}
              </span>
            </div>

            <h3 className="mt-4 text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">
              {active.title}
            </h3>
            <p className="mt-4 text-[15.5px] leading-7 text-ink/70">{active.summary}</p>

            <ul className="mt-8 space-y-3.5 border-t border-ink/10 pt-6">
              {active.capabilities.map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm text-ink/80">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 pt-2">
              <Link
                href={active.href}
                className="inline-flex items-center gap-2 text-sm font-semibold text-accent transition hover:underline"
              >
                Explore {active.tab} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
