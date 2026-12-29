'use client';

import { useCallback, useEffect, useState } from 'react';
import { Calendar, DollarSign, Percent, RefreshCw, ShieldAlert, TrendingUp } from 'lucide-react';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import { formatCurrency, formatPercent } from '@/lib/utils';
import {
  getPortfolioDividends,
  type DividendCalendarEvent,
  type PortfolioDividendCalendar,
} from '@/lib/portfolios';

interface DividendCalendarWidgetProps {
  portfolioId: string;
  portfolioName?: string;
}

export function DividendCalendarWidget({ portfolioId, portfolioName }: DividendCalendarWidgetProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [calendar, setCalendar] = useState<PortfolioDividendCalendar | null>(null);
  const [capital, setCapital] = useState<number>(1_000_000);
  const [tdsRate, setTdsRate] = useState<number>(0.10);

  const fetchCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPortfolioDividends(portfolioId, {
        portfolio_capital: capital,
        tds_rate: tdsRate,
      });
      setCalendar(data);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load dividend calendar');
    } finally {
      setLoading(false);
    }
  }, [portfolioId, capital, tdsRate]);

  useEffect(() => {
    queueMicrotask(() => {
      fetchCalendar();
    });
  }, [fetchCalendar]);

  return (
    <GlassCard className="space-y-4 !bg-white p-5 shadow-xs dark:!bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">Dividend Calendar & TDS Projection</h3>
            <span className="rounded-full bg-emerald-900 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">Corporate Actions</span>
          </div>
          <p className="mt-0.5 text-xs text-ink/60">
            Automated corporate action dividend schedule and Sec 194 TDS withholding (10%) for {portfolioName ?? 'Basket'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-ink/10 bg-zinc-50 dark:bg-zinc-800 px-2.5 py-1 text-xs">
            <span className="text-ink/60">Capital:</span>
            <input
              type="number"
              value={capital}
              onChange={(e) => setCapital(Math.max(10_000, Number(e.target.value) || 0))}
              className="w-24 bg-transparent text-right font-medium text-ink focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-ink/10 bg-zinc-50 dark:bg-zinc-800 px-2.5 py-1 text-xs">
            <span className="text-ink/60">TDS:</span>
            <select
              value={tdsRate}
              onChange={(e) => setTdsRate(Number(e.target.value))}
              className="bg-transparent font-medium text-ink focus:outline-none"
            >
              <option value={0.10}>10% (Sec 194)</option>
              <option value={0.20}>20% (No PAN)</option>
              <option value={0.0}>0% (Gross)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={fetchCalendar}
            disabled={loading}
            className="btn-secondary h-8 w-8 p-0"
            title="Refresh dividends"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-ink/70 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading && !calendar ? (
        <div className="flex items-center justify-center py-8">
          <Spinner />
          <span className="ml-2 text-xs text-ink/60">Loading dividend schedule…</span>
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 rounded-lg border border-loss/20 bg-loss/5 p-3 text-xs text-loss">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : calendar ? (
        <div className="space-y-4">
          {/* Key KPI Metric Badges */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <div className="flex items-center gap-1.5 text-ink/60">
                <Percent className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />
                <span className="text-[11px] font-medium uppercase tracking-wider">Annual Yield</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-emerald-900 dark:text-emerald-400">
                {calendar.estimated_annual_yield_pct.toFixed(2)}%
              </div>
            </div>

            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <div className="flex items-center gap-1.5 text-ink/60">
                <Calendar className="h-3.5 w-3.5 text-profit" />
                <span className="text-[11px] font-medium uppercase tracking-wider">Next 30D Inflow</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-profit">
                {formatCurrency(calendar.next_30_days_inflow)}
              </div>
            </div>

            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <div className="flex items-center gap-1.5 text-ink/60">
                <TrendingUp className="h-3.5 w-3.5 text-ink/70" />
                <span className="text-[11px] font-medium uppercase tracking-wider">Next 90D Inflow</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-ink">
                {formatCurrency(calendar.next_90_days_inflow)}
              </div>
            </div>

            <div className="rounded-lg border border-ink/10 bg-panel/40 p-3">
              <div className="flex items-center gap-1.5 text-ink/60">
                <DollarSign className="h-3.5 w-3.5 text-amber-500" />
                <span className="text-[11px] font-medium uppercase tracking-wider">Net Cash Flow</span>
              </div>
              <div className="mt-1 font-mono text-lg font-semibold text-amber-500">
                {formatCurrency(calendar.total_net_dividends)}
              </div>
              <span className="text-[10px] text-ink/50">
                TDS: -{formatCurrency(calendar.total_tds_withheld)} (10%)
              </span>
            </div>
          </div>

          {/* Events Table */}
          {calendar.events.length === 0 ? (
            <div className="rounded-lg border border-dashed border-ink/15 py-8 text-center text-xs text-ink/60">
              No dividend events recorded in corporate actions for the selected holdings.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-ink/10">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-ink/10 bg-panel/50 text-[11px] font-medium uppercase tracking-wider text-ink/60">
                  <tr>
                    <th className="px-3.5 py-2.5">Symbol</th>
                    <th className="px-3.5 py-2.5">Ex-Date</th>
                    <th className="px-3.5 py-2.5 text-right">Dividend / Share</th>
                    <th className="px-3.5 py-2.5 text-right">Weight</th>
                    <th className="px-3.5 py-2.5 text-right">Allocated Capital</th>
                    <th className="px-3.5 py-2.5 text-right">Gross Payout</th>
                    <th className="px-3.5 py-2.5 text-right">TDS (10%)</th>
                    <th className="px-3.5 py-2.5 text-right">Net Payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/5 font-mono text-[11.5px]">
                  {calendar.events.map((ev) => (
                    <tr key={ev.id} className="transition hover:bg-panel/30">
                      <td className="px-3.5 py-2.5 font-sans font-semibold text-ink">{ev.symbol}</td>
                      <td className="px-3.5 py-2.5 text-ink/70">{ev.ex_date_str}</td>
                      <td className="px-3.5 py-2.5 text-right text-ink">₹{ev.dividend_per_share.toFixed(2)}</td>
                      <td className="px-3.5 py-2.5 text-right text-ink/70">{(ev.portfolio_weight * 100).toFixed(1)}%</td>
                      <td className="px-3.5 py-2.5 text-right text-ink/80">{formatCurrency(ev.allocated_capital)}</td>
                      <td className="px-3.5 py-2.5 text-right text-ink font-medium">{formatCurrency(ev.gross_payout)}</td>
                      <td className="px-3.5 py-2.5 text-right text-loss/80">-{formatCurrency(ev.tds_withheld)}</td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-profit">{formatCurrency(ev.net_payout)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-ink/10 bg-panel/60 font-mono text-[11.5px] font-semibold">
                  <tr>
                    <td colSpan={5} className="px-3.5 py-2.5 font-sans text-right text-ink/70">
                      Total Projected Payouts:
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-ink">
                      {formatCurrency(calendar.total_gross_dividends)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-loss">
                      -{formatCurrency(calendar.total_tds_withheld)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-profit">
                      {formatCurrency(calendar.total_net_dividends)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </GlassCard>
  );
}
