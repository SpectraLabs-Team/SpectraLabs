'use client';

import { useEffect, useMemo, useState } from 'react';
import { FileDown, Play, X } from 'lucide-react';
import { RiskDisclaimerBanner } from '@/components/ui/RiskDisclaimerBanner';
import { listDatasets, type DatasetVersion } from '@/lib/backtests';
import {
  downloadPortfolioReport,
  equitySeries,
  getPortfolioRun,
  listState,
  runState,
  runSymbols,
  type CalendarFrequency,
  type PortfolioRun,
  type RunPortfolioRequest,
} from '@/lib/portfolios';
import { ErrorNote, Spinner } from '@/components/ui/primitives';
import { EquityChart } from '../backtests/Charts';
import { Field, NumberInput } from '../backtests/Fields';
import { cash, pct } from '../backtests/format';
import { PortfolioRunReportPanel } from '../ReportPanel';
import { errorText, NO_REBALANCES, Panel, StateNote, today } from '../PortfolioLab';

export function RunForm({ busy, onRun }: { busy: boolean; onRun: (body: RunPortfolioRequest) => void }) {
  const [datasets, setDatasets] = useState<DatasetVersion[] | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [datasetId, setDatasetId] = useState('');
  const [startDate, setStartDate] = useState(`${new Date().getUTCFullYear() - 1}-01-01`);
  const [endDate, setEndDate] = useState(today());
  const [calendar, setCalendar] = useState<CalendarFrequency | ''>('monthly');
  const [drift, setDrift] = useState<number | undefined>(undefined);
  const [initialCash, setInitialCash] = useState<number | undefined>(100_000);
  const [costMode, setCostMode] = useState<'paper-default' | 'custom'>('paper-default');
  const [slippage, setSlippage] = useState<number | undefined>(0);
  const [minFee, setMinFee] = useState<number | undefined>(0);

  useEffect(() => {
    listDatasets()
      .then((d) => {
        setDatasets(d);
        if (d[0]) setDatasetId(d[0].id);
      })
      .catch((e: unknown) => setDatasetError(errorText(e, 'Could not list dataset versions.')));
  }, []);

  const ready = datasetId && initialCash !== undefined && (calendar || drift !== undefined);
  const submit = () => {
    if (!ready || initialCash === undefined) return;
    onRun({
      dataset_version_id: datasetId,
      start: startDate,
      end: endDate,
      rule: { calendar: calendar || null, drift_threshold: drift === undefined ? null : drift / 100 },
      initial_cash: initialCash,
      ...(costMode === 'custom' ? { cost_config: { slippage_bps: slippage ?? 0, min_fee: minFee ?? 0 } } : {}),
    });
  };

  return (
    <Panel testId="portfolio-run-form" state={listState(datasets, datasetError)} title="Run a portfolio backtest">
      {datasetError && <ErrorNote>{datasetError}</ErrorNote>}
      {datasets && datasets.length === 0 && <p className="text-xs text-ink/50">Add a dataset in the Data tab to run a backtest.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="dataset version" className="sm:col-span-3">
          <select className="input py-1.5 text-[13px]" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} disabled={!datasets?.length}>
            {(datasets ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.dataset_name} v{d.version}
              </option>
            ))}
          </select>
        </Field>
        <Field label="start">
          <input type="date" className="input py-1.5 text-[13px]" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        <Field label="end">
          <input type="date" className="input py-1.5 text-[13px]" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
        <Field label="initial cash">
          <NumberInput value={initialCash} min={1} onChange={setInitialCash} ariaLabel="Initial cash" />
        </Field>
        <Field label="calendar rebalance">
          <select className="input py-1.5 text-[13px]" value={calendar} onChange={(e) => setCalendar(e.target.value as CalendarFrequency | '')}>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="">None</option>
          </select>
        </Field>
        <Field label="drift threshold (%)" hint="Rebalance when a weight moves this far from target. Empty: off.">
          <div className="flex gap-1">
            <NumberInput value={drift} min={0.01} max={100} onChange={setDrift} ariaLabel="Drift threshold in percent" />
            {drift !== undefined && (
              <button type="button" className="btn-ghost" onClick={() => setDrift(undefined)} aria-label="Turn off the drift threshold">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </Field>
        <Field label="cost config" hint={costMode === 'paper-default' ? 'Paper default: 5 bps slippage, 1.00 fee per trade.' : undefined}>
          <select className="input py-1.5 text-[13px]" value={costMode} onChange={(e) => setCostMode(e.target.value as 'paper-default' | 'custom')}>
            <option value="paper-default">paper-default</option>
            <option value="custom">Custom</option>
          </select>
        </Field>
        {costMode === 'custom' && (
          <>
            <Field label="slippage (bps)">
              <NumberInput value={slippage} min={0} onChange={setSlippage} ariaLabel="Slippage in basis points" />
            </Field>
            <Field label="fee per trade">
              <NumberInput value={minFee} min={0} onChange={setMinFee} ariaLabel="Fee per trade" />
            </Field>
          </>
        )}
      </div>
      <div className="flex justify-end">
        <button type="button" className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700" onClick={submit} disabled={busy || !ready}>
          {busy ? <Spinner className="mr-1 inline h-3.5 w-3.5" /> : <Play className="mr-1 inline h-3.5 w-3.5" />}
          {busy ? 'Running…' : 'Run'}
        </button>
      </div>
    </Panel>
  );
}

/** A run's result: headline numbers, equity curve, weights over time, turnover and cost per rebalance, and stored reports. */
export function RunResult({ runId, startedRun, starting, startError, canEdit }: { runId: string | null; startedRun: PortfolioRun | null; starting: boolean; startError: string | null; canEdit: boolean }) {
  const [run, setRun] = useState<PortfolioRun | null>(startedRun && startedRun.id === runId ? startedRun : null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [reportsRefresh, setReportsRefresh] = useState(0);

  useEffect(() => {
    if (!runId || (run && run.id === runId)) return;
    getPortfolioRun(runId)
      .then(setRun)
      .catch((e: unknown) => setError(errorText(e, 'Could not load the run.')));
  }, [runId, run]);

  const state = runState(run, startError ?? error, starting);
  const result = run?.result ?? null;
  const symbols = useMemo(() => (result ? runSymbols(result) : []), [result]);
  const series = useMemo(() => (result ? equitySeries(result) : null), [result]);

  const exportReport = () => {
    if (!run) return;
    setExporting(true);
    downloadPortfolioReport(run.id)
      .catch((e: unknown) => setError(errorText(e, 'Could not create the report.')))
      .finally(() => {
        setExporting(false);
        setReportsRefresh((n) => n + 1);
      });
  };

  return (
    <div className="space-y-5">
      <RiskDisclaimerBanner id="portfolio_analytics" />
      <Panel
        testId="portfolio-run-result"
        state={state}
        title="Run result"
        actions={
          canEdit && run?.status === 'succeeded' ? (
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={exportReport} disabled={exporting}>
              <FileDown className="mr-1 inline h-3.5 w-3.5" /> {exporting ? 'Creating…' : 'Report PDF'}
            </button>
          ) : null
        }
      >
        <StateNote state={state} error={startError ?? error ?? run?.error} empty={NO_REBALANCES} />
        {result && (
          <>
            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              {[
                ['Total return', pct(result.summary.total_return)],
                ['Max drawdown', pct(result.summary.max_drawdown)],
                ['Final equity', cash(result.summary.final_equity)],
                ['Rebalances', String(result.summary.rebalance_count)],
                ['Total turnover', pct(result.summary.total_turnover)],
                ['Total cost', cash(result.summary.total_cost)],
                ['Cost config', `${result.cost_config.name} v${result.cost_config.version}`],
                ['Days priced', `${result.prices.days} (${result.prices.skipped_days} skipped)`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-ink/50">{label}</dt>
                  <dd className="num font-semibold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <EquityChart series={series} start={result.summary.initial_cash} height={220} />
          </>
        )}
      </Panel>

      {result && result.rebalances.length > 0 && (
        <Panel testId="portfolio-weights" state="loaded" title="Weights at each rebalance">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[11px] uppercase text-ink/50">
                  <th className="py-1.5 font-medium">Date</th>
                  {symbols.map((s) => (
                    <th key={s} className="py-1.5 text-right font-medium">
                      {s} before → after
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="num">
                {result.rebalances.map((r) => (
                  <tr key={r.date} className="border-t border-ink/[0.04]">
                    <td className="py-1.5 text-ink/70">{r.date}</td>
                    {symbols.map((s) => {
                      const w = r.weights.find((x) => x.symbol === s);
                      return (
                        <td key={s} className="py-1.5 text-right text-ink">
                          {w ? `${pct(w.before)} → ${pct(w.after)}` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {result && result.rebalances.length > 0 && (
        <Panel testId="portfolio-rebalances" state="loaded" title="Turnover and cost per rebalance">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase text-ink/50">
                <th className="py-1.5 font-medium">Date</th>
                <th className="py-1.5 font-medium">Reason</th>
                <th className="py-1.5 text-right font-medium">Trades</th>
                <th className="py-1.5 text-right font-medium">Turnover</th>
                <th className="py-1.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="num">
              {result.rebalances.map((r) => (
                <tr key={r.date} className="border-t border-ink/[0.04]">
                  <td className="py-1.5 text-ink/70">{r.date}</td>
                  <td className="py-1.5 text-ink">{r.reasons.join(', ')}</td>
                  <td className="py-1.5 text-right text-ink">{r.trades.length}</td>
                  <td className="py-1.5 text-right text-ink">{pct(r.turnover)}</td>
                  <td className="py-1.5 text-right text-ink">{cash(r.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {run?.status === 'succeeded' && <PortfolioRunReportPanel runId={run.id} refreshKey={reportsRefresh} />}
    </div>
  );
}
