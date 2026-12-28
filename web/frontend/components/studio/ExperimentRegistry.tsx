'use client';

import { MetricLabel } from '@/components/ui/MetricInfo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  ArrowUpDown,
  Beaker,
  CircleAlert,
  CircleCheck,
  Columns,
  GitFork,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Square,
  X,
} from 'lucide-react';
import { RunDetail } from './RunDetail';
import { LineageTreeCard } from './registry/LineageTreeCard';
import { RunBacktestForm } from './registry/RunBacktestForm';
import { RunsTable } from './registry/RunsTable';
import { RunComparisonModal } from './registry/RunComparisonModal';
import { ApiError, request } from '@/lib/api';
import { cancelJob, waitForJob, type Job } from '@/lib/jobs';

export type Experiment = {
  id: string;
  name: string;
  hypothesis: string;
  tags: string[];
  parent_id: string;
  created_ts: number;
  notes: string[];
  run_count: number;
  succeeded_count: number;
};

export type Run = {
  id: string;
  experiment_id: string;
  kind: string;
  status: string;
  dataset_id: string;
  strategy: string;
  params: Record<string, number>;
  metrics: { sharpe: number; total_return: number; max_drawdown: number };
  error: string;
  recorded_ts: number;
  n_obs?: number;
};

type RunPage = { items: Run[]; next_cursor: string | null };

type BacktestReport = {
  run_id: string;
  report: {
    metrics?: { sharpe?: number; total_return?: number; max_drawdown?: number };
    dataset_id?: string;
    strategy?: string;
  };
};

const pct = (value: number) => `${(value * 100).toFixed(2)}%`;

const SAMPLE_CSV = `timestamp,symbol,open,high,low,close,volume
2026-01-02,SPY,500.0,505.0,499.0,504.0,1000000
2026-01-05,SPY,504.0,508.0,503.0,507.5,1200000
2026-01-06,SPY,507.0,510.0,506.0,509.0,1100000
2026-01-07,SPY,509.0,511.0,507.0,508.0,950000
2026-01-08,SPY,508.5,512.0,508.0,511.5,1050000
2026-01-09,SPY,511.0,515.0,510.5,514.0,1300000
2026-01-12,SPY,514.5,518.0,513.0,517.0,1250000
2026-01-13,SPY,516.0,517.5,512.0,513.0,1150000
2026-01-14,SPY,513.5,516.0,511.0,515.0,1000000
2026-01-15,SPY,515.0,520.0,514.0,519.5,1400000
2026-01-16,SPY,519.0,522.0,518.0,521.0,1350000
2026-01-20,SPY,521.0,524.0,520.0,523.5,1100000
2026-01-21,SPY,523.0,525.0,521.5,522.0,1050000
2026-01-22,SPY,522.0,526.0,521.0,525.0,1200000
2026-01-23,SPY,525.5,528.0,524.0,527.0,1250000
2026-01-26,SPY,527.0,530.0,526.0,529.5,1300000
2026-01-27,SPY,529.0,531.0,527.5,528.0,1150000
2026-01-28,SPY,528.5,532.0,528.0,531.0,1200000
2026-01-29,SPY,531.0,534.0,530.0,533.5,1400000
2026-01-30,SPY,533.0,535.0,531.0,532.0,1250000
2026-02-02,SPY,532.5,536.0,532.0,535.0,1300000
2026-02-03,SPY,535.0,538.0,534.5,537.5,1350000
2026-02-04,SPY,537.0,540.0,536.0,539.0,1400000
2026-02-05,SPY,539.0,542.0,538.0,541.5,1450000
2026-02-06,SPY,541.0,543.0,539.5,540.0,1300000
2026-02-09,SPY,540.5,544.0,540.0,543.0,1350000
2026-02-10,SPY,543.0,546.0,542.0,545.5,1400000`;

export function ExperimentRegistry() {
  const searchParams = useSearchParams();
  const expParam = searchParams.get('experiment');
  const runParam = searchParams.get('run');

  const [items, setItems] = useState<Experiment[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState('');
  const [lineage, setLineage] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [hypothesis, setHypothesis] = useState('');
  const [tags, setTags] = useState('');
  const [parentId, setParentId] = useState('');
  const [expNote, setExpNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [csv, setCsv] = useState('');
  const [strategy, setStrategy] = useState<'sma_cross' | 'zscore_reversion' | 'buy_and_hold' | 'equal_weight'>('sma_cross');
  const [fast, setFast] = useState(5);
  const [slow, setSlow] = useState(20);
  const [lookback, setLookback] = useState(20);
  const [entryZ, setEntryZ] = useState(2.0);
  const [allocation, setAllocation] = useState(0.95);
  const [rebalanceEvery, setRebalanceEvery] = useState(21);
  const [drift, setDrift] = useState(0.05);
  const [activeJob, setActiveJob] = useState<Job<BacktestReport> | null>(null);
  const [runId, setRunId] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [openRun, setOpenRun] = useState(runParam ?? '');
  const [myRunsOnly, setMyRunsOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Search, filter, and comparison state (M5) — initialized from URL query params
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') ?? '');
  const [strategyFilter, setStrategyFilter] = useState(searchParams.get('strategy') ?? '');
  const [minSharpe, setMinSharpe] = useState(searchParams.get('min_sharpe') ?? '');
  const [onlyProfitable, setOnlyProfitable] = useState(searchParams.get('profitable') === '1');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (searchQuery) url.searchParams.set('q', searchQuery);
      else url.searchParams.delete('q');
      if (strategyFilter) url.searchParams.set('strategy', strategyFilter);
      else url.searchParams.delete('strategy');
      if (minSharpe) url.searchParams.set('min_sharpe', minSharpe);
      else url.searchParams.delete('min_sharpe');
      if (onlyProfitable) url.searchParams.set('profitable', '1');
      else url.searchParams.delete('profitable');
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
  }, [searchQuery, strategyFilter, minSharpe, onlyProfitable]);

  const selectedExperiment = useMemo(() => items.find((item) => item.id === selected) ?? null, [items, selected]);
  const childExperiments = useMemo(
    () => (selected ? items.filter((item) => item.parent_id === selected) : []),
    [items, selected]
  );

  const forkExperiment = useCallback((exp: Experiment) => {
    setParentId(exp.id);
    setName(`${exp.name} (Fork)`);
    setHypothesis(exp.hypothesis ? `Derived from ${exp.name}: ` : '');
    setTags(exp.tags.join(', '));
    setMessage(`Ready to create a child experiment branched from "${exp.name}".`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const reproduceRun = useCallback(
    (r: Run) => {
      if (
        r.strategy === 'sma_cross' ||
        r.strategy === 'zscore_reversion' ||
        r.strategy === 'buy_and_hold' ||
        r.strategy === 'equal_weight'
      ) {
        setStrategy(r.strategy);
      }
      if (r.params?.fast !== undefined) setFast(r.params.fast);
      if (r.params?.slow !== undefined) setSlow(r.params.slow);
      if (r.params?.lookback !== undefined) setLookback(r.params.lookback);
      if (r.params?.entry_z !== undefined) setEntryZ(r.params.entry_z);
      if (r.params?.allocation !== undefined) setAllocation(r.params.allocation);
      if (r.params?.rebalance_every !== undefined) setRebalanceEvery(r.params.rebalance_every);
      if (r.params?.drift !== undefined) setDrift(r.params.drift);
      if (!csv) setCsv(SAMPLE_CSV);
      if (r.experiment_id && items.some((i) => i.id === r.experiment_id)) {
        setSelected(r.experiment_id);
      }
      setMessage(
        `Forked config from run ${r.id.slice(0, 8)} (${Object.entries(r.params ?? {})
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')}). Ready to reproduce.`
      );
      window.scrollTo({ top: 380, behavior: 'smooth' });
    },
    [csv, items]
  );

  const toggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 2) {
        return [prev[1], id];
      }
      return [...prev, id];
    });
  }, []);

  const filteredRuns = useMemo(() => {
    return runs.filter((r) => {
      if (strategyFilter && r.strategy !== strategyFilter) return false;
      if (onlyProfitable && (r.metrics?.total_return ?? 0) <= 0) return false;
      if (
        minSharpe &&
        Number.isFinite(parseFloat(minSharpe)) &&
        (r.metrics?.sharpe ?? -Infinity) < parseFloat(minSharpe)
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesId = r.id.toLowerCase().includes(q);
        const matchesStrat = r.strategy.toLowerCase().includes(q);
        const matchesDataset = (r.dataset_id || '').toLowerCase().includes(q);
        const matchesParams = Object.entries(r.params ?? {}).some(([k, v]) =>
          `${k}=${v}`.toLowerCase().includes(q)
        );
        const exp = items.find((i) => i.id === r.experiment_id);
        const matchesTags = (exp?.tags ?? []).some((t) => t.toLowerCase().includes(q));
        if (!matchesId && !matchesStrat && !matchesDataset && !matchesParams && !matchesTags) {
          return false;
        }
      }
      return true;
    });
  }, [runs, strategyFilter, onlyProfitable, minSharpe, searchQuery, items]);

  const compareRuns = useMemo(() => {
    return compareIds.map((id) => runs.find((r) => r.id === id)).filter((r): r is Run => Boolean(r));
  }, [compareIds, runs]);

  const selectExperiment = useCallback((expId: string) => {
    setSelected(expId);
    setOpenRun('');
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'registry');
      url.searchParams.set('experiment', expId);
      url.searchParams.delete('run');
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
  }, []);

  const selectRun = useCallback((rId: string) => {
    setOpenRun(rId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'registry');
      if (selected) url.searchParams.set('experiment', selected);
      url.searchParams.set('run', rId);
      window.history.replaceState(null, '', url.toString());
    } catch {
      /* ignore */
    }
  }, [selected]);

  const loadLineage = useCallback(async (experimentId: string) => {
    if (!experimentId) {
      setLineage([]);
      return;
    }
    try {
      const result = await request<{ items: string[] }>(`/api/v1/experiments/${encodeURIComponent(experimentId)}/lineage`);
      setLineage(result.items || [experimentId]);
    } catch {
      setLineage([experimentId]);
    }
  }, []);

  const loadExperiments = useCallback(async () => {
    const result = await request<{ items: Experiment[] }>('/api/v1/experiments');
    setItems(result.items);
    setSelected((current) => {
      if (expParam && result.items.some((item) => item.id === expParam)) {
        return expParam;
      }
      return current && result.items.some((item) => item.id === current) ? current : result.items[0]?.id ?? '';
    });
  }, [expParam]);

  const loadRuns = useCallback(async (experimentId: string, cursor?: string, forMyRuns = myRunsOnly) => {
    if (!forMyRuns && !experimentId) { setRuns([]); setNextCursor(null); return; }
    const query = new URLSearchParams({ limit: '25' });
    if (!forMyRuns && experimentId) query.set('experiment_id', experimentId);
    if (cursor) query.set('cursor', cursor);
    const endpoint = forMyRuns ? `/api/v1/me/runs?${query}` : `/api/v1/runs?${query}`;
    try {
      const result = await request<RunPage>(endpoint);
      setRuns((current) => (cursor ? [...current, ...result.items] : result.items));
      setNextCursor(result.next_cursor);
    } catch (cause) {
      if (!cursor) {
        setRuns([]);
        setNextCursor(null);
      }
      throw cause;
    }
  }, [myRunsOnly]);

  const hideRun = useCallback(async (rId: string) => {
    try {
      await request(`/api/v1/me/runs/${encodeURIComponent(rId)}/hide`, { method: 'POST' });
      setRuns((current) => current.filter((r) => r.id !== rId));
      if (openRun === rId) setOpenRun('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not hide run.');
    }
  }, [openRun]);

  const refresh = useCallback(async () => {
    setError('');
    try {
      await loadExperiments();
      if (myRunsOnly || selected) {
        await loadRuns(selected, undefined, myRunsOnly);
        if (selected) await loadLineage(selected);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the research registry.');
    }
  }, [loadExperiments, loadRuns, loadLineage, selected, myRunsOnly]);

  useEffect(() => {
    const id = requestAnimationFrame(() => { void refresh(); });
    return () => cancelAnimationFrame(id);
  }, [refresh]);

  // Deep-link to a specific run if provided in the URL query (?tab=registry&run=<id>)
  useEffect(() => {
    if (!runParam) return;
    (async () => {
      try {
        const runData = await request<{ id: string; experiment_id: string }>(`/api/v1/runs/${encodeURIComponent(runParam)}`);
        if (runData.experiment_id) {
          setSelected(runData.experiment_id);
          setOpenRun(runParam);
        }
      } catch {
        /* run not found or error */
      }
    })();
  }, [runParam]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (myRunsOnly || selected) {
        void loadRuns(selected, undefined, myRunsOnly).catch((cause) =>
          setError(cause instanceof Error ? cause.message : 'Could not load runs.')
        );
        if (selected) void loadLineage(selected);
      } else {
        setRuns([]);
        setNextCursor(null);
        setLineage([]);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [selected, myRunsOnly, loadRuns, loadLineage]);

  const createExperiment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const payload: Record<string, unknown> = {
        name,
        hypothesis,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      };
      if (parentId) payload.parent_id = parentId;
      const created = await request<{ id: string }>('/api/v1/experiments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setName(''); setHypothesis(''); setTags(''); setParentId('');
      await loadExperiments(); setSelected(created.id);
      setMessage(parentId ? 'Child experiment created with lineage.' : 'Root experiment created.');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not create experiment.');
    } finally { setBusy(false); }
  };

  const startBacktest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage(''); setActiveJob(null); setRunId('');
    try {
      const params =
        strategy === 'sma_cross'
          ? { fast, slow }
          : strategy === 'zscore_reversion'
            ? { lookback, entry_z: entryZ }
            : strategy === 'buy_and_hold'
              ? { allocation }
              : { rebalance_every: rebalanceEvery, drift };
      // Without a chosen experiment the run is recorded under the workspace's "Unsorted" one.
      const queued = await request<{ job: Job<BacktestReport>; run_id: string }>(
        selected ? `/api/v1/experiments/${encodeURIComponent(selected)}/runs` : '/api/v1/runs',
        {
          method: 'POST',
          body: JSON.stringify(
            strategy === 'sma_cross'
              ? { csv, strategy, fast, slow }
              : { csv, strategy, params }
          ),
          timeoutMs: 60_000,
        },
      );
      if (!selected) await loadExperiments();
      setActiveJob(queued.job); setRunId(queued.run_id);
      const finished = await waitForJob<BacktestReport>(queued.job.id, { timeoutMs: 30 * 60_000, onUpdate: setActiveJob });
      setActiveJob(finished);
      setMessage(finished.status === 'succeeded' ? `Backtest finished · run ${queued.run_id}` : finished.error ?? `Backtest ${finished.status}.`);
      await loadExperiments();
      await loadRuns(selected, undefined, myRunsOnly);
      if (finished.status === 'succeeded') setOpenRun(queued.run_id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The backtest could not be completed.');
      if (selected || myRunsOnly) await loadRuns(selected, undefined, myRunsOnly).catch(() => undefined);
    } finally { setBusy(false); }
  };

  const stopBacktest = async () => {
    if (!activeJob) return;
    setError('');
    try { setActiveJob(await cancelJob<BacktestReport>(activeJob.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not cancel the backtest.'); }
  };

  const addExperimentNote = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedExperiment || !expNote.trim()) return;
    setSavingNote(true);
    setError('');
    try {
      await request(`/api/v1/experiments/${encodeURIComponent(selectedExperiment.id)}/notes`, {
        method: 'POST',
        body: JSON.stringify({ text: expNote.trim() }),
      });
      setExpNote('');
      await loadExperiments();
      setMessage('Note added to experiment.');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not add experiment note.');
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 px-5 py-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <GitFork className="h-5 w-5 text-emerald-900 dark:text-emerald-400" />
            <h1 className="text-xl font-bold tracking-tight text-ink">Experiment Registry</h1>
            <span className="rounded-full bg-emerald-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-white dark:bg-emerald-700">
              Audit Log
            </span>
          </div>
          <p className="mt-1 text-sm text-ink/60">Track hypotheses and backtest runs across strategies and datasets with full artifact history.</p>
        </div>
        <button type="button" onClick={() => void refresh()} className="btn-secondary inline-flex items-center gap-2" aria-label="Refresh registry">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </header>

      {error && <div role="alert" className="flex gap-2 rounded-xl border border-loss/30 bg-loss/10 p-3 text-sm text-loss"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {message && <div role="status" className="flex gap-2 rounded-xl border border-profit/30 bg-profit/10 p-3 text-sm text-profit"><CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />{message}</div>}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section className="space-y-5">
          <form data-tour="registry-create" onSubmit={createExperiment} className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><Plus className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />New experiment</h2>
            <label className="mt-4 block text-xs font-medium text-ink/65">Name
              <input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} className="input mt-1 w-full" placeholder="Momentum baseline" />
            </label>
            <label className="mt-3 block text-xs font-medium text-ink/65">Hypothesis
              <textarea
                spellCheck={false} maxLength={10_000} value={hypothesis} onChange={(event) => setHypothesis(event.target.value)} className="input mt-1 min-h-20 w-full resize-y" placeholder="What do you expect to observe?" />
            </label>
            <label className="mt-3 block text-xs font-medium text-ink/65">Tags <span className="font-normal text-ink/40">comma separated</span>
              <input value={tags} onChange={(event) => setTags(event.target.value)} className="input mt-1 w-full" placeholder="daily, baseline" />
            </label>
            <label className="mt-3 block text-xs font-medium text-ink/65">
              Parent experiment (Lineage branch)
              <select
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
                className="input mt-1 w-full"
              >
                <option value="">None (Root experiment)</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} {item.id === selected ? '(Selected)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={busy} className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50 mt-4 inline-flex items-center gap-2"><Plus className="h-4 w-4" />Create experiment</button>
          </form>

          <div data-tour="registry-runs" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
            <h2 className="text-base font-semibold text-ink">Experiments <span className="font-mono text-xs text-ink/40">{items.length}</span></h2>
            <div className="mt-3 space-y-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectExperiment(item.id)}
                  aria-pressed={selected === item.id}
                  className={`w-full rounded-xl border p-3 text-left transition ${selected === item.id ? 'border-ink/[0.08] border-l-4 border-l-emerald-900 dark:border-l-emerald-500 bg-white dark:bg-zinc-900 shadow-xs' : 'border-ink/[0.08] bg-white dark:bg-zinc-900 hover:border-ink/20'}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{item.name}</span>
                    <span className="shrink-0 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-ink/55" title={`${item.succeeded_count} succeeded`}>{item.run_count} {item.run_count === 1 ? 'run' : 'runs'}</span>
                  </span>
                  <span className="mt-1 block line-clamp-2 text-xs text-ink/55">{item.hypothesis || 'No hypothesis added.'}</span>
                  <span className="mt-2.5 flex items-center justify-between gap-1">
                    <span className="flex flex-wrap gap-1">{item.tags.map((tag) => <span key={tag} className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-ink/55">{tag}</span>)}</span>
                    <span
                      onClick={(e) => { e.stopPropagation(); forkExperiment(item); }}
                      className="rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-800 px-2 py-0.5 text-[10.5px] font-medium text-ink transition hover:border-emerald-900/30 hover:text-emerald-900 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400 cursor-pointer"
                      title="Fork / branch a child experiment from this"
                    >
                      + Branch
                    </span>
                  </span>
                </button>
              ))}
              {!items.length && <p className="rounded-lg border border-dashed border-ink/15 p-4 text-sm text-ink/45">Create an experiment to start recording research.</p>}
            </div>

            {selectedExperiment && (
              <div className="mt-4 border-t border-ink/10 pt-4">
                <h3 className="text-xs font-semibold text-ink/70">
                  Experiment Notes <span className="font-mono text-[10px] text-ink/40">{selectedExperiment.notes.length}</span>
                </h3>
                {selectedExperiment.notes.length > 0 ? (
                  <ul className="mt-2 space-y-1.5">
                    {selectedExperiment.notes.map((text, idx) => (
                      <li key={idx} className="rounded-lg bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2 text-xs text-ink/75">{text}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-xs text-ink/45">No notes yet for {selectedExperiment.name}.</p>
                )}
                <form onSubmit={addExperimentNote} className="mt-2 flex gap-2">
                  <input
                    value={expNote}
                    onChange={(event) => setExpNote(event.target.value)}
                    maxLength={2000}
                    placeholder="Add a research note..."
                    className="input min-w-0 flex-1 text-xs"
                  />
                  <button
                    disabled={savingNote || !expNote.trim()}
                    className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-700 transition hover:opacity-90 disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              </div>
            )}
          </div>
        </section>

        <section className="space-y-5">
          {selectedExperiment && lineage.length > 0 && (
            <LineageTreeCard
              lineage={lineage}
              items={items}
              selected={selected}
              selectedExperiment={selectedExperiment}
              childExperiments={childExperiments}
              onSelect={selectExperiment}
              onFork={forkExperiment}
            />
          )}

          <RunBacktestForm
            selectedExperimentName={selectedExperiment?.name ?? null}
            csv={csv}
            onCsvChange={setCsv}
            sampleCsv={SAMPLE_CSV}
            onCsvMessage={setMessage}
            strategy={strategy}
            onStrategyChange={setStrategy}
            fast={fast}
            onFastChange={setFast}
            slow={slow}
            onSlowChange={setSlow}
            lookback={lookback}
            onLookbackChange={setLookback}
            entryZ={entryZ}
            onEntryZChange={setEntryZ}
            allocation={allocation}
            onAllocationChange={setAllocation}
            rebalanceEvery={rebalanceEvery}
            onRebalanceEveryChange={setRebalanceEvery}
            drift={drift}
            onDriftChange={setDrift}
            busy={busy}
            activeJob={activeJob}
            runId={runId}
            onSubmit={startBacktest}
            onCancel={() => void stopBacktest()}
          />
        </section>
      </div>

      <RunsTable
        myRunsOnly={myRunsOnly}
        onToggleMyRuns={() => setMyRunsOnly((prev) => !prev)}
        hasExperiment={Boolean(selectedExperiment)}
        runs={runs}
        filteredRuns={filteredRuns}
        openRun={openRun}
        onSelectRun={selectRun}
        compareIds={compareIds}
        onToggleCompare={toggleCompare}
        onOpenCompare={() => setShowCompareModal(true)}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        strategyFilter={strategyFilter}
        onStrategyFilterChange={setStrategyFilter}
        minSharpe={minSharpe}
        onMinSharpeChange={setMinSharpe}
        onlyProfitable={onlyProfitable}
        onOnlyProfitableChange={setOnlyProfitable}
        onReproduceRun={reproduceRun}
        onHideRun={(id) => void hideRun(id)}
        nextCursor={nextCursor}
        onLoadMore={() => void loadRuns(selected, nextCursor ?? undefined, myRunsOnly).catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load more runs.'))}
      />

          {openRun && (
            <RunDetail
              runId={openRun}
              experimentName={selectedExperiment?.name ?? 'Unsorted'}
              onClose={() => selectRun('')}
              onChanged={() => { if (selected || myRunsOnly) void loadRuns(selected, undefined, myRunsOnly).catch(() => undefined); }}
            />
          )}

          {/* Side-by-Side Run Comparison Modal (M5) */}
          {showCompareModal && compareRuns.length === 2 && (
            <RunComparisonModal
              compareRuns={compareRuns}
              onClose={() => setShowCompareModal(false)}
              onReproduce={reproduceRun}
            />
          )}
    </div>
  );
}
