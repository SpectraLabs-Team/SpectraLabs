'use client';

import { Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BottomTab } from './paperLabTypes';

interface PaperBottomTabBarProps {
  bottomTab: BottomTab;
  onSelectTab: (tab: BottomTab) => void;
  bottomCompressed: boolean;
  onToggleCompressed: () => void;
  positionsCount: number;
  openOrdersCount: number;
  ordersCount: number;
}

const TAB_ORDER: BottomTab[] = ['positions', 'open-orders', 'history', 'performance', 'gap'];

export function PaperBottomTabBar({
  bottomTab,
  onSelectTab,
  bottomCompressed,
  onToggleCompressed,
  positionsCount,
  openOrdersCount,
  ordersCount,
}: PaperBottomTabBarProps) {
  const tabs: { id: BottomTab; label: string }[] = [
    { id: 'positions', label: `Current Positions (${positionsCount})` },
    { id: 'open-orders', label: `Open Orders (${openOrdersCount})` },
    { id: 'history', label: `Order History (${ordersCount})` },
    { id: 'performance', label: 'Portfolio Metrics' },
    { id: 'gap', label: 'Execution Gap' },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 pb-3">
      <div
        role="tablist"
        aria-label="Paper trading panels"
        onKeyDown={(e) => {
          const idx = TAB_ORDER.indexOf(bottomTab);
          if (idx === -1) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSelectTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSelectTab(TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length]);
          } else if (e.key === 'Home') {
            e.preventDefault();
            onSelectTab(TAB_ORDER[0]);
          } else if (e.key === 'End') {
            e.preventDefault();
            onSelectTab(TAB_ORDER[TAB_ORDER.length - 1]);
          }
        }}
        className="flex flex-wrap items-center gap-2"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={bottomTab === tab.id}
            onClick={() => onSelectTab(tab.id)}
            className={cn(
              'rounded-xl px-3 py-1.5 text-xs font-semibold transition',
              bottomTab === tab.id
                ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
                : 'text-ink/55 hover:bg-ink/[0.04] hover:text-ink',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onToggleCompressed}
        className="flex items-center gap-1 rounded-lg border border-ink/10 bg-ink/[0.04] px-2.5 py-1 text-[11px] font-semibold text-ink/70 transition hover:bg-ink/[0.08] hover:text-ink"
      >
        {bottomCompressed ? (
          <>
            <Maximize2 className="h-3 w-3" />
            <span>Expand</span>
          </>
        ) : (
          <>
            <Minimize2 className="h-3 w-3" />
            <span>Compress</span>
          </>
        )}
      </button>
    </div>
  );
}
