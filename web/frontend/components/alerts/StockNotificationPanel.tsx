'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BellRing, Lock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useStockAlerts, type StockAlertCondition } from '@/lib/stockAlerts';
import { cn } from '@/lib/utils';

const CONDITION_LABELS: Record<StockAlertCondition, string> = {
  price_above: 'Price Above',
  price_below: 'Price Below',
  pct_move: '% Daily Move ≥',
};

export function StockNotificationPanel({ defaultSymbol = '' }: { defaultSymbol?: string }) {
  const {
    tier,
    maxStocks,
    usedSlots,
    limitReached,
    alerts,
    distinctSymbols,
    addStockAlert,
    removeStockAlert,
    toggleStockAlert,
  } = useStockAlerts();

  const [symbol, setSymbol] = useState(defaultSymbol);
  const [condition, setCondition] = useState<StockAlertCondition>('price_above');
  const [targetValue, setTargetValue] = useState('200');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const normalizedInput = symbol.trim().toUpperCase();
  const isExistingSymbol = normalizedInput.length > 0 && distinctSymbols.includes(normalizedInput);
  const blockedByLimit = maxStocks <= 0 || (!isExistingSymbol && usedSlots >= maxStocks);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const res = addStockAlert({
      symbol,
      condition,
      targetValue: Number(targetValue),
    });
    if (!res.ok) {
      setError(res.error || 'Could not add stock alert.');
      return;
    }
    setNotice(`Notifications enabled for ${normalizedInput}.`);
    setSymbol('');
  };

  return (
    <div className="space-y-4">
      {/* Plan Quota Banner */}
      <div className="rounded-xl border border-ink/[0.08] bg-ink/[0.025] p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-ink">
            Stock Notifications (&ldquo;Notify Me on This&rdquo;)
          </span>
          <span
            className={cn(
              'rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold',
              limitReached
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
            )}
          >
            {usedSlots} / {maxStocks} stocks ({tier.toUpperCase()})
          </span>
        </div>
        <p className="mt-1 text-[11px] text-ink/55">
          Plus &amp; Pro plans support tracking up to <strong>2 stocks</strong>. Institutional &amp; higher Customized Plans unlock up to <strong>25 stocks</strong>.
        </p>
        {maxStocks > 0 && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
            <div
              className={cn('h-full rounded-full transition-all', limitReached ? 'bg-amber-500' : 'bg-emerald-900 dark:bg-emerald-500')}
              style={{ width: `${Math.min(100, (usedSlots / maxStocks) * 100)}%` }}
            />
          </div>
        )}
      </div>

      {/* Add Stock Alert Form */}
      <form onSubmit={handleAdd} className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-white p-3.5 shadow-xs dark:bg-zinc-900">
        <div className="grid grid-cols-2 gap-2">
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder="Ticker (e.g. AAPL, TCS.NS)"
            className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-900"
          />
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value as StockAlertCondition)}
            className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-900"
          >
            <option value="price_above">Price Above</option>
            <option value="price_below">Price Below</option>
            <option value="pct_move">% Daily Move ≥</option>
          </select>
        </div>

        <div className="flex gap-2">
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={targetValue}
            onChange={(e) => setTargetValue(e.target.value)}
            placeholder={condition === 'pct_move' ? 'Move % (e.g. 3.5)' : 'Target price'}
            className="flex-1 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-900"
          />
          <button
            type="submit"
            disabled={blockedByLimit}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
              blockedByLimit
                ? 'cursor-not-allowed bg-ink/10 text-ink/40'
                : 'bg-emerald-900 text-white shadow-xs hover:opacity-90 dark:bg-emerald-700',
            )}
          >
            {blockedByLimit ? <Lock className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            Notify me on this
          </button>
        </div>

        {blockedByLimit && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <span>
              {maxStocks === 0
                ? 'Upgrade to Plus/Pro (2 stocks) or Institutional (25 stocks) to track stock alerts.'
                : `Limit of ${maxStocks} tracked stocks reached on ${tier.toUpperCase()}.`}
            </span>
            <Link href="/account?tab=billing" className="shrink-0 font-semibold text-emerald-900 hover:underline dark:text-emerald-400">
              Upgrade →
            </Link>
          </div>
        )}

        {error && <p className="text-[11px] text-rose-400">{error}</p>}
        {notice && <p className="text-[11px] text-emerald-400">{notice}</p>}
      </form>

      {/* Tracked Stock Alerts List */}
      <div className="space-y-2">
        {alerts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-ink/15 p-5 text-center text-xs text-ink/50">
            <BellRing className="mx-auto mb-1.5 h-5 w-5 text-ink/35" />
            No stocks tracked yet. Add a stock above and click &ldquo;Notify me on this&rdquo;.
          </div>
        ) : (
          alerts.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-white px-3 py-2.5 text-xs shadow-xs dark:bg-zinc-900"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-ink">{a.symbol}</span>
                  <span className="rounded bg-ink/[0.07] px-1.5 py-0.5 text-[10px] text-ink/70">
                    {CONDITION_LABELS[a.condition]} {a.targetValue}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] text-ink/45">
                  {a.active ? 'Active monitoring' : 'Paused'} · Added {new Date(a.createdAt).toLocaleDateString()}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleStockAlert(a.id)}
                  title={a.active ? 'Pause alert' : 'Resume alert'}
                  className="rounded-md p-1.5 text-ink/55 hover:bg-ink/10 hover:text-ink"
                >
                  {a.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => removeStockAlert(a.id)}
                  title="Remove tracked stock"
                  className="rounded-md p-1.5 text-ink/55 hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
