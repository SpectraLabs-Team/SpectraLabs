'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkCheck, Check, ChevronDown, ChevronUp, Copy, Database, ExternalLink, FileSpreadsheet, Layers, Pencil, Play, Plus, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { RiskDisclaimerBanner } from '@/components/ui/RiskDisclaimerBanner';
import {
  createBacktest,
  defaultParams,
  fieldErrors,
  getStrategy,
  getStrategyVersion,
  listStrategies,
  MAX_STRATEGIES,
  type Backtest,
  type Catalog,
  type CreateBacktest,
  type DatasetVersion,
  type ParamValues,
  type SavedStrategy,
  type StoredRequest,
  type StrategyDetail,
  type StrategyVersion,
  type UserConfig,
} from '@/lib/backtests';
import { Badge, ErrorNote, GlassCard, Segmented, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';
import { cn } from '@/lib/utils';
import { loadAllSampleDatasets, loadSampleDataset, SAMPLE_DATASETS, sampleInfo, type SampleKind, type SamplePhase } from '@/lib/sampleData';
import { ConfigFields, Field, NumberInput, ParamFields } from './Fields';
import { int } from './format';
import { SaveVersion } from './SaveVersion';
import { LiveMarketRangePicker } from '../LiveMarketRangePicker';
import { useSubscriptionTier } from '@/lib/useSubscriptionTier';

function getDailyRunsKey() {
  return `spectra_daily_runs_${new Date().toISOString().slice(0, 10)}`;
}

function getDailyRuns(): number {
  try {
    const raw = localStorage.getItem(getDailyRunsKey());
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

function recordDailyRun(): number {
  try {
    const next = getDailyRuns() + 1;
    localStorage.setItem(getDailyRunsKey(), next.toString());
    return next;
  } catch {
    return 1;
  }
}

const SAMPLE_OHLCV_CSV = `timestamp,open,high,low,close,volume
2024-01-02T09:30:00Z,185.20,186.40,184.80,185.90,1250000
2024-01-02T10:30:00Z,185.90,187.10,185.50,186.75,980000
2024-01-02T11:30:00Z,186.75,188.00,186.50,187.60,850000
2024-01-02T12:30:00Z,187.60,188.20,187.10,187.40,620000
2024-01-02T13:30:00Z,187.40,188.50,187.20,188.10,710000
2024-01-02T14:30:00Z,188.10,189.30,188.00,189.05,1100000
2024-01-02T15:30:00Z,189.05,189.80,188.70,189.50,1950000`;

/** Option values in the strategy picker: a built-in's name, or `saved:<strategy id>`. */
const SAVED = 'saved:';

type Slot = { key: number; strategy: string; params: ParamValues; weightPct: number };

/** A request to load into the form ("edit and run again"); `nonce` makes the same one load twice. */
export type Prefill = { request: StoredRequest; nonce: number };

let nextKey = 1;

function slotFor(catalog: Catalog, name: string, weightPct: number, params?: ParamValues): Slot {
  const s = catalog.strategies.find((x) => x.name === name) ?? catalog.strategies[0];
  return { key: nextKey++, strategy: s.name, params: { ...defaultParams(s), ...(params ?? {}) }, weightPct };
}

/** Rounds away float noise from weights entered as percentages (33.3 → 0.333). */
const toWeight = (pct: number) => Math.round(pct * 1e6) / 1e8;

export function BacktestForm({ catalog, datasets, canRun, onCreated, prefill, onDatasetsChanged }: { catalog: Catalog; datasets: DatasetVersion[]; canRun: boolean; onCreated: (b: Backtest) => void; prefill?: Prefill | null; onDatasetsChanged?: () => void }) {
  const { tier: currentTier, limits } = useSubscriptionTier();
  const [dailyRunsUsed, setDailyRunsUsed] = useState(0);

  useEffect(() => {
    setDailyRunsUsed(getDailyRuns());
  }, []);

  const dailyLimit = limits.dailyBacktests;
  const isQuotaExceeded = dailyLimit !== Infinity && dailyRunsUsed >= dailyLimit;

  const { success, error: toastError } = useToast();
  const [sampleBusy, setSampleBusy] = useState<string | null>(null);
  const [sampleKind, setSampleKind] = useState<SampleKind | 'all'>('all');

  const existingDatasetNames = useMemo(() => new Set(datasets.map((d) => d.dataset_name)), [datasets]);
  const missingSamples = useMemo(() => SAMPLE_DATASETS.filter((s) => !existingDatasetNames.has(s.name)), [existingDatasetNames]);

  const loadSample = async () => {
    if (sampleKind === 'all') {
      setSampleBusy('Loading 3 sample datasets…');
      try {
        const res = await loadAllSampleDatasets((p) => {
          setSampleBusy(`Uploading sample ${p.current}/${p.total} (${p.kind})…`);
        });
        if (res.succeeded.length > 0) {
          success(
            'Sample datasets loaded',
            `Loaded ${res.succeeded.length} sample dataset${res.succeeded.length > 1 ? 's' : ''} (Uptrend, Crash & recovery, Sideways range). Pick one and run your backtest.`,
          );
          onDatasetsChanged?.();
        } else {
          toastError('Sample data was not loaded', 'The ingest did not finish. Try again, or upload a CSV in Data Lab.');
        }
      } catch (e) {
        toastError('Sample data was not loaded', e instanceof ApiError && e.status === 403 ? 'Adding data needs the editor role in this workspace.' : e instanceof Error ? e.message : 'Unknown error.');
      } finally {
        setSampleBusy(null);
      }
      return;
    }

    const info = sampleInfo(sampleKind);
    setSampleBusy('Uploading sample…');
    try {
      const job = await loadSampleDataset((phase) => setSampleBusy(phase === 'upload' ? 'Uploading sample…' : 'Checking and storing…'), undefined, sampleKind);
      if (job?.status === 'succeeded') {
        success('Sample data loaded', `${info.name}: three made-up symbols, two years of daily bars. Pick it as the dataset and run a backtest.`);
        onDatasetsChanged?.();
      } else {
        toastError('Sample data was not loaded', job?.error ?? 'The ingest did not finish. Try again, or upload a CSV in Data Lab.');
      }
    } catch (e) {
      toastError('Sample data was not loaded', e instanceof ApiError && e.status === 403 ? 'Adding data needs the editor role in this workspace.' : e instanceof Error ? e.message : 'Unknown error.');
    } finally {
      setSampleBusy(null);
    }
  };

  const loadMissingSamples = async () => {
    if (!missingSamples.length) return;
    setSampleBusy(`Loading ${missingSamples.length} sample dataset${missingSamples.length > 1 ? 's' : ''}…`);
    try {
      const res = await loadAllSampleDatasets(
        (p) => setSampleBusy(`Uploading sample ${p.current}/${p.total} (${p.kind})…`),
        undefined,
        missingSamples.map((s) => s.kind),
      );
      if (res.succeeded.length > 0) {
        success('Sample datasets loaded', `Loaded ${res.succeeded.length} sample dataset${res.succeeded.length > 1 ? 's' : ''}.`);
        onDatasetsChanged?.();
      } else {
        toastError('Sample data was not loaded', 'The ingest did not finish.');
      }
    } catch (e) {
      toastError('Sample data was not loaded', e instanceof ApiError && e.status === 403 ? 'Adding data needs the editor role in this workspace.' : e instanceof Error ? e.message : 'Unknown error.');
    } finally {
      setSampleBusy(null);
    }
  };
  const first = catalog.strategies[0]?.name ?? '';
  const [datasetId, setDatasetId] = useState(datasets[0]?.id ?? '');
  const [mode, setMode] = useState<'single' | 'multi'>('single');
  const [strategy, setStrategy] = useState(first);
  const [params, setParams] = useState<ParamValues>(() => {
    const s = catalog.strategies.find((x) => x.name === first);
    return s ? defaultParams(s) : {};
  });
  const [slots, setSlots] = useState<Slot[]>(() =>
    catalog.strategies.length > 1
      ? [slotFor(catalog, catalog.strategies[0].name, 50), slotFor(catalog, catalog.strategies[1].name, 50)]
      : [slotFor(catalog, first, 100)],
  );
  const [openSlot, setOpenSlot] = useState<number | null>(null);
  const [preset, setPreset] = useState(catalog.presets[0]?.name ?? 'default');
  const [overrides, setOverrides] = useState<UserConfig>({});
  const [showConfig, setShowConfig] = useState(false);
  const [baseCurrency, setBaseCurrency] = useState('');
  const [fxCurrency, setFxCurrency] = useState('');
  const [fxRate, setFxRate] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Saved strategies (M2a): the picked one, its versions, and the version to run.
  const [saved, setSaved] = useState<SavedStrategy[]>([]);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StrategyDetail | null>(null);
  const [versionId, setVersionId] = useState('');
  const wantedVersion = useRef<string | null>(null);
  const [detailNonce, setDetailNonce] = useState(0);
  // What the last save did ("Saved as … v2" or "Already saved as … v1"), shown with the picked version.
  const [savedNote, setSavedNote] = useState('');

  const loadSaved = useCallback(() => {
    listStrategies()
      .then(setSaved)
      .catch(() => setSaved([])); // an engine without M2a, or no database: built-ins still work
  }, []);
  useEffect(loadSaved, [loadSaved]);

  // The picked saved strategy's versions, newest first; keep a requested version, else the latest.
  useEffect(() => {
    if (!savedId) {
      setDetail(null);
      setVersionId('');
      return;
    }
    let live = true;
    getStrategy(savedId)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        const want = wantedVersion.current;
        wantedVersion.current = null;
        setVersionId(want && d.versions.some((v) => v.id === want) ? want : d.versions[0]?.id ?? '');
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not load the saved strategy.'));
    return () => {
      live = false;
    };
  }, [savedId, detailNonce]);

  const pickVersion = (v: StrategyVersion) => {
    // Always (re)load the strategy: it may be picked already, and it may have a new version.
    wantedVersion.current = v.id;
    setMode('single');
    setSavedId(v.strategy_id);
    setDetailNonce((n) => n + 1);
    setErrors({});
  };

  // Keep the dataset choice valid as the list loads or changes.
  useEffect(() => {
    if (!datasets.some((d) => d.id === datasetId)) setDatasetId(datasets[0]?.id ?? '');
  }, [datasets, datasetId]);

  // "Edit and run again": load a stored request.
  useEffect(() => {
    if (!prefill) return;
    const r = prefill.request;
    if (r.dataset_version_id && datasets.some((d) => d.id === r.dataset_version_id)) setDatasetId(r.dataset_version_id);
    setSavedId(null);
    setSavedNote('');
    if (r.strategy_version_id) {
      // Started from a saved version: pick that version again (it may have been run from another tab).
      getStrategyVersion(r.strategy_version_id)
        .then(pickVersion)
        .catch(() => setError('The saved strategy version of that run is no longer available; loaded its parameters instead.'));
    }
    if (r.strategies?.length) {
      setMode('multi');
      setSlots(r.strategies.map((s) => slotFor(catalog, s.strategy, Math.round(s.weight * 1e6) / 1e4, s.params)));
    } else if (r.strategy) {
      const s = catalog.strategies.find((x) => x.name === r.strategy);
      if (s) {
        setMode('single');
        setStrategy(s.name);
        setParams({ ...defaultParams(s), ...(r.params ?? {}) });
      }
    }
    const { preset: p, ...rest } = r.config ?? {};
    const name = typeof p === 'string' && catalog.presets.some((x) => x.name === p) ? p : catalog.presets[0]?.name ?? 'default';
    setPreset(name);
    const base = catalog.presets.find((x) => x.name === name)?.config ?? {};
    setOverrides(Object.fromEntries(Object.entries(rest).filter(([k, v]) => base[k] !== v)));
    setErrors({});
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only for a new prefill
  }, [prefill?.nonce]);

  const base = catalog.presets.find((p) => p.name === preset)?.config ?? {};
  const version = detail?.versions.find((v) => v.id === versionId) ?? null;
  const usingSaved = mode === 'single' && savedId !== null;
  const shownStrategy = usingSaved && version ? version.builtin : strategy;
  const current = catalog.strategies.find((s) => s.name === shownStrategy);
  const stale = usingSaved && version !== null && !version.current;
  const totalPct = slots.reduce((a, s) => a + (Number.isFinite(s.weightPct) ? s.weightPct : 0), 0);
  const overAllocated = toWeight(totalPct) > 1 + 1e-9;
  const dataset = datasets.find((d) => d.id === datasetId);
  const changed = Object.keys(overrides).length;
  const configErrors = Object.keys(errors).filter((k) => k.startsWith('config.')).length;

  const updateSlot = (key: number, patch: Partial<Slot>) => setSlots((ss) => ss.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  const body = useMemo((): CreateBacktest | null => {
    if (!datasetId) return null;
    const config: UserConfig = { preset, ...overrides };
    const parsedFx = Number(fxRate);
    const fxOverrides =
      fxCurrency.trim().length === 3 && Number.isFinite(parsedFx) && parsedFx > 0
        ? { [fxCurrency.trim().toUpperCase()]: [{ ts_ns: 0, rate: parsedFx }] }
        : undefined;
    const currencyFields = {
      ...(baseCurrency ? { base_currency: baseCurrency } : {}),
      ...(fxOverrides ? { fx_rates: fxOverrides } : {}),
    };
    if (mode === 'single' && savedId) return version ? { dataset_version_id: datasetId, strategy_version_id: version.id, config, ...currencyFields } : null;
    if (mode === 'single') return { dataset_version_id: datasetId, strategy, params, config, ...currencyFields };
    return {
      dataset_version_id: datasetId,
      strategies: slots.map((s) => ({ strategy: s.strategy, params: s.params, weight: toWeight(s.weightPct) })),
      config,
      ...currencyFields,
    };
  }, [datasetId, mode, savedId, version, strategy, params, slots, preset, overrides, baseCurrency, fxCurrency, fxRate]);

  const submit = async () => {
    if (!body) return;
    if (isQuotaExceeded) {
      setError(`Daily simulation limit reached (${dailyRunsUsed}/${dailyLimit} runs). Upgrade to Plus (50/day) or Pro (Unlimited) to continue.`);
      return;
    }
    setBusy(true);
    setErrors({});
    setError('');
    try {
      const res = await createBacktest(body);
      const nextCount = recordDailyRun();
      setDailyRunsUsed(nextCount);
      onCreated(res);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const f = fieldErrors(e.message);
        setErrors(f);
        if (Object.keys(f).some((k) => k.startsWith('config.'))) setShowConfig(true);
        const shown = (k: string) => k.startsWith('config.') || /^params\./.test(k) || /^strategies\[\d+\]\.(params\.|weight|strategy)/.test(k);
        const rest = Object.entries(f).filter(([k]) => !shown(k));
        setError(rest.length ? rest.map(([k, m]) => (k ? `${k}: ${m}` : m)).join(' · ') : 'Some fields need fixing; see the messages next to them.');
        const bad = Object.keys(f).map((k) => /^strategies\[(\d+)\]/.exec(k)).find(Boolean);
        if (bad) setOpenSlot(slots[Number(bad[1])]?.key ?? null);
      } else if (e instanceof ApiError && e.status === 403) {
        setError('Running a backtest needs the editor role in this workspace.');
      } else if (e instanceof ApiError && e.code === 'strategy_version_stale') {
        setError(e.message);
      } else {
        setError(e instanceof Error ? e.message : 'Could not queue the backtest.');
      }
    } finally {
      setBusy(false);
    }
  };

  const disabled = !canRun || busy || isQuotaExceeded;

  return (
    <GlassCard as="section" className="bg-white dark:bg-panel border-[#DDE5DF] dark:border-ink/15 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">New backtest</h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold tracking-wider ${
                isQuotaExceeded
                  ? 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'border border-ink/10 bg-ink/[0.04] text-ink/70'
              }`}
              title="Daily backtest runs used today"
            >
              Quota: {dailyRunsUsed} / {dailyLimit === Infinity ? '∞' : dailyLimit} runs ({currentTier.toUpperCase()})
            </span>
            {currentTier === 'free' && (
              <a
                href="/settings/billing"
                className="text-[10.5px] font-semibold text-emerald-900 dark:text-emerald-400 hover:underline flex items-center gap-1"
                title="Upgrade to unlock higher daily quotas"
              >
                <Sparkles className="h-3 w-3" />
                Upgrade
              </a>
            )}
          </div>
          <p className="mt-0.5 text-xs text-ink/50">Simulations execute in background workers with full artifact and trade history retention.</p>
        </div>
        <Segmented
          label="backtest-mode"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'single', label: 'One strategy' },
            { value: 'multi', label: 'Several strategies' },
          ]}
        />
      </div>

      {isQuotaExceeded && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" />
              Daily Simulation Limit Reached ({dailyRunsUsed} / {dailyLimit} runs)
            </p>
            <p className="text-ink/70 mt-1 leading-relaxed">
              Free Starter accounts are allocated 5 backtest simulations per calendar day. Upgrade to <strong>Plus Trader (50 runs/day)</strong> or <strong>Pro Trader (Unlimited)</strong> for high-throughput computation and priority engine queues.
            </p>
          </div>
          <a
            href="/settings/billing"
            className="btn-primary shrink-0 py-2 px-3.5 text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Upgrade to Plus (₹499)</span>
          </a>
        </div>
      )}

      <div className="mt-4 space-y-5">
        {/* Dataset */}
        <Field label="Dataset" error={errors.dataset_version_id} hint={dataset ? `${int(dataset.row_count)} bars · v${dataset.version} · Audited & Verified` : undefined}>
          <div className="space-y-2.5">
            {canRun && (
              <LiveMarketRangePicker
                onLoaded={(id) => setDatasetId(id)}
                onDatasetsChanged={onDatasetsChanged}
              />
            )}
            {datasets.length ? (
              <div>
                <div className="relative">
                  <Database className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/40" />
                  <select className="input appearance-none py-1.5 !pl-9 pr-9 text-[13px]" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} disabled={disabled} aria-label="Dataset version">
                    {datasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.dataset_name} · v{d.version} · {int(d.row_count)} bars
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/40" />
                </div>
                {missingSamples.length > 0 && canRun && (
                  <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-ink/50">
                    <span>{datasets.length} dataset{datasets.length > 1 ? 's' : ''} available</span>
                    <button
                      type="button"
                      onClick={loadMissingSamples}
                      disabled={sampleBusy !== null}
                      className="inline-flex items-center gap-1 text-emerald-900 dark:text-emerald-400 font-medium hover:underline disabled:opacity-50"
                    >
                      {sampleBusy ? <Spinner className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                      {sampleBusy ? sampleBusy : `Load remaining sample datasets (${missingSamples.length})`}
                    </button>
                  </div>
                )}
              </div>
          ) : (
            <div className="rounded-xl border border-dashed border-emerald-900/30 bg-emerald-900/[0.03] p-4 text-xs text-ink/75">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-900/30 bg-emerald-900/10 text-emerald-900 dark:text-emerald-400">
                  <Database className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-ink">No Historical OHLCV Datasets Registered</p>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-900 dark:text-emerald-400">Schema: OHLCV</span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-ink/60">
                    Backtests simulate order execution against tick or bar series without look-ahead bias. Expected CSV columns:
                    <code className="mx-1 rounded bg-ink/10 px-1 py-0.5 font-mono text-[10.5px] text-ink">timestamp,open,high,low,close,volume</code>
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      value={sampleKind}
                      onChange={(e) => setSampleKind(e.target.value as SampleKind | 'all')}
                      disabled={sampleBusy !== null}
                      aria-label="Sample dataset"
                      title={sampleKind === 'all' ? 'Loads all 3 synthetic datasets (Uptrend, Crash & recovery, Sideways range)' : sampleInfo(sampleKind).description}
                      className="rounded-lg border border-ink/10 bg-panel px-2 py-1.5 text-xs text-ink"
                    >
                      <option value="all">All 3 sample datasets (recommended)</option>
                      {SAMPLE_DATASETS.map((d) => (
                        <option key={d.kind} value={d.kind}>
                          {d.kind === 'trend' ? 'Uptrend' : d.kind === 'crash' ? 'Crash & recovery' : 'Sideways range'}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="load-sample-data"
                      onClick={loadSample}
                      disabled={!canRun || sampleBusy !== null}
                      title={canRun ? (sampleKind === 'all' ? 'Adds 3 synthetic datasets (Uptrend, Crash & recovery, Sideways range)' : `Adds a small synthetic dataset: ${sampleInfo(sampleKind).description}`) : 'Adding data needs the editor role in this workspace.'}
                      className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-60"
                    >
                      {sampleBusy ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                      {sampleBusy ? sampleBusy : sampleKind === 'all' ? 'Load all 3 sample datasets' : 'Load sample data'}
                    </button>
                    <a
                      href="/studio?tab=data"
                      className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs no-underline"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Upload CSV in Data Lab <ExternalLink className="h-3 w-3 opacity-60" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          navigator.clipboard.writeText(SAMPLE_OHLCV_CSV);
                          success('OHLCV template copied', 'Standard 1-hour bar CSV schema ready to paste in Data Lab');
                        }
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy Sample CSV Format
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
          </div>
        </Field>

        {/* Strategy or strategies */}
        {mode === 'single' ? (
          <div className="space-y-3" data-tour="strategy-picker">
            <Field label="Strategy" error={errors.strategy ?? errors.strategy_version_id} hint={usingSaved ? detail?.strategy.description || current?.description : current?.description}>
              <select
                className="input py-1.5 text-[13px]"
                aria-label="Strategy"
                value={savedId ? `${SAVED}${savedId}` : strategy}
                disabled={disabled}
                onChange={(e) => {
                  setErrors({});
                  setSavedNote('');
                  if (e.target.value.startsWith(SAVED)) {
                    setSavedId(e.target.value.slice(SAVED.length));
                    return;
                  }
                  const s = catalog.strategies.find((x) => x.name === e.target.value);
                  if (!s) return;
                  setSavedId(null);
                  setStrategy(s.name);
                  setParams(defaultParams(s));
                }}
              >
                <optgroup label="Built-in">
                  {catalog.strategies.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.label}
                    </option>
                  ))}
                </optgroup>
                {saved.length > 0 && (
                  <optgroup label="Saved strategies">
                    {saved.map((s) => (
                      <option key={s.id} value={`${SAVED}${s.id}`} disabled={!s.version_count}>
                        {s.name}
                        {s.latest_version ? ` · v${s.latest_version}` : ' · no versions'}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </Field>
            {usingSaved ? (
              <div className="space-y-3 rounded-xl border border-ink/[0.08] bg-ink/[0.015] p-3">
                <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                  <Field label="version" hint={version ? `${current?.label ?? version.builtin} · code ${version.strategy_sha256.slice(0, 12)}… · saved ${new Date(version.created_at).toLocaleDateString()}` : undefined}>
                    <select className="input py-1.5 text-[13px]" aria-label="Strategy version" value={versionId} disabled={disabled || !detail} onChange={(e) => setVersionId(e.target.value)}>
                      {!detail && <option value="">Loading…</option>}
                      {detail?.versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.version}
                          {v.current ? '' : ' (older code)'}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <button
                    type="button"
                    className="btn-ghost mb-0.5 h-8"
                    disabled={disabled || !version || !current}
                    title="Load these parameters into the built-in form to change them and save a new version"
                    onClick={() => {
                      if (!version || !current) return;
                      setSavedNote('');
                      setSavedId(null);
                      setStrategy(current.name);
                      setParams({ ...defaultParams(current), ...version.params });
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit as new
                  </button>
                </div>
                {savedNote && (
                  <p className="flex items-center gap-1.5 text-[11px] text-profit" role="status">
                    <Check className="h-3.5 w-3.5" /> {savedNote}
                  </p>
                )}
                {stale && (
                  <ErrorNote>
                    This version was saved with older {current?.label ?? version?.builtin} code, so running it would not reproduce its results. Use “Edit as new” and save a new version to run it on the current code.
                  </ErrorNote>
                )}
                {version && current && (
                  <>
                    <p className="flex items-center gap-1.5 text-[11px] text-ink/50">
                      <BookmarkCheck className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" /> Saved parameters: a version never changes.
                    </p>
                    <ParamFields strategy={current} values={version.params} onChange={() => {}} errors={{}} prefix="params." disabled />
                  </>
                )}
              </div>
            ) : (
              <>
                {current && <ParamFields strategy={current} values={params} onChange={setParams} errors={errors} prefix="params." disabled={disabled} />}
                {canRun && current && (
                  <SaveVersion
                    builtin={current.name}
                    params={params}
                    saved={saved}
                    disabled={busy}
                    onSaved={(v, created) => {
                      loadSaved();
                      pickVersion(v);
                      setSavedNote(
                        created
                          ? `Saved as ${v.strategy_name} v${v.version}.`
                          : `Already saved as ${v.strategy_name} v${v.version}: same code and parameters, so no new version.`,
                      );
                    }}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink/60">
                <Layers className="h-3.5 w-3.5" /> Strategies on one account
              </p>
              <span className={cn('num text-[11px]', overAllocated ? 'text-loss' : 'text-ink/50')}>
                {totalPct.toFixed(1)}% allocated{!overAllocated && totalPct < 100 ? ` · ${(100 - totalPct).toFixed(1)}% stays in cash` : ''}{overAllocated ? ' · Exceeds 100% — reduce weights' : ''}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink/5" aria-hidden>
              <div className={cn('h-full rounded-full transition-[width]', overAllocated ? 'bg-loss' : 'bg-emerald-900')} style={{ width: `${Math.min(100, totalPct)}%` }} />
            </div>
            {errors.strategies && <p className="text-[11px] text-loss">{errors.strategies}</p>}
            {slots.map((slot, i) => {
              const s = catalog.strategies.find((x) => x.name === slot.strategy);
              const open = openSlot === slot.key;
              const slotErrors = Object.keys(errors).some((k) => k.startsWith(`strategies[${i}].`));
              return (
                <div key={slot.key} className={cn('rounded-xl border p-3', slotErrors ? 'border-loss/40' : 'border-ink/[0.08] bg-ink/[0.015]')}>
                  <div className="grid grid-cols-[1fr_96px_auto_auto] items-end gap-2">
                    <Field label={`#${i + 1} strategy`} error={errors[`strategies[${i}].strategy`]}>
                      <select
                        className="input py-1.5 text-[13px]"
                        aria-label={`Strategy ${i + 1}`}
                        value={slot.strategy}
                        disabled={disabled}
                        onChange={(e) => {
                          const next = catalog.strategies.find((x) => x.name === e.target.value);
                          if (next) updateSlot(slot.key, { strategy: next.name, params: defaultParams(next) });
                        }}
                      >
                        {catalog.strategies.map((x) => (
                          <option key={x.name} value={x.name}>
                            {x.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="weight %" error={errors[`strategies[${i}].weight`]}>
                      <NumberInput ariaLabel={`Weight of strategy ${i + 1}, percent`} value={slot.weightPct} min={0.01} max={100} disabled={disabled} onChange={(n) => updateSlot(slot.key, { weightPct: n })} />
                    </Field>
                    <button type="button" className="btn-ghost mb-0.5 h-8" onClick={() => setOpenSlot(open ? null : slot.key)} aria-expanded={open} aria-label={`Parameters of strategy ${i + 1}`}>
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost mb-0.5 h-8 hover:text-loss"
                      disabled={disabled || slots.length === 1}
                      onClick={() => setSlots((ss) => ss.filter((x) => x.key !== slot.key))}
                      aria-label={`Remove strategy ${i + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {open && s && (
                    <div className="mt-3 border-t border-ink/[0.06] pt-3">
                      <p className="mb-2.5 text-[11px] text-ink/45">{s.description}</p>
                      <ParamFields strategy={s} values={slot.params} onChange={(p) => updateSlot(slot.key, { params: p })} errors={errors} prefix={`strategies[${i}].params.`} disabled={disabled} />
                    </div>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={disabled || slots.length >= MAX_STRATEGIES} onClick={() => setSlots((ss) => [...ss, slotFor(catalog, first, Math.max(0, Math.round((100 - totalPct) * 100) / 100))])}>
                <Plus className="h-3.5 w-3.5" /> Add strategy
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={disabled}
                onClick={() => {
                  const each = Math.floor(10_000 / slots.length) / 100;
                  setSlots((ss) => ss.map((s) => ({ ...s, weightPct: each })));
                }}
              >
                Split equally
              </button>
              <p className="text-[10.5px] text-ink/45">Each strategy trades on its own share of the cash and keeps its own books.</p>
            </div>
          </div>
        )}

        {/* Configuration */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11.5px] font-medium text-ink/60">Costs preset</span>
              <Segmented label="backtest-preset" size="sm" value={preset} onChange={(p) => setPreset(p)} options={catalog.presets.map((p) => ({ value: p.name, label: p.label }))} />
            </div>
            <button type="button" className="btn-ghost" onClick={() => setShowConfig((v) => !v)} aria-expanded={showConfig}>
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Settings
              {changed > 0 && <Badge tone="accent">{changed} changed</Badge>}
              {configErrors > 0 && <Badge tone="loss">{configErrors} to fix</Badge>}
              {showConfig ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>
          {showConfig && (
            <div className="space-y-4 rounded-xl border border-ink/[0.07] bg-canvas/40 p-4">
              <div className="grid grid-cols-1 gap-3 border-b border-ink/[0.06] pb-3 sm:grid-cols-3">
                <Field label="Base currency (accounting)">
                  <select
                    aria-label="Base currency"
                    className="input py-1.5 text-[12.5px]"
                    value={baseCurrency}
                    disabled={disabled}
                    onChange={(e) => setBaseCurrency(e.target.value)}
                  >
                    <option value="">Workspace default</option>
                    <option value="USD">USD ($)</option>
                    <option value="INR">INR (₹)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="JPY">JPY (¥)</option>
                  </select>
                </Field>
                <Field label="FX quote currency (optional)">
                  <input
                    type="text"
                    maxLength={3}
                    placeholder="e.g. INR"
                    aria-label="FX quote currency"
                    className="input py-1.5 text-[12.5px] uppercase"
                    value={fxCurrency}
                    disabled={disabled}
                    onChange={(e) => setFxCurrency(e.target.value.toUpperCase())}
                  />
                </Field>
                <Field label="FX rate to base (optional)">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 0.0118"
                    aria-label="FX rate to base"
                    className="input py-1.5 text-[12.5px]"
                    value={fxRate}
                    disabled={disabled}
                    onChange={(e) => setFxRate(e.target.value)}
                  />
                </Field>
              </div>
              <ConfigFields schema={catalog.config_schema} base={base} overrides={overrides} onChange={setOverrides} errors={errors} disabled={disabled} />
            </div>
          )}
        </div>

        {error && <ErrorNote>{error}</ErrorNote>}

        <RiskDisclaimerBanner id="backtest_hypothetical" />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.06] pt-4">
          <p className="text-[11px] text-ink/45">
            {canRun
              ? dataset
                ? `${mode === 'multi' ? `${slots.length} strategies` : usingSaved && version ? `${version.strategy_name} v${version.version}` : current?.label ?? strategy} on ${dataset.dataset_name} v${dataset.version}`
                : 'Pick a dataset to run on.'
              : 'Viewers can look at runs; running one needs the editor role.'}
          </p>
          <button type="button" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 transition disabled:opacity-45" onClick={submit} disabled={disabled || !body || stale || (mode === 'multi' && overAllocated)}>
            {busy ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {busy ? 'Queuing…' : 'Run backtest'}
          </button>
        </div>
      </div>
    </GlassCard>
  );
}
