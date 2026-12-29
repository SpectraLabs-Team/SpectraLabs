'use client';

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Briefcase, PieChart } from 'lucide-react';
import { PortfolioLab } from './PortfolioLab';
import { PortfolioStudio } from './PortfolioStudio';

export type PortfolioView = 'positions' | 'saved';

/** The sub-view a `view` URL parameter selects: `saved` opens saved portfolios (M15), anything else the positions. */
export function portfolioView(param: string | null): PortfolioView {
  return param === 'saved' ? 'saved' : 'positions';
}

/**
 * Studio → Portfolio: the positions and risk view (Portfolio Studio), and saved portfolios with
 * target weights and their backtests (M15). The sub-view is kept in the URL (`?tab=portfolio&view=saved`).
 */
export function PortfolioWorkspace() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view = portfolioView(params.get('view'));
  const select = useCallback(
    (v: PortfolioView) => router.replace(`${pathname}?tab=portfolio${v === 'saved' ? '&view=saved' : ''}`, { scroll: false }),
    [router, pathname],
  );
  const tab = (v: PortfolioView, label: string, Icon: typeof Briefcase) => (
    <button
      type="button"
      onClick={() => select(v)}
      aria-pressed={view === v}
      className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
        view === v
          ? 'bg-emerald-900 text-white shadow-sm dark:bg-emerald-700'
          : 'border border-ink/[0.08] bg-white text-ink/70 hover:bg-zinc-50 hover:text-ink dark:bg-zinc-900 dark:hover:bg-zinc-800'
      }`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ink/[0.08] bg-white px-5 py-4 shadow-xs dark:bg-zinc-900">
        <div>
          <div className="flex items-center gap-2.5">
            <Briefcase className="h-5 w-5 text-emerald-900 dark:text-emerald-400" />
            <h1 className="text-xl font-bold tracking-tight text-ink">Portfolio Studio</h1>
            <span className="rounded-full bg-emerald-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white dark:bg-emerald-700">
              Holdings &amp; Risk
            </span>
          </div>
          <p className="mt-1 text-sm text-ink/60">
            Analyze portfolio positions, concentration, volatility, saved target-weight portfolios, and backtests.
          </p>
        </div>
        <div data-tour="portfolio-tabs" className="flex flex-wrap items-center gap-2">
          {tab('positions', 'Positions & Risk', PieChart)}
          {tab('saved', 'Saved Portfolios & Backtests', Briefcase)}
        </div>
      </header>
      {view === 'saved' ? <PortfolioLab /> : <PortfolioStudio />}
    </div>
  );
}
