'use client';

import Link from 'next/link';
import { ArrowRight, CheckCircle2, LineChart, ShieldCheck, TrendingUp, Zap } from 'lucide-react';

const LIVE_CAPABILITIES = [
  {
    title: 'Market Tail Risk',
    icon: TrendingUp,
    color: 'text-rose-500',
    items: ['VaR & CVaR (Expected Shortfall)', 'Extreme Value Theory (EVT)', 'Clayton & Student-t Copulas', 'GARCH(1,1) & Markov HMM'],
  },
  {
    title: 'Strategy Validation',
    icon: LineChart,
    color: 'text-sky-500',
    items: ['Deflated Sharpe Ratio (DSR)', 'Prob. Backtest Overfit (PBO)', 'Combinatorial CV (CSCV)', 'Walk-Forward Survival Lab'],
  },
  {
    title: 'Execution & Research',
    icon: Zap,
    color: 'text-amber-500',
    items: ['Alpaca Paper Trading & Positions', 'Slippage & Market Impact', 'SEC EDGAR & Baseline Financials', '3Y Valuation History & Ratios'],
  },
];

export function Taxonomy() {
  return (
    <section id="taxonomy" className="scroll-mt-24 py-12" aria-labelledby="taxonomy-title">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono text-[11.5px] font-medium uppercase tracking-[0.22em] text-ink/60">Live Coverage</p>
            <h2 id="taxonomy-title" className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-[2.15rem]">
              What Ships Today
            </h2>
          </div>
          <Link href="/studio" className="btn-secondary self-start sm:self-auto">
            Explore Quant Studio <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {LIVE_CAPABILITIES.map((group) => {
            const Icon = group.icon;
            return (
              <div key={group.title} className="glass flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                      <Icon className={`h-4 w-4 ${group.color}`} />
                      {group.title}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-profit/30 bg-profit/10 px-2 py-0.5 font-mono text-[10px] text-profit">
                      <ShieldCheck className="h-3 w-3" /> Live
                    </span>
                  </div>
                  <ul className="mt-4 space-y-2">
                    {group.items.map((item) => (
                      <li key={item} className="flex items-center gap-2 text-xs text-ink/70">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-profit/80" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
