'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import {
  deletePortfolio,
  getPortfolio,
  listPortfolioRuns,
  listState,
  runPortfolio,
  type PanelState,
  type Portfolio,
  type PortfolioRun,
  type PortfolioRunListItem,
  type RunPortfolioRequest,
} from '@/lib/portfolios';
import { ErrorNote } from '@/components/ui/primitives';
import { DividendCalendarWidget } from './DividendCalendarWidget';
import { CashFlowProjectionChart } from './CashFlowProjectionChart';
import { cash, pct } from '../backtests/format';
import { errorText, NO_RUNS, Panel, StateNote } from '../PortfolioLab';
import { RunForm, RunResult } from './RunPanel';

export function PortfolioDetail({ portfolioId, canEdit, onEdit, onDeleted }: { portfolioId: string; canEdit: boolean; onEdit: (p: Portfolio) => void; onDeleted: () => void }) {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<PortfolioRunListItem[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [run, setRun] = useState<PortfolioRun | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [runsRefresh, setRunsRefresh] = useState(0);
  const loadRuns = useCallback(() => setRunsRefresh((n) => n + 1), []);

  useEffect(() => {
    getPortfolio(portfolioId)
      .then(setPortfolio)
      .catch((e: unknown) => setError(errorText(e, 'Could not load the portfolio.')));
  }, [portfolioId]);

  useEffect(() => {
    let live = true;
    listPortfolioRuns(portfolioId)
      .then((page) => {
        if (!live) return;
        setRuns(page.items);
        setRunsError(null);
      })
      .catch((e: unknown) => {
        if (live) setRunsError(errorText(e, 'Could not list runs.'));
      });
    return () => {
      live = false;
    };
  }, [portfolioId, runsRefresh]);

  const start = async (body: RunPortfolioRequest) => {
    setStarting(true);
    setRunError(null);
    try {
      const r = await runPortfolio(portfolioId, body);
      setRun(r);
      setSelectedRun(r.id);
    } catch (e) {
      setRun(null);
      setRunError(errorText(e, 'The run failed.'));
    } finally {
      setStarting(false);
      loadRuns();
    }
  };

  const remove = async () => {
    if (!portfolio || !window.confirm(`Delete ${portfolio.name}? Its runs are kept.`)) return;
    try {
      await deletePortfolio(portfolio.id);
      onDeleted();
    } catch (e) {
      setError(errorText(e, 'Could not delete the portfolio.'));
    }
  };

  const state: PanelState = error ? 'error' : portfolio ? 'loaded' : 'loading';
  return (
    <div className="space-y-5">
      <Panel
        testId="portfolio-detail"
        state={state}
        title={portfolio?.name ?? 'Portfolio'}
        actions={
          canEdit && portfolio ? (
            <div className="flex gap-2">
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => onEdit(portfolio)}>
                <Pencil className="mr-1 inline h-3.5 w-3.5" /> Edit
              </button>
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs text-loss" onClick={remove}>
                <Trash2 className="mr-1 inline h-3.5 w-3.5" /> Delete
              </button>
            </div>
          ) : null
        }
      >
        <StateNote state={state} error={error} empty="" />
        {portfolio && (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase text-ink/50">
                <th className="py-1.5 font-medium">Symbol</th>
                <th className="py-1.5 text-right font-medium">Target weight</th>
              </tr>
            </thead>
            <tbody className="num">
              {portfolio.holdings.map((h) => (
                <tr key={h.symbol} className="border-t border-ink/[0.04]">
                  <td className="py-1.5 text-ink">{h.symbol}</td>
                  <td className="py-1.5 text-right text-ink">{pct(h.weight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {canEdit && portfolio && <RunForm busy={starting} onRun={start} />}

      <Panel testId="portfolio-runs" state={listState(runs, runsError)} title="Runs">
        <StateNote state={listState(runs, runsError)} error={runsError} empty={NO_RUNS} />
        {runs && runs.length > 0 && (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase text-ink/50">
                <th className="py-1.5 font-medium">Started</th>
                <th className="py-1.5 font-medium">Status</th>
                <th className="py-1.5 text-right font-medium">Return</th>
                <th className="py-1.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="num">
              {runs.map((r) => (
                <tr
                  key={r.id}
                  className={`cursor-pointer border-t border-ink/[0.04] ${selectedRun === r.id ? 'bg-emerald-50 dark:bg-emerald-950/40' : 'hover:bg-ink/[0.03]'}`}
                  onClick={() => setSelectedRun(r.id)}
                >
                  <td className="py-1.5 text-ink/70">{new Date(r.created_at).toLocaleString()}</td>
                  <td className={`py-1.5 ${r.status === 'failed' ? 'text-loss' : 'text-ink'}`} title={r.error ?? undefined}>
                    {r.status}
                  </td>
                  <td className="py-1.5 text-right text-ink">{r.headline ? pct(r.headline.total_return) : '—'}</td>
                  <td className="py-1.5 text-right text-ink">{r.headline ? cash(r.headline.total_cost) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {(starting || runError || selectedRun) && (
        <RunResult key={selectedRun ?? 'new'} runId={selectedRun} startedRun={run} starting={starting} startError={runError} canEdit={canEdit} />
      )}

      {portfolio && (
        <div className="space-y-4 pt-2">
          <DividendCalendarWidget portfolioId={portfolio.id} portfolioName={portfolio.name} />
          <CashFlowProjectionChart portfolioId={portfolio.id} portfolioName={portfolio.name} />
        </div>
      )}
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

