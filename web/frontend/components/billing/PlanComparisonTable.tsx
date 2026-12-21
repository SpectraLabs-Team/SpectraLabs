'use client';

import React, { useState } from 'react';
import { PlanTier, PLAN_LIMITS_COMPARISON, PLANS_CATALOG } from '@/lib/billing';
import { Check, X, Info, Zap, ChevronDown, ChevronUp } from 'lucide-react';

interface PlanComparisonTableProps {
  currentTier: PlanTier;
  actionLoading?: boolean;
  onUpgrade: (tier: PlanTier) => void;
  annual?: boolean;
}

export function PlanComparisonTable({
  currentTier,
  actionLoading = false,
  onUpgrade,
  annual,
}: PlanComparisonTableProps) {
  const [selectedTier, setSelectedTier] = useState<PlanTier>(currentTier);
  React.useEffect(() => {
    setSelectedTier(currentTier);
  }, [currentTier]);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    'Computation & Engine Limits': true,
    'Market Data & Feeds': true,
    'Execution & Broker Integration': true,
    'Analytics & Scripting': true,
    'Workspaces & Support': true,
  });

  const categories = Array.from(new Set(PLAN_LIMITS_COMPARISON.map((r) => r.category)));

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  const renderValue = (val: string | boolean, isHighlighted = false) => {
    if (typeof val === 'boolean') {
      return val ? (
        <span className="inline-flex items-center justify-center rounded-full bg-emerald-500/15 p-1 text-emerald-400">
          <Check className="h-4 w-4 stroke-[2.5]" />
        </span>
      ) : (
        <span className="inline-flex items-center justify-center rounded-full bg-ink/[0.04] p-1 text-ink/30">
          <X className="h-4 w-4 stroke-[2]" />
        </span>
      );
    }

    return (
      <span className={`text-xs ${isHighlighted ? 'font-semibold text-emerald-900 dark:text-emerald-400' : 'text-ink/80'}`}>
        {val}
      </span>
    );
  };

  return (
    <div className="rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel shadow-sm overflow-hidden">
      <div className="border-b border-[#DDE5DF] dark:border-ink/10 p-6 sm:flex sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-ink flex items-center gap-2">
            <Zap className="h-5 w-5 text-emerald-900 dark:text-emerald-400" /> Plan & Computation Limits Comparison
          </h2>
          <p className="mt-1 text-xs text-ink/60">
            Compare daily backtest quotas, historical data depth, Monte Carlo simulation paths, and quant execution capabilities.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/80 text-ink">
              <th className="sticky left-0 z-10 bg-white dark:bg-panel shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] dark:border-r dark:border-ink/10 py-4 px-5 text-xs font-semibold text-ink/50 uppercase tracking-wider w-1/3">
                Feature / Quota
              </th>
              <th
                tabIndex={0}
                aria-pressed={selectedTier === 'free'}
                onClick={() => setSelectedTier('free')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedTier('free'); } }}
                className={`cursor-pointer py-4 px-4 text-center w-1/6 transition-colors ${selectedTier === 'free' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : 'hover:bg-ink/[0.02]'}`}
              >
                <div className="font-bold text-ink">Free Starter</div>
                <div className="text-[11px] tabular-nums text-ink/70 mt-0.5">{annual ? '₹0 / year' : '₹0 / month'}</div>
              </th>
              <th
                tabIndex={0}
                aria-pressed={selectedTier === 'plus'}
                onClick={() => setSelectedTier('plus')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedTier('plus'); } }}
                className={`cursor-pointer py-4 px-4 text-center w-1/6 transition-colors ${selectedTier === 'plus' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : 'hover:bg-ink/[0.02]'}`}
              >
                <div className={`font-bold flex items-center justify-center gap-1 ${selectedTier === 'plus' ? 'text-emerald-900 dark:text-emerald-400' : 'text-ink'}`}>
                  Plus Trader
                  <span className="rounded bg-emerald-900/20 px-1.5 py-0.2 text-[9px] font-bold uppercase text-emerald-900 dark:text-emerald-400">New</span>
                </div>
                <div className={`text-[11px] tabular-nums font-semibold mt-0.5 ${selectedTier === 'plus' ? 'text-emerald-900 dark:text-emerald-400' : 'text-ink/70'}`}>{annual ? '₹4,990 / year' : '₹499 / month'}</div>
              </th>
              <th
                tabIndex={0}
                aria-pressed={selectedTier === 'pro'}
                onClick={() => setSelectedTier('pro')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedTier('pro'); } }}
                className={`cursor-pointer py-4 px-4 text-center w-1/6 transition-colors ${selectedTier === 'pro' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : 'hover:bg-ink/[0.02]'}`}
              >
                <div className="font-bold text-ink">Pro Trader</div>
                <div className="text-[11px] tabular-nums text-ink/70 mt-0.5">{annual ? '₹11,990 / year' : '₹1,199 / month'}</div>
              </th>
              <th
                tabIndex={0}
                aria-pressed={selectedTier === 'institutional'}
                onClick={() => setSelectedTier('institutional')}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedTier('institutional'); } }}
                className={`cursor-pointer py-4 px-4 text-center w-1/6 transition-colors ${selectedTier === 'institutional' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : 'hover:bg-ink/[0.02]'}`}
              >
                <div className="font-bold text-ink">Institutional Quant</div>
                <div className="text-[11px] tabular-nums text-ink/70 mt-0.5">{annual ? '₹79,990 / year' : '₹7,999 / month'}</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.map((category) => {
              const isExpanded = expandedCategories[category] !== false;
              const rows = PLAN_LIMITS_COMPARISON.filter((r) => r.category === category);

              return (
                <React.Fragment key={category}>
                  {/* Category Header Row */}
                  <tr
                    onClick={() => toggleCategory(category)}
                    className="border-t border-b border-[#DDE5DF] dark:border-ink/10 bg-ink/[0.03] cursor-pointer hover:bg-ink/[0.05] transition"
                  >
                    <td colSpan={5} className="py-2.5 px-5 font-bold text-ink/80 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="sticky left-5">{category}</span>
                        {isExpanded ? <ChevronUp className="h-3.5 w-3.5 text-ink/40" /> : <ChevronDown className="h-3.5 w-3.5 text-ink/40" />}
                      </div>
                    </td>
                  </tr>

                  {/* Feature Rows */}
                  {isExpanded &&
                    rows.map((row, idx) => (
                      <tr
                        key={row.feature}
                        className={`border-b border-ink/[0.05] hover:bg-ink/[0.02] transition ${
                          idx % 2 === 1 ? 'bg-white dark:bg-panel/40' : ''
                        }`}
                      >
                        <td className="sticky left-0 z-10 bg-white dark:bg-panel shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] dark:border-r dark:border-ink/10 py-3 px-5 text-ink/90 font-medium">
                          <div className="flex items-center gap-1.5">
                            <span>{row.feature}</span>
                            {row.tooltip && (
                              <span title={row.tooltip} className="cursor-help text-ink/30 hover:text-ink/60">
                                <Info className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`py-3 px-4 text-center transition-colors ${selectedTier === 'free' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25 font-medium' : ''}`}>{renderValue(row.free, selectedTier === 'free')}</td>
                        <td className={`py-3 px-4 text-center transition-colors ${selectedTier === 'plus' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25 font-medium' : ''}`}>
                          {renderValue(row.plus, selectedTier === 'plus')}
                        </td>
                        <td className={`py-3 px-4 text-center transition-colors ${selectedTier === 'pro' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25 font-medium' : ''}`}>{renderValue(row.pro, selectedTier === 'pro')}</td>
                        <td className={`py-3 px-4 text-center transition-colors ${selectedTier === 'institutional' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25 font-medium' : ''}`}>{renderValue(row.institutional, selectedTier === 'institutional')}</td>
                      </tr>
                    ))}
                </React.Fragment>
              );
            })}

            {/* Bottom Upgrade Action Row */}
            <tr className="border-t-2 border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/90">
              <td className="sticky left-0 z-10 bg-white dark:bg-panel shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)] dark:shadow-[4px_0_12px_-4px_rgba(0,0,0,0.45)] dark:border-r dark:border-ink/10 py-4 px-5 font-semibold text-ink/60">Choose Plan</td>
              <td className={`py-4 px-4 text-center transition-colors ${selectedTier === 'free' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : ''}`}>
                {currentTier === 'free' ? (
                  <span className="text-xs font-semibold text-emerald-900">Current Plan</span>
                ) : (
                  <span className="text-xs font-medium text-ink/60">Free</span>
                )}
              </td>
              <td className={`py-4 px-4 text-center transition-colors ${selectedTier === 'plus' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : ''}`}>
                {currentTier === 'plus' ? (
                  <span className="inline-block whitespace-nowrap rounded-lg border border-emerald-900/20 dark:border-emerald-400/30 bg-emerald-900/10 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                    Active Plan
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => onUpgrade('plus')}
                    className={`w-full whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${selectedTier === 'plus' ? 'border-transparent bg-emerald-900 text-white shadow-sm hover:bg-emerald-800' : 'border-[#DDE5DF] dark:border-ink/20 bg-white dark:bg-panel text-ink hover:border-emerald-900/30'}`}
                  >
                    Switch to Plus
                  </button>
                )}
              </td>
              <td className={`py-4 px-4 text-center transition-colors ${selectedTier === 'pro' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : ''}`}>
                {currentTier === 'pro' ? (
                  <span className="inline-block whitespace-nowrap rounded-lg border border-emerald-900/20 dark:border-emerald-400/30 bg-emerald-900/10 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                    Active Plan
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => onUpgrade('pro')}
                    className={`w-full whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${selectedTier === 'pro' ? 'border-transparent bg-emerald-900 text-white shadow-sm hover:bg-emerald-800' : 'border-[#DDE5DF] dark:border-ink/20 bg-white dark:bg-panel text-ink hover:border-emerald-900/30'}`}
                  >
                    Upgrade to Pro
                  </button>
                )}
              </td>
              <td className={`py-4 px-4 text-center transition-colors ${selectedTier === 'institutional' ? 'bg-emerald-50/50 dark:bg-emerald-500/10 border-x border-emerald-900/20 dark:border-emerald-400/25' : ''}`}>
                {currentTier === 'institutional' ? (
                  <span className="inline-block whitespace-nowrap rounded-lg border border-emerald-900/20 dark:border-emerald-400/30 bg-emerald-900/10 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                    Active Plan
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => onUpgrade('institutional')}
                    className={`w-full whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${selectedTier === 'institutional' ? 'border-transparent bg-emerald-900 text-white shadow-sm hover:bg-emerald-800' : 'border-[#DDE5DF] dark:border-ink/20 bg-white dark:bg-panel text-ink hover:border-emerald-900/30'}`}
                  >
                    Upgrade
                  </button>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
