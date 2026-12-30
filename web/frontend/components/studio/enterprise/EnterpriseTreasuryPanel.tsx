'use client';

import { Download, Info, Landmark, Upload } from 'lucide-react';
import type { CustodyReconcileResult } from '@/lib/enterprise';

interface EnterpriseTreasuryPanelProps {
  custodyUsingDemo: boolean;
  hasCustomEntries: boolean;
  onLoadDemo: () => void;
  onLoadCsv: (csvText: string) => void;
  custodyBook: string;
  onCustodyBookChange: (value: string) => void;
  custodyFeed: string;
  onCustodyFeedChange: (value: string) => void;
  onRunReconcile: () => void;
  custodyRes: CustodyReconcileResult | null;
  breakNotes: Record<string, string>;
  onBreakNoteChange: (rowKey: string, value: string) => void;
  onSubmitBreakResolution: (rowKey: string, variance: number) => void;
}

export function EnterpriseTreasuryPanel({
  custodyUsingDemo,
  hasCustomEntries,
  onLoadDemo,
  onLoadCsv,
  custodyBook,
  onCustodyBookChange,
  custodyFeed,
  onCustodyFeedChange,
  onRunReconcile,
  custodyRes,
  breakNotes,
  onBreakNoteChange,
  onSubmitBreakResolution,
}: EnterpriseTreasuryPanelProps) {
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Landmark className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            Statement Import &amp; Reconciliation
          </div>
          <p className="mt-0.5 text-xs text-ink/60">
            Compare internal ledger positions and cash against custodian statements (ISO 20022 camt.053, SWIFT MT940, or CSV). Custody access is strictly read-only; break resolutions require dual-control approval.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadDemo}
          className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-900/20 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100/80 dark:border-emerald-400/30 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          Load Illustrative Demo Statement
        </button>
      </div>

      {custodyUsingDemo && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span><strong>SYNTHETIC DEMO DATA:</strong> Statement rows below are illustrative examples with an intentional $15,000 USD break for workflow testing.</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 text-xs">
        <label className="text-ink/75">
          Custody Book / Account
          <input value={custodyBook} onChange={(e) => onCustodyBookChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Statement Format
          <select value={custodyFeed} onChange={(e) => onCustodyFeedChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink">
            <option value="ISO_20022_camt053">ISO 20022 camt.053 (XML Cash Statement)</option>
            <option value="SWIFT_MT940">SWIFT MT940 (EOD Cash Statement)</option>
            <option value="CSV_CUSTODY">CSV Position &amp; Cash Statement</option>
          </select>
        </label>
      </div>

      <div className="space-y-2 rounded-xl border border-ink/10 bg-canvas/40 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">Manual CSV Statement Upload or Paste</span>
            {custodyFeed !== 'CSV_CUSTODY' && (
              <span className="shrink-0 whitespace-nowrap rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-800 dark:text-amber-300">
                CSV fallback for {custodyFeed.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-2.5 py-1 text-[11px] font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40">
            <Upload className="h-3 w-3" />
            Upload CSV
            <input
              type="file"
              accept=".csv,.txt"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((txt) => onLoadCsv(txt));
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <textarea
          rows={3}
          onChange={(e) => onLoadCsv(e.target.value)}
          placeholder={'symbol_or_ccy,internal_value,custody_value\nAAPL,2500,2500\nUSD,150000,135000'}
          aria-label="Paste CSV statement rows"
          className="w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-[11px] text-ink placeholder:text-ink/40 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:bg-canvas dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20"
        />
        <p className="text-[11px] text-ink/55">
          Format: <code className="font-mono">symbol_or_ccy,internal_value,custody_value</code> (header row optional).
          {custodyFeed !== 'CSV_CUSTODY' && ' Direct XML/MT940 parsing is not active in this environment; upload/paste normalized CSV rows.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onRunReconcile}
          disabled={!custodyUsingDemo && !hasCustomEntries}
          className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          Run Read-Only Reconciliation
        </button>
        {!custodyUsingDemo && !hasCustomEntries && (
          <span className="text-[11px] text-ink/55">
            Upload/paste CSV rows or load the illustrative demo statement above to run reconciliation.
          </span>
        )}
      </div>

      {custodyRes && (
        <div role="status" className="space-y-3 rounded-xl border border-ink/10 bg-canvas/50 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-ink">
              {custodyRes.total_items} items · {custodyRes.break_count} break(s) · Format: {custodyRes.feed_format}
            </span>
            <span className="shrink-0 whitespace-nowrap rounded-full border border-ink/15 px-2.5 py-0.5 font-mono text-[10px] text-ink/65">
              Read-Only Custody Mode
            </span>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify(custodyRes, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'custody-reconciliation.json';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-ink/15 bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40"
            >
              <Download className="h-3 w-3" /> Export JSON
            </button>
          </div>
          {custodyRes.rows.map((r) => {
            const rowKey = `${r.account}:${r.symbol_or_ccy}`;
            return (
              <div key={rowKey} className="space-y-2 rounded-lg border border-ink/10 bg-canvas/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-ink">{r.account} · {r.symbol_or_ccy}</span>
                  <span>Internal: {r.internal_value.toLocaleString()} | Custody: {r.custody_value.toLocaleString()}</span>
                  <span className={r.status === 'BREAK' ? 'font-semibold text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                    {r.status} ({r.variance.toLocaleString()})
                  </span>
                </div>
                {r.status === 'BREAK' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      value={breakNotes[rowKey] || ''}
                      onChange={(e) => onBreakNoteChange(rowKey, e.target.value)}
                      placeholder="Investigate & record break explanation (e.g., pending wire / fee accrual)..."
                      className="min-w-[260px] flex-1 rounded-lg border border-ink/15 bg-white dark:bg-canvas px-2.5 py-1 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => onSubmitBreakResolution(rowKey, r.variance)}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-900/25 bg-emerald-50/70 px-3 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/80 dark:border-emerald-400/30 dark:bg-emerald-950/30 dark:text-emerald-300"
                    >
                      Submit Resolution for Approval
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
