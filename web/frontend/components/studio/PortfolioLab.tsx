'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { RiskDisclaimerBanner } from '@/components/ui/RiskDisclaimerBanner';
import { Briefcase, FileDown, Pencil, Play, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { listDatasets, type DatasetVersion } from '@/lib/backtests';
import { LiveMarketRangePicker } from './LiveMarketRangePicker';
import {
  canEditPortfolios,
  createPortfolio,
  deletePortfolio,
  downloadPortfolioReport,
  equitySeries,
  getPortfolio,
  getPortfolioRun,
  listPortfolioRuns,
  listPortfolios,
  listState,
  runPortfolio,
  runState,
  runSymbols,
  updatePortfolio,
  weightTotal,
  type CalendarFrequency,
  type HoldingInput,
  type PanelState,
  type Portfolio,
  type PortfolioMethod,
  type PortfolioRun,
  type PortfolioRunListItem,
  type PortfolioSummary,
  type RunPortfolioRequest,
} from '@/lib/portfolios';
import { ErrorNote, GlassCard, Spinner } from '@/components/ui/primitives';
import { DividendCalendarWidget } from './portfolio/DividendCalendarWidget';
import { CashFlowProjectionChart } from './portfolio/CashFlowProjectionChart';
import { EquityChart } from './backtests/Charts';
import { Field, NumberInput } from './backtests/Fields';
import { cash, pct } from './backtests/format';
import { PortfolioRunReportPanel } from './ReportPanel';
import { PortfolioEditor } from './portfolio/PortfolioEditor';
import { PortfolioDetail } from './portfolio/PortfolioDetail';

export const NO_PORTFOLIOS = 'No saved portfolios yet.';
export const NO_RUNS = 'No runs yet.';
export const NO_REBALANCES = 'This run made no rebalances.';
export const RUNNING = 'Running the portfolio backtest…';
export const READ_ONLY = 'You have view access: you can read portfolios and runs, but not change or run them.';

export const METHODS: { id: PortfolioMethod; label: string }[] = [
  { id: 'fixed', label: 'Fixed weights' },
  { id: 'equal', label: 'Equal weight' },
  { id: 'inverse_volatility', label: 'Inverse volatility' },
  { id: 'risk_parity', label: 'Risk parity' },
  { id: 'mean_variance', label: 'Mean-variance' },
];

export const METHOD_HINT: Record<PortfolioMethod, string> = {
  fixed: 'Weights must add up to 100%.',
  equal: 'Each holding gets 1/N.',
  inverse_volatility: 'Weights proportional to 1 / annualized volatility.',
  risk_parity: 'Equal risk contributions, from the covariance of daily closes in a dataset version up to the as-of date (at least 60 closes each).',
  mean_variance: 'Long-only mean-variance weights, from shrunk returns and covariance of daily closes in a dataset version up to the as-of date.',
};

/** The message for a panel that is not showing data: loading, error, running or empty. */
export function StateNote({ state, error, empty }: { state: PanelState; error?: string | null; empty: string }) {
  if (state === 'loading')
    return (
      <p className="flex items-center gap-2 text-xs text-ink/50">
        <Spinner /> Loading…
      </p>
    );
  if (state === 'error') return <ErrorNote>{error}</ErrorNote>;
  if (state === 'running')
    return (
      <p className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-400">
        <Spinner /> {RUNNING}
      </p>
    );
  if (state === 'empty') return <p className="text-xs text-ink/50">{empty}</p>;
  return null;
}

export function Panel({ testId, state, title, actions, children }: { testId: string; state: PanelState; title: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <GlassCard className="space-y-3 !bg-white p-5 shadow-xs dark:!bg-zinc-900" data-testid={testId} data-state={state}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">{title}</h3>
        {actions}
      </div>
      {children}
    </GlassCard>
  );
}

export const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
export const today = () => new Date().toISOString().slice(0, 10);

/**
 * Studio → Portfolio → Saved portfolios (M15): list, create, edit and delete saved portfolios, run
 * a portfolio backtest on a dataset version, and read its weights over time, equity curve,
 * turnover and costs per rebalance, and stored reports. Viewers see everything read-only.
 */
export function PortfolioLab() {
  const [canEdit, setCanEdit] = useState(false);
  const [portfolios, setPortfolios] = useState<PortfolioSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<'new' | Portfolio | null>(null);
  const [refresh, setRefresh] = useState(0);
  const load = useCallback(() => setRefresh((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    listPortfolios()
      .then((list) => {
        if (!live) return;
        setPortfolios(list);
        setListError(null);
      })
      .catch((e: unknown) => {
        if (live) setListError(errorText(e, 'Could not list portfolios.'));
      });
    return () => {
      live = false;
    };
  }, [refresh]);

  useEffect(() => {
    fetch('/api/auth/session', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((s: { workspace?: { role?: string } | null }) => setCanEdit(canEditPortfolios(s.workspace?.role)))
      .catch(() => setCanEdit(false));
  }, []);

  const state = listState(portfolios, listError);
  return (
    <div className="space-y-5">
      {!canEdit && (
        <p className="text-xs text-ink/55" data-testid="portfolio-read-only">
          {READ_ONLY}
        </p>
      )}
      <Panel
        testId="portfolio-list"
        state={state}
        title={
          <>
            <Briefcase className="h-4 w-4 text-emerald-900 dark:text-emerald-400" /> Saved portfolios
          </>
        }
        actions={
          <div className="flex items-center gap-2">
            <button type="button" className="btn-ghost" onClick={load} title="Reload">
              <RefreshCw className="h-4 w-4" />
            </button>
            {canEdit && (
              <button type="button" className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 dark:bg-emerald-700" onClick={() => setEditing('new')}>
                <Plus className="mr-1 inline h-3.5 w-3.5" /> New portfolio
              </button>
            )}
          </div>
        }
      >
        <StateNote state={state} error={listError} empty={NO_PORTFOLIOS} />
        {state === 'loaded' && portfolios && (
          <ul className="divide-y divide-ink/[0.06]">
            {portfolios.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setSelected(p.id)}
                  className={`flex w-full items-center justify-between px-2 py-2 text-left text-sm ${selected === p.id ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-400' : 'text-ink hover:bg-ink/[0.03]'}`}
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="text-xs text-ink/50">{METHODS.find((m) => m.id === p.method)?.label ?? p.method}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {editing && canEdit && (
        <PortfolioEditor
          initial={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={(p) => {
            setEditing(null);
            setSelected(p.id);
            load();
          }}
        />
      )}

      {selected && (
        <PortfolioDetail
          key={selected}
          portfolioId={selected}
          canEdit={canEdit}
          onEdit={(p) => setEditing(p)}
          onDeleted={() => {
            setSelected(null);
            load();
          }}
        />
      )}
    </div>
  );
}

/** Create or edit form: name, method and holdings, checked by the API with the same rules. */
