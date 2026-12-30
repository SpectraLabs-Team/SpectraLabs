'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Network, Scale, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  AllocationSplitResult,
  FixStageResult,
  MandateComplianceResult,
} from '@/lib/enterprise';

interface EnterpriseExecutionPanelProps {
  stagingPillNode: ReactNode;
  fixVersion: '4.2' | '4.4' | '5.0';
  onFixVersionChange: (v: '4.2' | '4.4' | '5.0') => void;
  fixSymbol: string;
  onFixSymbolChange: (v: string) => void;
  senderCompId: string;
  onSenderCompIdChange: (v: string) => void;
  targetCompId: string;
  onTargetCompIdChange: (v: string) => void;
  fixQty: number;
  onFixQtyChange: (v: number) => void;
  fixLimitPrice: number;
  onFixLimitPriceChange: (v: number) => void;
  onStageFix: () => void;
  fixResult: FixStageResult | null;
  mandateSymbol: string;
  onMandateSymbolChange: (v: string) => void;
  orderNotional: number;
  onOrderNotionalChange: (v: number) => void;
  onMandateCheck: () => void;
  mandateResult: MandateComplianceResult | null;
  splitShares: number;
  onSplitSharesChange: (v: number) => void;
  onSplitSleeves: () => void;
  splitResult: AllocationSplitResult | null;
}

export function EnterpriseExecutionPanel({
  stagingPillNode,
  fixVersion,
  onFixVersionChange,
  fixSymbol,
  onFixSymbolChange,
  senderCompId,
  onSenderCompIdChange,
  targetCompId,
  onTargetCompIdChange,
  fixQty,
  onFixQtyChange,
  fixLimitPrice,
  onFixLimitPriceChange,
  onStageFix,
  fixResult,
  mandateSymbol,
  onMandateSymbolChange,
  orderNotional,
  onOrderNotionalChange,
  onMandateCheck,
  mandateResult,
  splitShares,
  onSplitSharesChange,
  onSplitSleeves,
  splitResult,
}: EnterpriseExecutionPanelProps) {
  const [copiedFix, setCopiedFix] = useState(false);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="flex flex-col rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Network className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            Order Connectivity
          </div>
          {stagingPillNode}
        </div>
        <p className="text-xs text-ink/60">
          Configure execution venue routing and build compliant FIX order payloads for OMS handoff. No live counterparty session is connected in this environment.
        </p>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="text-ink/70">
            FIX Protocol Version
            <select value={fixVersion} onChange={(e) => onFixVersionChange(e.target.value as '4.2' | '4.4' | '5.0')} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink">
              <option value="4.2">FIX 4.2</option>
              <option value="4.4">FIX 4.4</option>
              <option value="5.0">FIX 5.0 (FIXT 1.1)</option>
            </select>
          </label>
          <label className="text-ink/70">
            Symbol
            <input value={fixSymbol} onChange={(e) => onFixSymbolChange(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
          </label>
          <label className="text-ink/70">
            SenderCompID
            <input value={senderCompId} onChange={(e) => onSenderCompIdChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-[11px] text-ink" />
          </label>
          <label className="text-ink/70">
            TargetCompID
            <input value={targetCompId} onChange={(e) => onTargetCompIdChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-[11px] text-ink" />
          </label>
          <label className="text-ink/70">
            Quantity
            <input type="number" value={fixQty} onChange={(e) => onFixQtyChange(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
          </label>
          <label className="text-ink/70">
            Limit Price
            <input type="number" step="0.01" value={fixLimitPrice} onChange={(e) => onFixLimitPriceChange(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
          </label>
        </div>
        <button type="button" onClick={onStageFix} className="mt-auto inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 w-full justify-center py-2 text-xs">
          Stage Order Message
        </button>
        {fixResult && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-ink/55">
              <span>Staged FIX Payload</span>
              <button
                type="button"
                onClick={() => {
                  const msg = fixResult.messages[0]?.fix_message_readable ?? '';
                  if (msg) {
                    void navigator.clipboard?.writeText(msg);
                    setCopiedFix(true);
                    window.setTimeout(() => setCopiedFix(false), 1800);
                  }
                }}
                className="shrink-0 whitespace-nowrap rounded border border-ink/15 bg-white px-2 py-0.5 text-[10px] font-medium text-ink/75 transition hover:border-emerald-900/40 hover:text-ink dark:bg-panel dark:hover:border-emerald-400/40"
              >
                {copiedFix ? 'Copied!' : 'Copy FIX'}
              </button>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-neutral-200/80 bg-neutral-50 p-2.5 font-mono text-[10px] text-ink/85 dark:border-ink/15 dark:bg-canvas">
              {(fixResult.messages[0]?.fix_message_readable ?? '').split('|').filter(Boolean).join(' | ')}
            </pre>
          </div>
        )}
      </div>

      <div className="flex flex-col rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          Pre-Trade Mandate Check
        </div>
        <p className="text-xs text-ink/60">
          Verify single-name concentration, sector caps, gross leverage, liquidity participation, and restricted list before staging orders.
        </p>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="text-ink/70">
            Symbol
            <input value={mandateSymbol} onChange={(e) => onMandateSymbolChange(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
          </label>
          <label className="text-ink/70">
            Order Notional (USD)
            <input type="number" value={orderNotional} onChange={(e) => onOrderNotionalChange(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
          </label>
        </div>
        <button type="button" onClick={onMandateCheck} className="mt-auto inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 w-full justify-center py-2 text-xs">
          Evaluate Mandate Rules
        </button>
        {mandateResult && (
          <div role="status" className={cn('rounded-xl border p-3 text-xs', mandateResult.verdict === 'APPROVED' ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
            <div className="font-semibold text-ink">{mandateResult.verdict}</div>
            <div className="mt-1 font-mono text-[10.5px] text-ink/75">
              Name: {mandateResult.metrics.post_single_name_pct.toFixed(2)}% · Sector: {mandateResult.metrics.post_sector_pct.toFixed(2)}% · Lev: {mandateResult.metrics.post_gross_leverage.toFixed(2)}x
            </div>
            {mandateResult.breaches.length > 0 && (
              <ul className="mt-1 list-disc pl-4 text-[11px] text-rose-700 dark:text-rose-200">
                {mandateResult.breaches.map((b) => <li key={b}>{b}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Scale className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          Multi-Sleeve Allocation
        </div>
        <p className="text-xs text-ink/60">
          Pro-rata NAV share allocation with deterministic largest-remainder rounding across fund sleeves.
        </p>
        <label className="block text-xs text-ink/70">
          Total Order Shares
          <input type="number" value={splitShares} onChange={(e) => onSplitSharesChange(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
        <button type="button" onClick={onSplitSleeves} className="mt-auto inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 w-full justify-center py-2 text-xs">
          Split Pro-Rata
        </button>
        {splitResult && (
          <div role="status" className="space-y-1.5 rounded-xl border border-ink/10 bg-canvas/50 p-3 text-xs">
            {splitResult.allocations.map((a) => (
              <div key={a.account_id} className="flex justify-between font-mono text-[11px]">
                <span className="text-ink/75">{a.account_name} ({a.weight_pct.toFixed(0)}%)</span>
                <span className="font-semibold text-ink">{a.allocated_shares.toLocaleString()} sh</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
