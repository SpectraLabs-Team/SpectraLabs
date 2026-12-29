'use client';

import type { FormEvent } from 'react';
import { AlertTriangle, Play } from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';
import type { PortfolioPositionView, PreTradeResult } from '@/lib/riskCenter';

interface RiskPreTradeSimulatorTabProps {
  positions: PortfolioPositionView[];
  simSymbol: string;
  onSimSymbolChange: (value: string) => void;
  simSide: 'buy' | 'sell';
  onSimSideChange: (value: 'buy' | 'sell') => void;
  simQty: number;
  onSimQtyChange: (value: number) => void;
  simPrice: number;
  onSimPriceChange: (value: number) => void;
  simCash: number;
  onSimCashChange: (value: number) => void;
  simEquity: number;
  onSimEquityChange: (value: number) => void;
  simResult: PreTradeResult | null;
  onClearSimResult: () => void;
  simEvaluating: boolean;
  onSubmit: (e: FormEvent) => void;
  ids: {
    simSymbolId: string;
    simSideId: string;
    simQtyId: string;
    simPriceId: string;
    simCashId: string;
    simEquityId: string;
  };
}

export function RiskPreTradeSimulatorTab({
  positions,
  simSymbol,
  onSimSymbolChange,
  simSide,
  onSimSideChange,
  simQty,
  onSimQtyChange,
  simPrice,
  onSimPriceChange,
  simCash,
  onSimCashChange,
  simEquity,
  onSimEquityChange,
  simResult,
  onClearSimResult,
  simEvaluating,
  onSubmit,
  ids,
}: RiskPreTradeSimulatorTabProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Simulator Form */}
      <div data-tour="risk-center-eval" className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
        <h2 className="text-base font-semibold text-ink">Hypothetical Order Evaluation</h2>
        <p className="mt-1 text-xs text-ink/60">
          Simulate candidate orders against current portfolio state, limits, and kill switches.
        </p>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={ids.simSymbolId} className="text-xs font-medium text-ink/70">Symbol</label>
              <input
                id={ids.simSymbolId}
                type="text"
                value={simSymbol}
                onChange={(e) => { onSimSymbolChange(e.target.value.toUpperCase()); onClearSimResult(); }}
                className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm uppercase text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                required
              />
            </div>
            <div>
              <label htmlFor={ids.simSideId} className="text-xs font-medium text-ink/70">Side</label>
              <select
                id={ids.simSideId}
                value={simSide}
                onChange={(e) => { onSimSideChange(e.target.value as 'buy' | 'sell'); onClearSimResult(); }}
                className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              >
                <option value="buy">Buy (Long)</option>
                <option value="sell">Sell (Short)</option>
              </select>
            </div>
          </div>

          {positions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-ink/60">Quick flatten held position:</span>
              {positions.map((p) => (
                <button
                  key={p.symbol}
                  type="button"
                  onClick={() => {
                    onSimSymbolChange(p.symbol);
                    onSimSideChange(p.qty > 0 ? 'sell' : 'buy');
                    onSimQtyChange(Math.abs(p.qty));
                    onSimPriceChange(p.price);
                  }}
                  className="rounded border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-2 py-0.5 font-mono text-[11px] text-ink hover:bg-ink/5 hover:border-ink/20 transition"
                  title={`Autofill to flatten ${p.qty} ${p.symbol} position`}
                >
                  Flatten {p.symbol} ({p.qty > 0 ? 'long' : 'short'} {Math.abs(p.qty)})
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={ids.simQtyId} className="text-xs font-medium text-ink/70">Quantity (Shares)</label>
              <input
                id={ids.simQtyId}
                type="number"
                step="any"
                value={simQty}
                onChange={(e) => { onSimQtyChange(Number(e.target.value)); onClearSimResult(); }}
                className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                required
              />
            </div>
            <div>
              <label htmlFor={ids.simPriceId} className="text-xs font-medium text-ink/70">Limit / Market Price ($)</label>
              <input
                id={ids.simPriceId}
                type="number"
                step="any"
                value={simPrice}
                onChange={(e) => { onSimPriceChange(Number(e.target.value)); onClearSimResult(); }}
                className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-ink/10">
            <div>
              <label htmlFor={ids.simCashId} className="text-xs font-medium text-ink/70">Hypothetical Cash ($)</label>
              <input
                id={ids.simCashId}
                type="number"
                value={simCash}
                onChange={(e) => { onSimCashChange(Number(e.target.value)); onClearSimResult(); }}
                className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              />
            </div>
            <div>
              <label htmlFor={ids.simEquityId} className="text-xs font-medium text-ink/70">Portfolio Equity ($)</label>
              <input
                id={ids.simEquityId}
                type="number"
                value={simEquity}
                onChange={(e) => { onSimEquityChange(Number(e.target.value)); onClearSimResult(); }}
                className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={simEvaluating}
            className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {simEvaluating ? 'Evaluating Order...' : 'Run Pre-Trade Risk Check'}
          </button>
        </form>
      </div>

      {/* Simulator Verdict & Breakdown */}
      <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
        <h2 className="text-base font-semibold text-ink">Risk Engine Verdict</h2>
        <p className="mt-1 text-xs text-ink/60">Real-time enforcement decision and projected impacts.</p>

        {simResult ? (
          <div className="mt-5 space-y-4">
            <div
              className={cn(
                'rounded-xl border p-4 text-center',
                simResult.verdict === 'approved'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : simResult.verdict === 'reduced'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              )}
            >
              <div className="text-lg font-bold uppercase tracking-wider">
                {simResult.verdict}
              </div>
              <div className="mt-1 text-xs">
                {simResult.verdict === 'approved' && 'Order fully passes all limits and active risk policies.'}
                {simResult.verdict === 'reduced' &&
                  `Order reduced from ${simResult.requested_qty} to ${simResult.approved_qty} shares.`}
                {simResult.verdict === 'rejected' && 'Order completely blocked due to limit breach or kill switch.'}
              </div>
            </div>

            {simResult.breaches.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink/60">
                  Detected Violations ({simResult.breaches.length})
                </span>
                <div className="space-y-1.5">
                  {simResult.breaches.map((b, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5 text-xs text-rose-600 dark:text-rose-400"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold capitalize">{b.code.replace(/_/g, ' ').toLowerCase()}</span>: {b.message}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-ink/10">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink/60">
                {simResult.verdict === 'reduced' ? 'Post-Reduction Projected Metrics' : 'Projected Metrics'}
              </span>
              {(() => {
                const isReduced = simResult.verdict === 'reduced' && simResult.requested_qty > 0;
                const ratio = isReduced ? simResult.approved_qty / simResult.requested_qty : 1;
                const effGross = isReduced ? simResult.projected_metrics.gross_exposure * ratio : simResult.projected_metrics.gross_exposure;
                const effLev = isReduced ? simResult.projected_metrics.leverage * ratio : simResult.projected_metrics.leverage;
                const effPos = isReduced ? simResult.projected_metrics.position_size * ratio : simResult.projected_metrics.position_size;
                const effConc = isReduced ? simResult.projected_metrics.concentration_pct * ratio : simResult.projected_metrics.concentration_pct;
                return (
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Projected Gross Exposure:</span>
                      <div className="font-mono font-bold text-ink">
                        {formatCurrency(effGross)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Projected Leverage:</span>
                      <div className="font-mono font-bold text-ink">
                        {effLev.toFixed(2)}x
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Position Size:</span>
                      <div className="font-mono font-bold text-ink">
                        {formatCurrency(effPos)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ink/[0.03] p-2.5">
                      <span className="text-ink/60">Concentration:</span>
                      <div className="font-mono font-bold text-ink">
                        {(effConc * 100).toFixed(1)}%
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        ) : (
          <div className="mt-12 text-center text-xs text-ink/60">
            Submit an order candidate to inspect simulated pre-trade checks and sizing verdict.
          </div>
        )}
      </div>
    </div>
  );
}
