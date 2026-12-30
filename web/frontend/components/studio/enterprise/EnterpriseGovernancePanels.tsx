'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  FileCheck2,
  Info,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';
import type { EodBatchResult, ModelCardValidationResult } from '@/lib/enterprise';

interface EodPosition {
  symbol: string;
  quantity: number;
  price: number;
}

interface EnterpriseRiskBatchPanelProps {
  eodUsingDemo: boolean;
  onLoadDemo: () => void;
  eodBook: string;
  onEodBookChange: (value: string) => void;
  eodDate: string;
  onEodDateChange: (value: string) => void;
  eodMethodology: string;
  onEodMethodologyChange: (value: string) => void;
  varLimitUsd: number;
  onVarLimitUsdChange: (value: number) => void;
  eodPositions: EodPosition[];
  onAddPosition: (symbol?: string) => void;
  onUpdatePosition: (idx: number, patch: Partial<EodPosition>) => void;
  onRemovePosition: (idx: number) => void;
  onRunBatch: () => void;
  eodResult: EodBatchResult | null;
}

export function EnterpriseRiskBatchPanel({
  eodUsingDemo,
  onLoadDemo,
  eodBook,
  onEodBookChange,
  eodDate,
  onEodDateChange,
  eodMethodology,
  onEodMethodologyChange,
  varLimitUsd,
  onVarLimitUsdChange,
  eodPositions,
  onAddPosition,
  onUpdatePosition,
  onRemovePosition,
  onRunBatch,
  eodResult,
}: EnterpriseRiskBatchPanelProps) {
  const [tickerQuery, setTickerQuery] = useState('');
  const [tickerResults, setTickerResults] = useState<{ symbol: string; name?: string; exchange?: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);

  useEffect(() => {
    const q = tickerQuery.trim();
    if (!q) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchDone(false);
      try {
        const res = await fetch(`/api/paper/market/search?q=${encodeURIComponent(q)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { results?: { symbol: string; name?: string; exchange?: string }[] };
        if (!cancelled) {
          setTickerResults((data.results ?? []).slice(0, 8));
          setActiveIdx(-1);
          setSearchDone(true);
        }
      } catch {
        if (!cancelled) setSearchDone(true);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [tickerQuery]);

  const selectSymbol = (sym: string) => {
    const emptyIdx = eodPositions.findIndex((p) => !p.symbol.trim());
    if (emptyIdx >= 0) {
      onUpdatePosition(emptyIdx, { symbol: sym });
    } else {
      onAddPosition(sym);
    }
  };

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            End-of-Day Portfolio Risk Batch
          </div>
          <p className="mt-0.5 text-xs text-ink/60">
            Select a book, valuation date, and positions to compute 1-Day 99% VaR and CVaR in the Rust risk engine.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoadDemo}
          className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-900/20 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100/80 dark:border-emerald-400/30 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          Load Illustrative Demo Book
        </button>
      </div>

      {eodUsingDemo && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span><strong>SYNTHETIC DEMO DATA:</strong> Positions below are illustrative sample holdings, not a live custody book.</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-4 text-xs">
        <label className="text-ink/75">
          Book / Portfolio
          <input value={eodBook} onChange={(e) => onEodBookChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Valuation Date
          <input type="date" value={eodDate} onChange={(e) => onEodDateChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Methodology
          <select
            value={eodMethodology}
            onChange={(e) => onEodMethodologyChange(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-2.5 py-1.5 text-xs text-ink focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20"
          >
            <option value="Historical Simulation (99% 1D)">Historical Simulation (99% 1D)</option>
            <option value="Monte Carlo (99% 1D)">Monte Carlo (99% 1D)</option>
            <option value="Parametric VaR (99% 1D)">Parametric VaR (99% 1D)</option>
          </select>
        </label>
        <label className="text-ink/75">
          Daily VaR Limit (USD)
          <input type="number" value={varLimitUsd} onChange={(e) => onVarLimitUsdChange(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-ink">Positions ({eodPositions.length.toLocaleString()})</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {['AAPL', 'NVDA', 'MSFT', 'SPY', 'RELIANCE.NS', 'TCS.NS'].map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => selectSymbol(sym)}
                className="shrink-0 whitespace-nowrap rounded border border-ink/15 bg-surface px-2 py-0.5 font-mono text-[10.5px] text-ink/75 transition hover:border-emerald-900/40 hover:text-ink dark:hover:border-emerald-400/40"
              >
                + {sym}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onAddPosition()}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-ink/15 px-2.5 py-1 text-[11px] text-ink hover:border-emerald-900/40 dark:hover:border-emerald-400/40"
            >
              <Plus className="h-3 w-3" /> Add Position
            </button>
          </div>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink/40" />
          {searching && (
            <Loader2 className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-emerald-700 dark:text-emerald-400" aria-label="Searching" />
          )}
          <input
            type="text"
            value={tickerQuery}
            onChange={(e) => {
              const val = e.target.value;
              setTickerQuery(val);
              if (!val.trim()) {
                setTickerResults([]);
                setSearchDone(false);
                setActiveIdx(-1);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setTickerResults([]);
                setSearchDone(false);
                setActiveIdx(-1);
              } else if (e.key === 'ArrowDown' && tickerResults.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i + 1) % tickerResults.length);
              } else if (e.key === 'ArrowUp' && tickerResults.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i <= 0 ? tickerResults.length - 1 : i - 1));
              } else if (e.key === 'Enter' && activeIdx >= 0 && tickerResults[activeIdx]) {
                e.preventDefault();
                selectSymbol(tickerResults[activeIdx].symbol.toUpperCase());
                setTickerQuery('');
                setTickerResults([]);
                setSearchDone(false);
                setActiveIdx(-1);
              }
            }}
            placeholder="Search company or ticker to add (e.g. AAPL, Microsoft, TCS)..."
            aria-label="Search company or ticker to add"
            className="h-9 w-full rounded-lg border border-ink/15 bg-white pl-8 pr-8 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:bg-canvas dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20"
          />
          {!searching && searchDone && tickerQuery.trim() && tickerResults.length === 0 && (
            <div className="absolute z-20 mt-1 w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-xs text-ink/55 shadow-lg dark:bg-panel">
              No matching tickers found for &ldquo;{tickerQuery.trim()}&rdquo;.
            </div>
          )}
          {tickerResults.length > 0 && (
            <ul
              role="listbox"
              aria-label="Ticker search results"
              className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-ink/15 bg-white py-1 shadow-lg dark:bg-panel"
            >
              {tickerResults.map((item) => (
                <li key={`${item.symbol}-${item.exchange ?? ''}`}>
                  <button
                    type="button"
                    onClick={() => {
                      selectSymbol(item.symbol.toUpperCase());
                      setTickerQuery('');
                      setTickerResults([]);
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-emerald-900/5 dark:hover:bg-emerald-400/10"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-mono font-semibold text-ink">{item.symbol}</span>
                      {item.name && <span className="ml-2 text-ink/60">{item.name}</span>}
                    </span>
                    {item.exchange && (
                      <span className="shrink-0 rounded border border-ink/10 px-1.5 py-0.5 font-mono text-[10px] text-ink/50">
                        {item.exchange}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {eodPositions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-ink/15 p-5 text-center text-xs text-ink/55">
            No positions loaded. Add positions manually or click &ldquo;Load Illustrative Demo Book&rdquo;.
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 px-1 text-[10.5px] font-medium uppercase tracking-wider text-ink/50">
              <span>Symbol</span>
              <span>Quantity</span>
              <span>Price (USD)</span>
              <span className="w-7" aria-hidden="true" />
            </div>
            {eodPositions.map((pos, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center">
                <input value={pos.symbol} onChange={(e) => onUpdatePosition(idx, { symbol: e.target.value.toUpperCase() })} className="rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20" placeholder="Symbol" />
                <input type="number" value={pos.quantity} onChange={(e) => onUpdatePosition(idx, { quantity: Number(e.target.value) })} className="rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20" placeholder="Quantity" />
                <input type="number" value={pos.price} onChange={(e) => onUpdatePosition(idx, { price: Number(e.target.value) })} className="rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20" placeholder="Price" />
                <button type="button" onClick={() => onRemovePosition(idx)} aria-label="Remove position" className="rounded p-1.5 text-ink/45 hover:text-rose-700 dark:text-rose-400">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <button type="button" onClick={onRunBatch} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs">
        <Play className="h-3.5 w-3.5" /> Run EOD Risk Calculation
      </button>

      {eodResult && (
        <div role="status" className="space-y-3 rounded-xl border border-ink/10 bg-canvas/40 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink/55">
            <span>Book: <strong className="text-ink">{eodResult.book_name}</strong> · Valuation Date: {eodDate} · {eodMethodology}</span>
            <span>Calculated at: {new Date(eodResult.run_at).toLocaleString()}</span>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([JSON.stringify(eodResult, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'eod-risk-report.json';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-ink/15 bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40"
            >
              <Download className="h-3 w-3" /> Export JSON
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Portfolio NAV</div><div className="font-mono tabular-nums font-semibold text-ink">{formatCurrency(eodResult.nav_usd)}</div></div>
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">1D 99% VaR</div><div className="font-mono tabular-nums font-semibold text-ink">{formatCurrency(eodResult.var_99_1d_usd)}</div></div>
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">1D 99% CVaR</div><div className="font-mono tabular-nums font-semibold text-ink">{formatCurrency(eodResult.cvar_99_1d_usd)}</div></div>
            <div className="rounded-lg border border-ink/10 p-2.5"><div className="text-ink/55">Limit Check</div><div className={cn('font-mono font-semibold', eodResult.breached ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}>{eodResult.breached ? 'LIMIT BREACHED' : 'WITHIN LIMIT'}</div></div>
          </div>
        </div>
      )}
    </div>
  );
}

interface EnterpriseModelGovernancePanelProps {
  modelName: string;
  onModelNameChange: (value: string) => void;
  modelVersion: string;
  onModelVersionChange: (value: string) => void;
  modelOwner: string;
  onModelOwnerChange: (value: string) => void;
  modelValidator: string;
  onModelValidatorChange: (value: string) => void;
  modelAssumptions: string;
  onModelAssumptionsChange: (value: string) => void;
  modelBounds: string;
  onModelBoundsChange: (value: string) => void;
  modelOosSharpe: number;
  onModelOosSharpeChange: (value: number) => void;
  modelOosPassed: boolean;
  onModelOosPassedChange: (value: boolean) => void;
  onValidate: () => void;
  modelCardRes: ModelCardValidationResult | null;
}

export function EnterpriseModelGovernancePanel({
  modelName,
  onModelNameChange,
  modelVersion,
  onModelVersionChange,
  modelOwner,
  onModelOwnerChange,
  modelValidator,
  onModelValidatorChange,
  modelAssumptions,
  onModelAssumptionsChange,
  modelBounds,
  onModelBoundsChange,
  modelOosSharpe,
  onModelOosSharpeChange,
  modelOosPassed,
  onModelOosPassedChange,
  onValidate,
  modelCardRes,
}: EnterpriseModelGovernancePanelProps) {
  const [inlineError, setInlineError] = useState<string | null>(null);

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5 space-y-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          Model Governance &amp; Validation
        </div>
        <p className="mt-0.5 text-xs text-ink/60">
          Document model assumptions, parameter bounds, and out-of-sample evidence. Enforces independent model owner and validator separation (aligned with SR 11-7 model risk governance principles).
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <label className="text-ink/75">
          Model Name
          <input value={modelName} onChange={(e) => onModelNameChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Version
          <input value={modelVersion} onChange={(e) => onModelVersionChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Model Owner (Quant) <span className="text-rose-600">*</span>
          <input value={modelOwner} onChange={(e) => onModelOwnerChange(e.target.value)} placeholder="owner@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Independent Validator <span className="text-rose-600">*</span>
          <input value={modelValidator} onChange={(e) => onModelValidatorChange(e.target.value)} placeholder="validator@company.com" className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
        <label className="sm:col-span-2 text-ink/75">
          Documented Assumptions (one per line)
          <textarea rows={3} value={modelAssumptions} onChange={(e) => onModelAssumptionsChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 text-xs text-ink" />
        </label>
        <label className="text-ink/75">
          Parameter Bounds (one per line)
          <textarea rows={3} value={modelBounds} onChange={(e) => onModelBoundsChange(e.target.value)} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
        </label>
        <div className="space-y-2 text-ink/75">
          <label className="block">
            OOS Sharpe Ratio
            <input type="number" step="0.01" value={modelOosSharpe} onChange={(e) => onModelOosSharpeChange(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-canvas h-9 px-2.5 py-1.5 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 font-mono text-xs text-ink" />
          </label>
          <label className="flex items-center gap-2 pt-1">
            <input type="checkbox" checked={modelOosPassed} onChange={(e) => onModelOosPassedChange(e.target.checked)} className="accent-emerald-900 dark:accent-emerald-500" />
            OOS Validation Passed
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (!modelOwner.trim() || !modelValidator.trim()) {
              setInlineError('Both Model Owner (Quant) and Independent Validator are required for SR 11-7 validation.');
              return;
            }
            setInlineError(null);
            onValidate();
          }}
          className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 px-4 py-2 text-xs"
        >
          Validate Model Card
        </button>
        {inlineError && (!modelOwner.trim() || !modelValidator.trim()) && (
          <span role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
            {inlineError}
          </span>
        )}
      </div>
      {modelCardRes && (
        <div role="status" className={cn('rounded-xl border p-4 text-xs', modelCardRes.compliant_sr11_7 ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-rose-500/30 bg-rose-500/10')}>
          <div className="flex items-center gap-1.5 font-semibold text-ink">
            {modelCardRes.compliant_sr11_7 ? <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> : <XCircle className="h-4 w-4 text-rose-700 dark:text-rose-400" />}
            {modelCardRes.compliant_sr11_7 ? 'Model Card Complete & Independent' : 'Validation Findings Raised'}
          </div>
          {modelCardRes.findings.length > 0 && (
            <ul className="mt-1.5 list-disc pl-5 text-rose-700 dark:text-rose-200">
              {modelCardRes.findings.map((f) => <li key={f}>{f}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
