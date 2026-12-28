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
import { LiveMarketRangePicker } from './LiveMarketRangePicker';
import { ApiError, request } from '@/lib/api';
import { cancelJob, waitForJob, type Job } from '@/lib/jobs';

type Experiment = {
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

  // Search, filter, and comparison state (M5)
  const [searchQuery, setSearchQuery] = useState('');
  const [strategyFilter, setStrategyFilter] = useState('');
  const [minSharpe, setMinSharpe] = useState('');
  const [onlyProfitable, setOnlyProfitable] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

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
          </div>
        </section>

        <section className="space-y-5">
          {selectedExperiment && lineage.length > 0 && (
            <div className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 text-xs shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <GitFork className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" /> Lineage Tree
                </span>
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-ink/50">
                    {lineage.length === 1 ? 'Root node' : `${lineage.length} generations`}
                  </span>
                  <button
                    type="button"
                    onClick={() => forkExperiment(selectedExperiment)}
                    className="inline-flex items-center gap-1 rounded-lg border border-ink/[0.12] bg-white dark:bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-emerald-900/30 hover:text-emerald-900 dark:hover:border-emerald-500/40 dark:hover:text-emerald-400"
                    title="Branch a new child experiment from the current one"
                  >
                    <Plus className="h-3 w-3" /> Fork / Branch
                  </button>
                </div>
              </div>

              {/* Ancestor generation pipeline */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {lineage.map((id, idx) => {
                  const item = items.find((e) => e.id === id);
                  const label = item ? item.name : id.slice(0, 8);
                  const isCurrent = id === selected;
                  const isRoot = idx === 0;
                  const genNumber = idx + 1;
                  return (
                    <div key={id} className="flex items-center gap-2">
                      {idx > 0 && <span className="text-ink/30">→</span>}
                      {isCurrent ? (
                        <div
                          className="inline-flex items-center gap-2 rounded-xl border border-emerald-900/25 dark:border-emerald-500/30 bg-white dark:bg-zinc-900 px-3 py-1.5 font-medium text-ink shadow-xs"
                          title={`Current experiment: ${id}`}
                        >
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-900 dark:text-emerald-400">
                            Gen {genNumber}
                          </span>
                          <span className="font-semibold text-ink">{label}</span>
                          <span className="text-ink/25">·</span>
                          <span className="text-[11px] text-ink/55">
                            {item?.run_count ?? 0} {(item?.run_count ?? 0) === 1 ? 'run' : 'runs'}
                          </span>
                          <span className="rounded-full bg-emerald-900 px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">
                            current
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => selectExperiment(id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1.5 text-ink/75 transition hover:border-ink/20 hover:bg-zinc-100 dark:bg-zinc-800 hover:text-ink"
                          title={`Navigate to ancestor: ${id}`}
                        >
                          <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 font-mono text-[9px] text-ink/45">
                            {isRoot ? 'Root' : `Gen ${genNumber}`}
                          </span>
                          <span>{label}</span>
                          <span className="font-mono text-[9.5px] text-ink/40">
                            ({item?.run_count ?? 0})
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Child branch derivations if any exist */}
              {childExperiments.length > 0 && (
                <div className="mt-3 pt-3 border-t border-ink/10">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink/45">
                    <span className="text-emerald-900 dark:text-emerald-400">↳</span> Child branches ({childExperiments.length})
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {childExperiments.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => selectExperiment(child.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-ink/[0.08] bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1 text-ink/75 transition hover:border-emerald-900/30 dark:hover:border-emerald-500/30 hover:bg-emerald-50 dark:bg-emerald-950/40 hover:text-emerald-900 dark:hover:text-emerald-400"
                        title={`Navigate to child branch: ${child.name}`}
                      >
                        <span className="font-medium">{child.name}</span>
                        <span className="font-mono text-[9.5px] text-ink/40">
                          ({child.run_count} {child.run_count === 1 ? 'run' : 'runs'})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div data-tour="registry-runs" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><Beaker className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />Run strategy backtest</h2>
            <p className="mt-1 text-xs text-ink/50">{selectedExperiment ? `Recorded under ${selectedExperiment.name}.` : 'No experiment selected: the run goes to Unsorted.'} Load live market bars by year range or paste OHLCV CSV, up to 10 MB.</p>
            <form onSubmit={startBacktest} className="mt-4 space-y-3">
              <LiveMarketRangePicker
                compact
                defaultSymbol="SPY"
                onCsvLoaded={(loadedCsv, meta) => {
                  setCsv(loadedCsv);
                  setMessage(`Loaded ${meta.rows} live bars for ${meta.symbol} (${meta.fromYear}–${meta.toYear}) into Dataset CSV.`);
                }}
              />
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-ink/65">Dataset CSV</label>
                  <button
                    type="button"
                    onClick={() => setCsv(SAMPLE_CSV)}
                    className="font-mono text-[11px] font-medium text-emerald-900 dark:text-emerald-400 hover:underline"
                  >
                    + Load sample CSV (SPY daily)
                  </button>
                </div>
                <textarea
                spellCheck={false} required value={csv} onChange={(event) => setCsv(event.target.value)} className="input mt-1 min-h-44 w-full resize-y whitespace-pre overflow-x-auto font-mono text-xs" placeholder={'timestamp,symbol,open,high,low,close,volume\n2026-01-01,AAPL,100,102,99,101,100000'} />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink/65">Strategy
                  <select
                    value={strategy}
                    onChange={(event) => setStrategy(event.target.value as typeof strategy)}
                    className="input mt-1 w-full"
                  >
                    <option value="sma_cross">SMA Crossover (sma_cross)</option>
                    <option value="zscore_reversion">Z-Score Mean Reversion (zscore_reversion)</option>
                    <option value="buy_and_hold">Buy &amp; Hold Benchmark (buy_and_hold)</option>
                    <option value="equal_weight">Equal Weight Rebalance (equal_weight)</option>
                  </select>
                </label>
              </div>
              {strategy === 'sma_cross' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-ink/65">Fast SMA
                    <input type="number" min={1} max={999} value={fast} onChange={(event) => setFast(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                  <label className="text-xs font-medium text-ink/65">Slow SMA
                    <input type="number" min={2} max={1000} value={slow} onChange={(event) => setSlow(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                </div>
              )}
              {strategy === 'zscore_reversion' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-ink/65">Lookback Bars
                    <input type="number" min={3} max={5000} value={lookback} onChange={(event) => setLookback(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                  <label className="text-xs font-medium text-ink/65">Entry Z-Score
                    <input type="number" step="0.1" min={0.1} max={10} value={entryZ} onChange={(event) => setEntryZ(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                </div>
              )}
              {strategy === 'buy_and_hold' && (
                <div className="grid grid-cols-1 gap-3">
                  <label className="text-xs font-medium text-ink/65">Cash Allocation (0.01–1.0)
                    <input type="number" step="0.05" min={0.01} max={1} value={allocation} onChange={(event) => setAllocation(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                </div>
              )}
              {strategy === 'equal_weight' && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-ink/65">Rebalance Every (Bars)
                    <input type="number" min={0} max={10000} value={rebalanceEvery} onChange={(event) => setRebalanceEvery(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                  <label className="text-xs font-medium text-ink/65">Drift Threshold
                    <input type="number" step="0.01" min={0} max={1} value={drift} onChange={(event) => setDrift(Number(event.target.value))} className="input mt-1 w-full" />
                  </label>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button disabled={busy} className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-700 shadow-sm transition hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2">
                  {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />}
                  {busy ? 'Backtest running' : 'Queue backtest'}
                </button>
                {activeJob && !['succeeded', 'failed', 'cancelled'].includes(activeJob.status) && <button type="button" onClick={() => void stopBacktest()} className="btn-secondary inline-flex items-center gap-2"><Square className="h-3.5 w-3.5" />Cancel</button>}
                {activeJob && <span className="font-mono text-xs text-ink/50">{activeJob.status} · {Math.round(activeJob.progress * 100)}%{runId ? ` · ${runId.slice(0, 8)}` : ''}</span>}
              </div>
            </form>
          </div>
        </section>
      </div>

          <div data-tour="registry-runs" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-ink">
                  {myRunsOnly ? 'My runs' : 'Runs'}{' '}
                  {(myRunsOnly || selectedExperiment) && (
                    <span className="font-mono text-xs text-ink/40">· {filteredRuns.length} of {runs.length}</span>
                  )}
                </h2>
                {compareIds.length > 0 && (
                  <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 font-mono text-[11px] text-emerald-900 dark:text-emerald-400 font-semibold">
                    {compareIds.length}/2 selected
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {compareIds.length === 2 && (
                  <button
                    type="button"
                    onClick={() => setShowCompareModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1 text-xs font-semibold text-white dark:bg-emerald-700 shadow-sm hover:brightness-110 transition active:scale-95"
                  >
                    <Columns className="h-3.5 w-3.5" /> Compare 2 Runs
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMyRunsOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    myRunsOnly
                      ? 'border-emerald-900/40 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-400'
                      : 'border-ink/10 bg-zinc-50 dark:bg-zinc-800/60 text-ink/70 hover:bg-zinc-100 dark:bg-zinc-800'
                  }`}
                  aria-pressed={myRunsOnly}
                >
                  {myRunsOnly ? 'Show all runs' : 'My runs'}
                </button>
              </div>
            </div>

            {/* Search & Filter Bar */}
            <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 bg-white/60 p-2.5 dark:bg-black/20">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink/40" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by strategy, dataset, params (fast=10), tags..."
                  className="w-full rounded-lg border border-ink/10 bg-transparent pl-8 pr-7 py-1 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-900/40 dark:focus:border-emerald-500/40 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-2 text-ink/40 hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                value={strategyFilter}
                onChange={(e) => setStrategyFilter(e.target.value)}
                className="rounded-lg border border-ink/10 bg-transparent px-2.5 py-1 text-xs text-ink/80 focus:border-emerald-900/40 dark:focus:border-emerald-500/40 focus:outline-none"
              >
                <option value="">All Strategies</option>
                {Array.from(new Set(runs.map((r) => r.strategy))).filter(Boolean).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <input
                type="number"
                step="0.1"
                value={minSharpe}
                onChange={(e) => setMinSharpe(e.target.value)}
                placeholder="Min Sharpe"
                className="w-28 rounded-lg border border-ink/10 bg-transparent px-2.5 py-1 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-900/40 dark:focus:border-emerald-500/40 focus:outline-none"
              />

              <label className="flex shrink-0 whitespace-nowrap items-center gap-1.5 text-xs text-ink/70 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyProfitable}
                  onChange={(e) => setOnlyProfitable(e.target.checked)}
                  className="rounded border-ink/20 accent-emerald-700"
                />
                Profitable only
              </label>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="border-b border-ink/10 text-ink/45"><tr>
                  <th className="py-2 pl-2 pr-2 w-8 text-center">
                    <span className="sr-only">Compare</span>
                  </th>
                  <th className="py-2 pr-3 font-medium">Status / ID</th>
                  <th className="py-2 pr-3 font-medium">Strategy</th>
                  <th className="py-2 pr-3 font-medium">Parameters</th>
                  <th className="py-2 pr-3 font-medium">Dataset</th>
                  <th className="py-2 pr-3 font-medium"><MetricLabel metric="sharpe_ratio">Sharpe</MetricLabel></th>
                  <th className="py-2 pr-3 font-medium"><MetricLabel metric="total_return">Return</MetricLabel></th>
                  <th className="py-2 pr-3 font-medium"><MetricLabel metric="max_drawdown">Drawdown</MetricLabel></th>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 text-right font-medium pr-2">Action</th>
                </tr></thead>
                <tbody className="divide-y divide-ink/[0.06]">
                  {filteredRuns.map((run) => {
                    const done = run.status === 'succeeded';
                    const isComparing = compareIds.includes(run.id);
                    return (
                      <tr key={run.id} onClick={() => selectRun(run.id)} aria-selected={openRun === run.id}
                        className={`cursor-pointer transition hover:bg-zinc-50 dark:bg-zinc-800/60 ${openRun === run.id ? 'bg-emerald-50 dark:bg-emerald-950/40' : ''}`}>
                        <td className="py-3 pl-2 pr-2 text-center" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isComparing}
                            onChange={() => toggleCompare(run.id)}
                            title="Select run for side-by-side comparison (up to 2)"
                            className="rounded border-ink/20 accent-emerald-700 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 pr-3">
                          <button type="button" onClick={(event) => { event.stopPropagation(); selectRun(run.id); }} className="text-left">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                run.status === 'succeeded'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                  : run.status === 'failed'
                                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                    : 'bg-ink/[0.08] text-ink/75'
                              }`}
                            >
                              {run.status}
                            </span>
                            <span className="mt-0.5 block whitespace-nowrap font-mono text-[10px] text-ink/40">{run.id.slice(0, 12)}</span>
                          </button>
                        </td>
                        <td className="py-3 pr-3 text-ink/70">{run.strategy}</td>
                        <td className="py-3 pr-3 font-mono text-ink/70">{Object.entries(run.params ?? {}).map(([k, v]) => `${k}=${v}`).join(' ')}</td>
                        <td className="py-3 pr-3 font-mono text-ink/50" title={run.dataset_id}>{run.dataset_id ? run.dataset_id.slice(0, 10) : '—'}</td>
                        <td className="py-3 pr-3 font-mono text-ink whitespace-nowrap">
                          {done && Number.isFinite(run.metrics?.sharpe) ? run.metrics.sharpe.toFixed(3) : '—'}
                          {done && Number.isFinite(run.metrics?.sharpe) && run.n_obs != null && run.n_obs > 0 && run.n_obs < 60 && (
                            <span
                              title={`Small sample size (${run.n_obs} returns) — Sharpe ratio may be noisy`}
                              className="ml-1.5 rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5 text-[9px] text-ink/55"
                            >
                              n={run.n_obs}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono text-ink">{done && Number.isFinite(run.metrics?.total_return) ? pct(run.metrics.total_return) : '—'}</td>
                        <td className="py-3 pr-3 font-mono text-ink">{done && Number.isFinite(run.metrics?.max_drawdown) ? pct(run.metrics.max_drawdown) : '—'}</td>
                        <td className="py-3 pr-3 font-mono text-ink/50 whitespace-nowrap">{new Date(run.recorded_ts / 1e6).toISOString().slice(0, 10)}</td>
                        <td className="py-3 text-right pr-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                reproduceRun(run);
                              }}
                              className="rounded border border-emerald-900/30 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-400 transition hover:bg-emerald-900/15 dark:hover:bg-emerald-500/20"
                              title="Fork parameters and reproduce run"
                            >
                              Fork &amp; Run
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void hideRun(run.id);
                              }}
                              className="rounded border border-ink/10 px-2 py-0.5 text-[11px] text-ink/60 hover:bg-ink/[0.05] hover:text-ink transition"
                              title="Hide run"
                            >
                              Hide
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!filteredRuns.length && (
              <p className="py-6 text-center text-sm text-ink/45">
                {runs.length > 0
                  ? 'No runs match the current search / filter criteria.'
                  : myRunsOnly
                  ? 'No runs recorded by you yet.'
                  : selected
                  ? 'No backtest runs recorded for this experiment yet.'
                  : 'No runs recorded in this workspace yet. Select an experiment to view its runs.'}
              </p>
            )}
            {nextCursor && (
              <button type="button" onClick={() => void loadRuns(selected, nextCursor, myRunsOnly).catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load more runs.'))}
                className="btn-secondary mt-3 w-full text-xs">Load more runs</button>
            )}
          </div>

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
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
              <div className="w-full max-w-3xl rounded-2xl border border-ink/15 bg-white p-6 shadow-2xl dark:bg-zinc-900">
                <div className="flex items-center justify-between border-b border-ink/10 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-ink">Side-by-Side Run Comparison</h3>
                    <p className="text-xs text-ink/55">Comparing two backtest runs across parameters and key risk-adjusted metrics.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCompareModal(false)}
                    className="rounded-lg p-1.5 text-ink/40 hover:bg-zinc-100 dark:bg-zinc-800 hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-4">
                  {compareRuns.map((r, idx) => {
                    const other = compareRuns[1 - idx];
                    const higherSharpe = (r.metrics?.sharpe ?? -Infinity) > (other.metrics?.sharpe ?? -Infinity);
                    const higherReturn = (r.metrics?.total_return ?? -Infinity) > (other.metrics?.total_return ?? -Infinity);
                    const lowerDD = (r.metrics?.max_drawdown ?? Infinity) < (other.metrics?.max_drawdown ?? Infinity);
                    return (
                      <div key={r.id} className="rounded-xl border border-ink/10 bg-ink/[0.02] p-4 text-xs space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">Run {idx + 1}</span>
                          <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-ink/60">{r.id.slice(0, 12)}</span>
                        </div>

                        <div className="space-y-1.5 border-t border-ink/10 pt-2 font-mono text-[11px]">
                          <div className="flex justify-between text-ink/70">
                            <span>Strategy:</span>
                            <span className="font-semibold text-ink">{r.strategy}</span>
                          </div>
                          <div className="flex justify-between text-ink/70">
                            <span>Dataset:</span>
                            <span className="truncate max-w-[140px]" title={r.dataset_id}>{r.dataset_id ? r.dataset_id.slice(0, 10) : '—'}</span>
                          </div>
                          <div className="flex justify-between text-ink/70">
                            <span>Recorded:</span>
                            <span>{new Date(r.recorded_ts / 1e6).toISOString().slice(0, 10)}</span>
                          </div>
                        </div>

                        <div className="border-t border-ink/10 pt-2">
                          <div className="font-semibold text-ink/60 uppercase tracking-wider text-[10px] mb-1">Parameters</div>
                          <div className="space-y-1 font-mono text-[11px]">
                            {Object.entries(r.params ?? {}).map(([k, v]) => (
                              <div key={k} className="flex justify-between">
                                <span className="text-ink/60">{k}:</span>
                                <span className="font-semibold text-ink">{v}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="border-t border-ink/10 pt-2 space-y-1.5 font-mono">
                          <div className="font-semibold text-ink/60 uppercase tracking-wider text-[10px] mb-1">Performance</div>
                          <div className={`flex justify-between p-1.5 rounded ${higherSharpe ? 'bg-emerald-500/10 font-bold text-emerald-600 dark:text-emerald-400' : 'text-ink/70'}`}>
                            <span>Sharpe:</span>
                            <span>{Number.isFinite(r.metrics?.sharpe) ? r.metrics.sharpe.toFixed(3) : '—'} {higherSharpe && '★'}</span>
                          </div>
                          <div className={`flex justify-between p-1.5 rounded ${higherReturn ? 'bg-emerald-500/10 font-bold text-emerald-600 dark:text-emerald-400' : 'text-ink/70'}`}>
                            <span>Total Return:</span>
                            <span>{Number.isFinite(r.metrics?.total_return) ? pct(r.metrics.total_return) : '—'} {higherReturn && '★'}</span>
                          </div>
                          <div className={`flex justify-between p-1.5 rounded ${lowerDD ? 'bg-emerald-500/10 font-bold text-emerald-600 dark:text-emerald-400' : 'text-ink/70'}`}>
                            <span>Max Drawdown:</span>
                            <span>{Number.isFinite(r.metrics?.max_drawdown) ? pct(r.metrics.max_drawdown) : '—'} {lowerDD && '★'}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setShowCompareModal(false);
                            reproduceRun(r);
                          }}
                          className="w-full mt-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-900/15 dark:hover:bg-emerald-500/20 text-emerald-900 dark:text-emerald-400 font-semibold py-1.5 text-xs transition"
                        >
                          Fork &amp; Reproduce Run {idx + 1}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowCompareModal(false)}
                    className="rounded-lg border border-ink/15 px-4 py-1.5 text-xs font-medium text-ink/70 hover:bg-zinc-100 dark:bg-zinc-800"
                  >
                    Close Comparison
                  </button>
                </div>
              </div>
            </div>
          )}
    </div>
  );
}
