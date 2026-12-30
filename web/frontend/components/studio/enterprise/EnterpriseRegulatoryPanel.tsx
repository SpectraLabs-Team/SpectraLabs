'use client';

import { AlertTriangle, Download, FileSpreadsheet, Info } from 'lucide-react';
import type { BaselPackResult } from '@/lib/enterprise';

interface EnterpriseRegulatoryPanelProps {
  baselUsingDemo: boolean;
  onLoadDemo: () => void;
  baselBook: string;
  onBaselBookChange: (value: string) => void;
  baselPeriod: string;
  onBaselPeriodChange: (value: string) => void;
  baselConfidence: number;
  onBaselConfidenceChange: (value: number) => void;
  baselLossesCsv: string;
  onBaselLossesCsvChange: (value: string) => void;
  baselVarsCsv: string;
  onBaselVarsCsvChange: (value: string) => void;
  onGenerateReport: () => void;
  baselRes: BaselPackResult | null;
}

export function EnterpriseRegulatoryPanel({
  baselUsingDemo,
  onLoadDemo,
  baselBook,
  onBaselBookChange,
  baselPeriod,
  onBaselPeriodChange,
  baselConfidence,
  onBaselConfidenceChange,
  baselLossesCsv,
  onBaselLossesCsvChange,
  baselVarsCsv,
  onBaselVarsCsvChange,
  onGenerateReport,
  baselRes,
}: EnterpriseRegulatoryPanelProps) {
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            Market Risk VaR Backtesting &amp; Regulatory Reporting
          </div>
          <p className="mt-0.5 text-xs text-ink/60">
            Evaluate realized daily losses against predicted VaR using the Basel Traffic Light framework, Kupiec proportion-of-failures test, and Christoffersen independence test.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadDemo}
          className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-900/20 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100/80 dark:border-emerald-400/30 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          Load Illustrative 252-Day Series
        </button>
      </div>

      {baselUsingDemo && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span><strong>SYNTHETIC DEMO DATA:</strong> The 252-day loss and VaR series below is illustrative only and does not represent audited trading P&amp;L.</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3 text-xs">
        <label className="text-ink/75">
          Book / Portfolio
          <input value={baselBook} onChange={(e) => onBaselBookChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Reporting Period
          <input value={baselPeriod} onChange={(e) => onBaselPeriodChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          VaR Confidence Level
          <select value={baselConfidence} onChange={(e) => onBaselConfidenceChange(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink">
            <option value={0.99}>99% (Basel Standard)</option>
            <option value={0.95}>95%</option>
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 text-xs">
        <label className="text-ink/75">
          Realized Daily Losses (comma-separated)
          <textarea rows={3} value={baselLossesCsv} onChange={(e) => onBaselLossesCsvChange(e.target.value)} placeholder="45000, 51000, 185000, ..." className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-[11px] text-ink" />
        </label>
        <label className="text-ink/75">
          Predicted Daily VaR Thresholds (comma-separated)
          <textarea rows={3} value={baselVarsCsv} onChange={(e) => onBaselVarsCsvChange(e.target.value)} placeholder="150000, 150000, 150000, ..." className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-[11px] text-ink" />
        </label>
      </div>

      <button type="button" onClick={onGenerateReport} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs">
        Generate VaR Backtest Report
      </button>

      {baselRes && (
        <div role="status" className="space-y-3 rounded-xl border border-ink/10 bg-canvas/40 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink/55">
            <span>Book: <strong className="text-ink">{baselRes.book_name}</strong> · Period: {baselPeriod}</span>
            <span>Generated: {new Date(baselRes.generated_at).toLocaleString()}</span>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify(baselRes, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'basel-backtest-report.json';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-ink/15 bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40"
            >
              <Download className="h-3 w-3" /> Export JSON
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Basel Traffic Light</div><div className="font-mono font-semibold uppercase text-emerald-700 dark:text-emerald-400">{baselRes.basel_zone}</div></div>
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Exceptions</div><div className="font-mono tabular-nums font-semibold text-ink">{baselRes.exceptions} / {baselRes.observations}</div></div>
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Kupiec POF p-val</div><div className="font-mono tabular-nums font-semibold text-ink">{baselRes.kupiec_p_value.toFixed(4)}</div></div>
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Christoffersen p-val</div><div className="font-mono tabular-nums font-semibold text-ink">{baselRes.christoffersen_p_value.toFixed(4)}</div></div>
          </div>
          <div className="flex items-start gap-2 rounded-lg border border-ink/10 bg-ink/[0.03] px-3 py-2 text-[11px] text-ink/60">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>Generating a backtest report does not by itself constitute regulatory compliance certification or supervisory sign-off.</span>
          </div>
        </div>
      )}
    </div>
  );
}
