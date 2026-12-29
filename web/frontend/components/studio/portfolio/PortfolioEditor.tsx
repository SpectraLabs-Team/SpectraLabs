'use client';

import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { listDatasets, type DatasetVersion } from '@/lib/backtests';
import { LiveMarketRangePicker } from '../LiveMarketRangePicker';
import {
  createPortfolio,
  updatePortfolio,
  weightTotal,
  type HoldingInput,
  type Portfolio,
  type PortfolioMethod,
} from '@/lib/portfolios';
import { ErrorNote, Spinner } from '@/components/ui/primitives';
import { Field, NumberInput } from '../backtests/Fields';
import { pct } from '../backtests/format';
import { errorText, METHOD_HINT, METHODS, Panel, today } from '../PortfolioLab';

export function PortfolioEditor({ initial, onCancel, onSaved }: { initial: Portfolio | null; onCancel: () => void; onSaved: (p: Portfolio) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [method, setMethod] = useState<PortfolioMethod>(initial?.method ?? 'fixed');
  const [rows, setRows] = useState<HoldingInput[]>(
    initial ? initial.holdings.map((h) => ({ symbol: h.symbol, weight: h.weight })) : [{ symbol: '', weight: undefined }],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datasets, setDatasets] = useState<DatasetVersion[] | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [datasetId, setDatasetId] = useState('');
  const [asOf, setAsOf] = useState(today());
  const [lambda, setLambda] = useState<number | undefined>(1.0);
  const [cap, setCap] = useState<number | undefined>(1.0);
  const total = weightTotal(rows);
  const fromPrices = method === 'risk_parity';
  const isMeanVariance = method === 'mean_variance';

  // Risk parity and mean-variance read closes from a dataset version: list them the first time either is picked.
  useEffect(() => {
    if ((!fromPrices && !isMeanVariance) || datasets !== null) return;
    listDatasets()
      .then((d) => {
        setDatasets(d);
        if (d[0]) setDatasetId((cur) => cur || d[0].id);
      })
      .catch((e: unknown) => setDatasetError(errorText(e, 'Could not list dataset versions.')));
  }, [fromPrices, isMeanVariance, datasets]);

  const set = (i: number, patch: Partial<HoldingInput>) => setRows((r) => r.map((row, k) => (k === i ? { ...row, ...patch } : row)));
  const save = async () => {
    if (isMeanVariance && !datasetId) return;
    setBusy(true);
    setError(null);
    const holdings = rows.map((r) => ({
      symbol: r.symbol.trim(),
      ...(method === 'fixed' ? { weight: r.weight } : {}),
      ...(method === 'inverse_volatility' ? { volatility: r.volatility } : {}),
    }));
    try {
      const body = {
        name: name.trim(),
        method,
        holdings,
        ...(fromPrices || isMeanVariance ? { dataset_version_id: datasetId, as_of: asOf } : {}),
        ...(isMeanVariance
          ? {
              lambda: lambda ?? 1.0,
              cap: cap ?? 1.0,
            }
          : {}),
      };
      onSaved(initial ? await updatePortfolio(initial.id, body) : await createPortfolio(body));
    } catch (e) {
      setError(errorText(e, 'Could not save the portfolio.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel testId="portfolio-editor" state="loaded" title={initial ? `Edit ${initial.name}` : 'New portfolio'} actions={<button type="button" className="btn-ghost" onClick={onCancel} aria-label="Close"><X className="h-4 w-4" /></button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="name">
          <input className="input py-1.5 text-[13px]" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="method" hint={METHOD_HINT[method]}>
          <select className="input py-1.5 text-[13px]" value={method} onChange={(e) => setMethod(e.target.value as PortfolioMethod)}>
            {METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        {fromPrices && (
          <>
            <Field label="dataset version" hint="The daily closes the covariance is estimated from.">
              <select className="input py-1.5 text-[13px]" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} disabled={!datasets?.length}>
                {(datasets ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.dataset_name} v{d.version}
                  </option>
                ))}
              </select>
            </Field>
            <LiveMarketRangePicker
              compact
              onLoaded={(id) => setDatasetId(id)}
              onDatasetsChanged={() => {
                listDatasets().then(setDatasets).catch(() => undefined);
              }}
            />
            <Field label="as of" hint="Only closes on or before this day are used.">
              <input type="date" className="input py-1.5 text-[13px]" value={asOf} max={today()} onChange={(e) => setAsOf(e.target.value)} />
            </Field>
          </>
        )}
        {isMeanVariance && (
          <>
            <Field label="dataset version" hint="The daily closes the covariance and returns are estimated from.">
              <select className="input py-1.5 text-[13px]" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} disabled={!datasets?.length}>
                {(datasets ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.dataset_name} v{d.version}
                  </option>
                ))}
              </select>
            </Field>
            <LiveMarketRangePicker
              compact
              onLoaded={(id) => setDatasetId(id)}
              onDatasetsChanged={() => {
                listDatasets().then(setDatasets).catch(() => undefined);
              }}
            />
            <Field label="as of" hint="Only closes on or before this day are used.">
              <input type="date" className="input py-1.5 text-[13px]" value={asOf} max={today()} onChange={(e) => setAsOf(e.target.value)} />
            </Field>
            <Field label="lambda" hint="Risk aversion (defaults to 1.0). Must be positive.">
              <NumberInput value={lambda} min={0.0001} onChange={(v) => setLambda(v)} ariaLabel="Risk aversion lambda" />
            </Field>
            <Field label="cap" hint="Optional per-holding weight cap (defaults to 1.0, range 1/N to 1.0).">
              <NumberInput value={cap} min={0} max={1} onChange={(v) => setCap(v)} ariaLabel="Holding weight cap" />
            </Field>
          </>
        )}
      </div>
      {fromPrices && datasetError && <ErrorNote>{datasetError}</ErrorNote>}
      {isMeanVariance && datasetError && <ErrorNote>{datasetError}</ErrorNote>}
      {fromPrices && datasets && datasets.length === 0 && <p className="text-xs text-ink/50">Add a dataset in the Data tab to build risk parity weights.</p>}
      {isMeanVariance && datasets && datasets.length === 0 && <p className="text-xs text-ink/50">Add a dataset in the Data tab to build mean-variance weights.</p>}
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-end gap-2">
            <Field label="symbol" className="flex-1">
              <input className="input py-1.5 text-[13px] uppercase" value={r.symbol} onChange={(e) => set(i, { symbol: e.target.value.toUpperCase() })} />
            </Field>
            {method === 'fixed' && (
              <Field label="weight (fraction)" className="w-36">
                <NumberInput value={r.weight} min={0} max={1} onChange={(v) => set(i, { weight: v })} ariaLabel={`Weight of holding ${i + 1}`} />
              </Field>
            )}
            {method === 'inverse_volatility' && (
              <Field label="volatility" className="w-36">
                <NumberInput value={r.volatility} min={0} onChange={(v) => set(i, { volatility: v })} ariaLabel={`Volatility of holding ${i + 1}`} />
              </Field>
            )}
            <button type="button" className="btn-ghost mb-0.5" aria-label={`Remove holding ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))} disabled={rows.length === 1}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setRows((rs) => [...rs, { symbol: '' }])}>
              <Plus className="mr-1 inline h-3.5 w-3.5" /> Add holding
            </button>
            {method === 'inverse_volatility' && (
              <button
                type="button"
                className="btn-secondary px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-400"
                onClick={async () => {
                  const updated = await Promise.all(
                    rows.map(async (r) => {
                      const sym = r.symbol.trim().toUpperCase();
                      if (!sym) return r;
                      try {
                        const res = await fetch(`/api/paper/market/bars?symbol=${encodeURIComponent(sym)}&timeframe=1Day&limit=60`);
                        if (!res.ok) return r;
                        const data = await res.json();
                        const bars: Array<{ c: number }> = data?.bars || [];
                        if (bars.length < 5) return r;
                        const rets: number[] = [];
                        for (let k = 1; k < bars.length; k++) {
                          if (bars[k - 1].c > 0) rets.push((bars[k].c - bars[k - 1].c) / bars[k - 1].c);
                        }
                        if (rets.length < 2) return r;
                        const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
                        const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
                        const annVol = Number((Math.sqrt(variance) * Math.sqrt(252)).toFixed(4));
                        return { ...r, volatility: annVol };
                      } catch {
                        return r;
                      }
                    })
                  );
                  setRows(updated);
                }}
              >
                Auto-Compute Vol
              </button>
            )}
          </div>
          {method === 'fixed' && <span className={total.ok ? 'text-ink/55' : 'text-loss'}>Total {pct(total.total)}</span>}
        </div>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700" onClick={save} disabled={busy || !name.trim() || (fromPrices && !datasetId)}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Panel>
  );
}

