'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { Activity, ArrowRight, BarChart3, Layers, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import { GlowCard } from '@/components/ui/primitives';
import { HEADLINE } from '@/lib/baseline';
import { cn, formatCompact } from '@/lib/utils';

const CARDS: { title: string; body: ReactNode; icon: typeof Activity; tile: string; href: string; badge: string }[] = [
  {
    title: 'Company Research',
    body: 'Searchable watchlist with Stocks, ETFs & High Beta filters, Financial Snapshot waterfall & balance sheet charts, and 3Y Valuation History.',
    icon: BarChart3,
    tile: 'from-cyan-400/25 to-sky-500/10 text-accent ring-accent/30',
    href: '/studio?tab=research',
    badge: 'SEC EDGAR · 3Y History',
  },
  {
    title: 'Live Macro & Market Tape',
    body: 'Continuous macro ticker tracking US10Y, US2Y, Brent, DXY, FEDFUNDS, NIFTY, and VIX alongside sensitivity matrices.',
    icon: Activity,
    tile: 'from-sky-400/25 to-cyan-500/10 text-accent-ice ring-accent-ice/30',
    href: '/studio',
    badge: '7 Live Macro Feeds',
  },
  {
    title: 'Paper Trading & Execution',
    body: 'Simulated ledger and Alpaca paper trading with live order tickets, position tracking, gross leverage limits, and pre-trade risk checks.',
    icon: Layers,
    tile: 'from-emerald-400/25 to-teal-500/10 text-profit ring-profit/30',
    href: '/studio?tab=paper',
    badge: 'Alpaca Paper · Live Proxy',
  },
  {
    title: 'Monte Carlo & Backtesting',
    body: `Zero look-ahead event-driven backtester, DSR/CSCV overfitting lab, and ${formatCompact(HEADLINE.rustPps, 0)}+ paths/sec Rust VaR/CVaR engines.`,
    icon: Target,
    tile: 'from-violet-500/30 to-fuchsia-500/10 text-violet-500 ring-violet-500/30 dark:text-violet-400',
    href: '/studio?tab=risk',
    badge: '37M+ paths/sec · Rust std',
  },
];

export function Capabilities() {
  const reduce = useReducedMotion();
  return (
    <section id="features" className="relative pb-10 pt-20">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <p className="font-mono text-[11.5px] font-medium uppercase tracking-[0.22em] text-ink/60">Platform capabilities</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-[2.15rem]">A Complete Quantitative Research Platform</h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-ink/60">From company research and macro context to Monte Carlo risk and paper execution.</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {CARDS.map((c, i) => {
            const external = c.href.startsWith('http');
            return (
              <motion.div key={c.title} initial={reduce ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.5, delay: i * 0.07 }}>
                <GlowCard className="group flex h-full flex-col p-6">
                  <div className={cn('inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ring-1', c.tile)}>
                    <c.icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-5 text-[16px] font-semibold text-ink">{c.title}</h3>
                  <p className="mt-2.5 flex-1 text-[13.5px] leading-6 text-ink/60">{c.body}</p>
                  <div className="mt-5 flex items-center justify-between pt-3">
                    <span className="rounded-full border border-ink/15 bg-ink/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] text-ink/65">{c.badge}</span>
                    {external ? (
                      <a href={c.href} target="_blank" rel="noreferrer" className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-ink/10 text-ink/60 transition hover:border-accent/40 hover:text-accent" aria-label={c.title}>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <Link href={c.href} className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-ink/10 text-ink/60 transition hover:border-accent/40 hover:text-accent" aria-label={c.title}>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </GlowCard>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
