'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, BarChart3, ChevronRight, Gauge, Layers, RefreshCw, Zap } from 'lucide-react';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import { formatCurrency, formatPercent } from '@/lib/utils';
import {
  simulatePortfolioCashflows,
  type CashflowSimulationResult,
} from '@/lib/portfolios';

interface CashFlowProjectionChartProps {
  portfolioId: string;
  portfolioName?: string;
}

export function CashFlowProjectionChart({ portfolioId, portfolioName }: CashFlowProjectionChartProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CashflowSimulationResult | null>(null);

  // Simulation Parameters
  const [initialCapital, setInitialCapital] = useState<number>(1_000_000);
  const [simulationMonths, setSimulationMonths] = useState<number>(12);
  const [reinvestDividends, setReinvestDividends] = useState<boolean>(true);
  const [growthRate, setGrowthRate] = useState<number>(0.05);
  const [benchmarkReturn, setBenchmarkReturn] = useState<number>(0.10);

  const runSimulation = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await simulatePortfolioCashflows(portfolioId, {
        initial_capital: initialCapital,
        simulation_months: simulationMonths,
        reinvest_dividends: reinvestDividends,
        annual_dividend_growth_rate: growthRate,
        benchmark_annual_return: benchmarkReturn,
        reinvest_fee_bps: 5.0,
        tds_rate: 0.10,
      });
      setResult(res);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to simulate cash-flows');
    } finally {
      setLoading(false);
    }
  }, [portfolioId, initialCapital, simulationMonths, reinvestDividends, growthRate, benchmarkReturn]);

  useEffect(() => {
    queueMicrotask(() => {
      runSimulation();
    });
  }, [runSimulation]);

  return (
    <GlassCard className="space-y-4 !bg-white p-5 shadow-xs dark:!bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">Automated Cash-Flow & Basket Simulation</h3>
            <Badge tone="profit">DRIP Simulator</Badge>
          </div>
          <p className="mt-0.5 text-xs text-ink/60">
            Multi-period dividend re-investment (DRIP) vs cash hoarding, tracking portfolio cash drag (bps) against benchmark
          </p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Reinvestment Toggle */}
          <button
            type="button"
            onClick={() => setReinvestDividends(!reinvestDividends)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              reinvestDividends
                ? 'border-profit/40 bg-profit/10 text-profit'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-500'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            {reinvestDividends ? 'Reinvest (DRIP Active)' : 'Hold Cash (No DRIP)'}
          </button>

          {/* Duration Selector */}
          <div className="flex items-center rounded-lg border border-ink/10 bg-zinc-100 dark:bg-zinc-800 p-0.5 text-xs font-medium">
            {[12, 24, 36].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSimulationMonths(m)}
                className={`rounded-md px-2.5 py-1 transition ${
                  simulationMonths === m ? 'bg-emerald-900 text-white dark:bg-emerald-700' : 'text-ink/60 hover:text-ink'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={runSimulation}
            disabled={loading}
            className="btn-secondary h-8 w-8 p-0"
            title="Re-run simulation"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-ink/70 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && !result ? (
        <div className="flex items-center justify-center py-8">
          <Spinner />
          <span className="ml-2 text-xs text-ink/60">Running cash-flow projections…</span>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-loss/20 bg-loss/5 p-3 text-xs text-loss">
          {error}
        </div>
      ) : result ? (
        <div className="space-y-4">
          {/* Key Simulation KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink/60">Projected Equity</span>
              <div className="mt-1 font-mono text-lg font-semibold text-ink">
                {formatCurrency(result.final_portfolio_equity)}
              </div>
              <span className="text-[10px] text-profit font-medium">
                +{formatPercent((result.final_portfolio_equity - result.initial_capital) / result.initial_capital)} total
              </span>
            </div>

            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink/60">DRIP Wealth Delta</span>
              <div className="mt-1 font-mono text-lg font-semibold text-profit">
                +{formatCurrency(result.drip_wealth_delta)}
              </div>
              <span className="text-[10px] text-ink/50">
                vs hoarding uninvested cash
              </span>
            </div>

            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink/60">Cash Drag vs Benchmark</span>
              <div className="mt-1 font-mono text-lg font-semibold text-amber-500">
                {result.final_cash_drag_bps.toFixed(1)} bps
              </div>
              <span className="text-[10px] text-ink/50">
                Benchmark: {formatCurrency(result.final_benchmark_equity)}
              </span>
            </div>

            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink/60">Net Dividends Received</span>
              <div className="mt-1 font-mono text-lg font-semibold text-emerald-900 dark:text-emerald-400">
                {formatCurrency(result.total_net_dividends)}
              </div>
              <span className="text-[10px] text-ink/50">
                Gross {formatCurrency(result.total_gross_dividends)} | TDS {formatCurrency(result.total_tds_withheld)}
              </span>
            </div>
          </div>

          {/* Visual Cash Flow Stream Table */}
          <div className="overflow-x-auto rounded-lg border border-ink/10">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-ink/10 bg-panel/50 text-[11px] font-medium uppercase tracking-wider text-ink/60">
                <tr>
                  <th className="px-3 py-2">Month</th>
                  <th className="px-3 py-2 text-right">Gross Dividend</th>
                  <th className="px-3 py-2 text-right">TDS (10%)</th>
                  <th className="px-3 py-2 text-right">Net Cash</th>
                  <th className="px-3 py-2 text-right">Reinvested</th>
                  <th className="px-3 py-2 text-right">Idle Cash</th>
                  <th className="px-3 py-2 text-right">Basket Equity</th>
                  <th className="px-3 py-2 text-right">Cash Drag (bps)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5 font-mono text-[11px]">
                {result.periods.map((p) => (
                  <tr key={p.period} className="transition hover:bg-panel/30">
                    <td className="px-3 py-2 font-sans font-medium text-ink">{p.month_label}</td>
                    <td className="px-3 py-2 text-right text-ink/80">{formatCurrency(p.gross_dividend)}</td>
                    <td className="px-3 py-2 text-right text-loss/80">-{formatCurrency(p.tds_withheld)}</td>
                    <td className="px-3 py-2 text-right font-medium text-profit">{formatCurrency(p.net_dividend)}</td>
                    <td className="px-3 py-2 text-right text-emerald-900 dark:text-emerald-400">{formatCurrency(p.reinvested_cash)}</td>
                    <td className="px-3 py-2 text-right text-ink/60">{formatCurrency(p.cash_balance)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-ink">{formatCurrency(p.portfolio_equity)}</td>
                    <td className="px-3 py-2 text-right text-amber-500">{p.cash_drag_bps.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </GlassCard>
  );
}
