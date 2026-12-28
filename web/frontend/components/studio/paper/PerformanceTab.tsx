'use client';

import { formatCurrency } from '@/lib/utils';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import type { AlpacaAccount } from '@/lib/alpaca';

interface PerformanceTabProps {
  account: AlpacaAccount | null;
  effectiveEquity: number;
  effectiveCash: number;
  effectiveBuyingPower: number;
}

export function PerformanceTab({
  account,
  effectiveEquity,
  effectiveCash,
  effectiveBuyingPower,
}: PerformanceTabProps) {
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
      <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-3 space-y-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">
          Balances & Equity
        </span>
        <div className="flex justify-between">
          <span className="text-ink/55"><MetricLabel metric="total_equity">Portfolio Value</MetricLabel>:</span>
          <span className="font-mono text-ink">{formatCurrency(effectiveEquity)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink/55"><MetricLabel metric="cash_balance">Cash Balance</MetricLabel>:</span>
          <span className="font-mono text-ink">{formatCurrency(effectiveCash)}</span>
        </div>
        <div className="flex justify-between">
          <MetricLabel metric="last_equity" className="text-ink/55">Last Equity:</MetricLabel>
          <span className="font-mono text-ink">
            {account?.last_equity ? formatCurrency(parseFloat(account.last_equity)) : formatCurrency(effectiveEquity)}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-3 space-y-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">
          Margin & Buying Power
        </span>
        <div className="flex justify-between">
          <span className="inline-flex items-center gap-1 text-ink/55">Buying Power: <InfoTip metric="buying_power" className="text-ink/45" /></span>
          <span className="font-mono text-ink">
            {formatCurrency(effectiveBuyingPower)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink/55">Daytrading Power:</span>
          <span className="font-mono text-ink">
            {account?.daytrading_buying_power
              ? formatCurrency(parseFloat(account.daytrading_buying_power))
              : formatCurrency(effectiveBuyingPower * 2)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink/55">Maintenance Margin:</span>
          <span className="font-mono text-ink">
            {account?.maintenance_margin
              ? formatCurrency(parseFloat(account.maintenance_margin))
              : '$0.00'}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-3 space-y-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink/55">
          Regulatory & Trading Stats
        </span>
        <div className="flex justify-between">
          <span className="text-ink/55">Pattern Day Trader:</span>
          <span className="font-mono text-ink">
            {account?.pattern_day_trader ? 'Yes' : 'No'}
          </span>
        </div>
        <div className="flex justify-between">
          <MetricLabel metric="daytrade_count" className="text-ink/55">Daytrade Count:</MetricLabel>
          <span className="font-mono text-ink">{account?.daytrade_count ?? 0} / 3</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink/55">Account Currency:</span>
          <span className="font-mono text-ink">{account?.currency || 'USD'}</span>
        </div>
      </div>
    </div>
  );
}
