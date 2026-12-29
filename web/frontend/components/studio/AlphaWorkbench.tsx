'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MetricLabel } from '@/components/ui/MetricInfo';
import { LiveMarketRangePicker } from './LiveMarketRangePicker';
import { motion } from 'framer-motion';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  History,
  Layers,
  Play,
  RotateCcw,
  BookmarkPlus,
  BookmarkCheck,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  exportSignalTest,
  getSignalTest,
  listSignalTests,
  runSignalTest,
  listSignals,
  saveSignal,
  type SavedSignalView,
  type SignalTestDetailView,
  type SignalTestSummaryView,
} from '@/lib/alpha';
import { chartColors, useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { SignalTestReportPanel } from './ReportPanel';

interface HorizonRow {
  horizon: number;
  mean_ic: number;
  ic_stdev: number;
  ic_t_stat: number;
}

interface QuantileRow {
  quantile: number;
  mean_forward_return: number;
  observation_count: number;
}

const SESSION_TEST_KEY = 'spectra_alpha_selected_test_id';

export function AlphaWorkbench() {
  const { theme } = useTheme();
  const colors = chartColors(theme);

  const [tests, setTests] = useState<SignalTestSummaryView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.sessionStorage.getItem(SESSION_TEST_KEY);
    } catch {
      return null;
    }
  });
  const selectTestId = (id: string | null) => {
    setSelectedId(id);
    try {
      if (id) window.sessionStorage.setItem(SESSION_TEST_KEY, id);
      else window.sessionStorage.removeItem(SESSION_TEST_KEY);
    } catch {
      // ignore storage errors
    }
  };
  const [selectedTest, setSelectedTest] = useState<SignalTestDetailView | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'json' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportsRefresh, setReportsRefresh] = useState(0);

  // Form State
  const [signalType, setSignalType] = useState<'momentum_5d' | 'mean_reversion_5d' | 'sma_crossover_10_30' | 'sentiment' | 'custom'>('momentum_5d');
  const [customSignalName, setCustomSignalName] = useState('');
  const [universe, setUniverse] = useState('AAPL, MSFT, GOOG, AMZN, NVDA, META, TSLA, JPM, UNH, V');
  const [datasetVersionId, setDatasetVersionId] = useState('');
  const [primaryHorizon, setPrimaryHorizon] = useState(5);
  const [copiedDatasetId, setCopiedDatasetId] = useState(false);
  const [quantileCount, setQuantileCount] = useState(5);
  // Owner approved default gate thresholds: Mean IC >= 0.05, t-stat >= 2.0, Half-life <= 20 days.
  const [minMeanIc, setMinMeanIc] = useState('0.05');
  const [minTStat, setMinTStat] = useState('2.0');
  const [maxHalfLife, setMaxHalfLife] = useState('20.0');

  // Signal Library State
  const [savedSignals, setSavedSignals] = useState<SavedSignalView[]>([]);
  const [selectedSignalId, setSelectedSignalId] = useState<string>('');
  const [signalSaveName, setSignalSaveName] = useState('');
  const [signalSaveDesc, setSignalSaveDesc] = useState('');
  const [savingSignal, setSavingSignal] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [compareTestId, setCompareTestId] = useState<string | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);

  const effectiveSignalName = signalType === 'custom' ? customSignalName.trim() || 'custom_signal' : signalType;

  // Load existing signal tests
  const loadTests = async (selectLatest = false) => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    try {
      setLoading(true);
      setError(null);
      const list = await listSignalTests();
      if (controller.signal.aborted) return;
      const clearedAt = Number(typeof window !== 'undefined' ? localStorage.getItem('spectra_alpha_cleared_at') || '0' : '0');
      const filtered = clearedAt > 0 ? list.filter((t) => new Date(t.created_at).getTime() > clearedAt) : list;
      setTests(filtered);
      if (filtered.length === 0) {
        selectTestId(null);
      } else if (selectLatest && filtered.length > 0) {
        selectTestId(filtered[0].id);
      } else if (selectedId && !filtered.some((item) => item.id === selectedId)) {
        selectTestId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to list signal tests');
    } finally {
      setLoading(false);
    }
  };

  const loadSavedSignals = async () => {
    try {
      const list = await listSignals();
      setSavedSignals(list);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => {
      loadTests();
      loadSavedSignals();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch detail when selection changes
  useEffect(() => {
    if (!selectedId) {
      void Promise.resolve().then(() => setSelectedTest(null));
      return;
    }
    let live = true;
    getSignalTest(selectedId)
      .then((data) => {
        if (live) setSelectedTest(data);
      })
      .catch((err) => {
        if (live) setError(err instanceof Error ? err.message : 'Failed to get signal test');
      });
    return () => {
      live = false;
    };
  }, [selectedId, reportsRefresh]);

  const handleSaveToLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signalSaveName.trim()) return;
    try {
      setSavingSignal(true);
      setError(null);
      const parsedMinIc = minMeanIc ? parseFloat(minMeanIc) : null;
      const parsedMinT = minTStat ? parseFloat(minTStat) : null;
      const parsedMaxHalf = maxHalfLife ? parseFloat(maxHalfLife) : null;

      const res = await saveSignal({
        name: signalSaveName.trim(),
        description: signalSaveDesc.trim() || undefined,
        signal_type: effectiveSignalName,
        parameters: {
          universe,
          datasetVersionId,
          primaryHorizon,
          quantileCount,
        },
        threshold: {
          min_mean_ic: parsedMinIc,
          min_t_stat: parsedMinT,
          max_half_life_days: parsedMaxHalf,
        },
      });

      setSaveSuccessMessage(`Saved version ${res.version} to Signal Library!`);
      setTimeout(() => setSaveSuccessMessage(null), 4000);
      setSignalSaveName('');
      setSignalSaveDesc('');
      await loadSavedSignals();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save signal to library');
    } finally {
      setSavingSignal(false);
    }
  };

  const handleReloadSavedSignal = (sig: SavedSignalView) => {
    setSelectedSignalId(sig.id);
    if (['momentum_5d', 'mean_reversion_5d', 'sma_crossover_10_30', 'sentiment'].includes(sig.signal_type)) {
      setSignalType(sig.signal_type as typeof signalType);
    } else {
      setSignalType('custom');
      setCustomSignalName(sig.signal_type);
    }
    const params = sig.parameters as Record<string, unknown>;
    if (typeof params?.universe === 'string') setUniverse(params.universe);
    if (typeof params?.datasetVersionId === 'string') setDatasetVersionId(params.datasetVersionId);
    if (typeof params?.primaryHorizon === 'number') setPrimaryHorizon(params.primaryHorizon);
    if (typeof params?.quantileCount === 'number') setQuantileCount(params.quantileCount);
    if (sig.threshold) {
      if (sig.threshold.min_mean_ic !== undefined && sig.threshold.min_mean_ic !== null) {
        setMinMeanIc(sig.threshold.min_mean_ic.toString());
      }
      if (sig.threshold.min_t_stat !== undefined && sig.threshold.min_t_stat !== null) {
        setMinTStat(sig.threshold.min_t_stat.toString());
      }
      if (sig.threshold.max_half_life_days !== undefined && sig.threshold.max_half_life_days !== null) {
        setMaxHalfLife(sig.threshold.max_half_life_days.toString());
      }
    }
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setRunning(true);
      setError(null);
      const parsedMinIc = minMeanIc ? parseFloat(minMeanIc) : null;
      const parsedMinT = minTStat ? parseFloat(minTStat) : null;
      const parsedMaxHalf = maxHalfLife ? parseFloat(maxHalfLife) : null;

      const symbols = universe
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);

      const res = await runSignalTest({
        signal_name: effectiveSignalName,
        signal_id: selectedSignalId || undefined,
        symbols: symbols.length > 0 ? symbols : undefined,
        dataset_version_id: datasetVersionId.trim() || undefined,
        primary_horizon: primaryHorizon,
        quantile_count: quantileCount,
        threshold:
          parsedMinIc !== null || parsedMinT !== null || parsedMaxHalf !== null
            ? {
                min_mean_ic: parsedMinIc,
                min_t_stat: parsedMinT,
                max_half_life_days: parsedMaxHalf,
              }
            : null,
      });

      await loadTests();
      selectTestId(res.id);
      setSelectedTest(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run signal test');
    } finally {
      setRunning(false);
    }
  };

  const handleExport = async (format: 'pdf' | 'json' | 'csv') => {
    if (!selectedTest) return;
    try {
      setExporting(format);
      await exportSignalTest(selectedTest.id, format);
      setReportsRefresh((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Export failed for ${format}`);
    } finally {
      setExporting(null);
    }
  };

  // Extract decay and quantile structures from report_json
  const reportData = selectedTest?.report_json as {
    decay?: { horizon_ics?: HorizonRow[]; half_life_days?: number; r_squared?: number };
    quantiles?: { quantile_returns?: QuantileRow[]; top_bottom_spread?: number; top_quantile_turnover?: number };
    gate_evaluation?: { passed?: boolean; reasons?: string[]; threshold?: Record<string, unknown> };
  } | undefined;

  const horizonIcs: HorizonRow[] = useMemo(() => {
    if (reportData?.decay?.horizon_ics) {
      return reportData.decay.horizon_ics;
    }
    const rawHorizons = (reportData?.decay as { horizons?: Array<{ horizon: number; mean_ic: number; ic_stdev: number; t_stat?: number; ic_t_stat?: number }> } | undefined)?.horizons;
    if (Array.isArray(rawHorizons)) {
      return rawHorizons.map((h) => ({
        horizon: h.horizon,
        mean_ic: h.mean_ic,
        ic_stdev: h.ic_stdev,
        ic_t_stat: h.ic_t_stat ?? h.t_stat ?? 0,
      }));
    }
    return [];
  }, [reportData]);

  const quantileReturns: QuantileRow[] = useMemo(() => {
    if (reportData?.quantiles?.quantile_returns) {
      return reportData.quantiles.quantile_returns;
    }
    const rawMeans = (reportData?.quantiles as { quantile_mean_returns?: number[] } | undefined)?.quantile_mean_returns;
    if (Array.isArray(rawMeans)) {
      return rawMeans.map((val, idx) => ({
        quantile: idx + 1,
        mean_forward_return: val,
        observation_count: 0,
      }));
    }
    return [];
  }, [reportData]);

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8" data-testid="alpha-workbench">
      {/* Title Card */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-5 w-5 text-emerald-900 dark:text-emerald-400" aria-hidden />
            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">Alpha Workbench</h1>
            <span className="rounded-full bg-emerald-900 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
              Signal Lab
            </span>
          </div>
          <p className="mt-1 text-xs text-ink/60 sm:text-sm">
            Evaluate cross-sectional Information Coefficients, multi-horizon decay, and quantile monotonicity.
          </p>
        </div>
      </div>

      {/* Prominent Research Disclaimer Banner */}
      <div
        role="note"
        aria-label="Research only disclaimer"
        className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-100/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink shadow-xs"
      >
        <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden />
        <p className="min-w-0">
          <span className="mr-2 inline-flex items-center rounded border border-rose-700 bg-rose-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
            RESEARCH ONLY, NOT A PREDICTION
          </span>
          Evaluates historical IC and decay half-life. Past correlation does not predict future returns.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-loss/30 bg-loss/10 p-4 text-xs text-loss">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Run Form & Test History */}
        <div className="space-y-6 lg:col-span-4">
          {/* New Signal Evaluation Form */}
          <div data-tour="alpha-form" className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-5 shadow-xs">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Sparkles className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
              Evaluate Signal
            </h3>
            <p className="mt-1 text-xs text-ink/50">Run multi-horizon rank IC and decay metrics against point-in-time data.</p>

            <form onSubmit={handleRunTest} className="mt-4 space-y-4">
              {savedSignals.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-ink">Reload Saved Signal (Signal Library)</label>
                  <select
                    value={selectedSignalId}
                    onChange={(e) => {
                      const found = savedSignals.find((s) => s.id === e.target.value);
                      if (found) handleReloadSavedSignal(found);
                    }}
                    className="mt-1.5 block h-9 w-full appearance-none rounded-lg border border-[#DDE5DF] bg-white leading-tight dark:border-ink/15 dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-ink focus:border-emerald-900 focus:outline-none"
                  >
                    <option value="">-- Choose saved signal to reload --</option>
                    {savedSignals.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (v{s.latest_version} · {s.signal_type})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-ink">Signal Generator</label>
                <select
                  value={signalType}
                  onChange={(e) => setSignalType(e.target.value as typeof signalType)}
                  className="mt-1.5 block h-9 w-full appearance-none leading-tight rounded-lg border border-[#DDE5DF] bg-white px-3 pr-7 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                >
                  <option value="momentum_5d">5-Day Momentum (momentum_5d)</option>
                  <option value="mean_reversion_5d">5-Day Mean Reversion (mean_reversion_5d)</option>
                  <option value="sma_crossover_10_30">10/30 SMA Crossover (sma_crossover_10_30)</option>
                  <option value="sentiment">Sentiment Score (sentiment)</option>
                  <option value="custom">Custom Signal Name...</option>
                </select>
              </div>

              {signalType === 'custom' && (
                <div>
                  <label className="block text-xs font-medium text-ink">Custom Signal Name</label>
                  <input
                    type="text"
                    value={customSignalName}
                    onChange={(e) => setCustomSignalName(e.target.value)}
                    placeholder="e.g. analyst_revisions_score"
                    className="mt-1.5 block h-9 w-full appearance-none leading-tight rounded-lg border border-[#DDE5DF] bg-white px-3 pr-7 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-ink">Universe Symbols (comma separated)</label>
                <input
                  type="text"
                  value={universe}
                  onChange={(e) => setUniverse(e.target.value)}
                  className="mt-1.5 block h-9 w-full appearance-none rounded-lg border border-[#DDE5DF] bg-white leading-tight px-3 py-2 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink">Dataset Version ID <button type="button" disabled={!datasetVersionId} onClick={() => { if (datasetVersionId) { void navigator.clipboard?.writeText(datasetVersionId); setCopiedDatasetId(true); setTimeout(() => setCopiedDatasetId(false), 1500); } }} className="ml-1.5 font-mono text-[10px] text-emerald-900 hover:underline disabled:opacity-40 disabled:no-underline">{copiedDatasetId ? 'Copied!' : 'Copy'}</button> (Optional)</label>
                <input
                  type="text"
                  value={datasetVersionId}
                  onChange={(e) => setDatasetVersionId(e.target.value)}
                  placeholder="UUID binding point-in-time universe"
                  className="mt-1.5 block h-9 w-full appearance-none rounded-lg border border-[#DDE5DF] bg-white leading-tight px-3 py-2 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none"
                />
                <div className="mt-2">
                  <LiveMarketRangePicker
                    compact
                    onLoaded={(id) => setDatasetVersionId(id)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink">Primary Horizon</label>
                  <select
                    value={primaryHorizon}
                    onChange={(e) => setPrimaryHorizon(parseInt(e.target.value, 10))}
                    className="mt-1.5 block h-9 w-full appearance-none leading-tight rounded-lg border border-[#DDE5DF] bg-white px-3 pr-7 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                  >
                    <option value={1}>1 Day</option>
                    <option value={5}>5 Days</option>
                    <option value={10}>10 Days</option>
                    <option value={20}>20 Days</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink">Quantile Count</label>
                  <select
                    value={quantileCount}
                    onChange={(e) => setQuantileCount(parseInt(e.target.value, 10))}
                    className="mt-1.5 block h-9 w-full appearance-none leading-tight rounded-lg border border-[#DDE5DF] bg-white px-3 pr-7 text-xs text-ink focus:border-emerald-900 focus:outline-none"
                  >
                    <option value={3}>3 (Tertiaries)</option>
                    <option value={5}>5 (Quintiles)</option>
                    <option value={10}>10 (Deciles)</option>
                  </select>
                </div>
              </div>

              <div className="border-t border-ink/[0.06] pt-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Acceptance Criteria</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-ink/70">Min Mean IC</label>
                    <input
                      type="number"
                      step="0.005"
                      value={minMeanIc}
                      onChange={(e) => setMinMeanIc(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-[#DDE5DF] bg-white px-2 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-ink/70">Min t-stat</label>
                    <input
                      type="number"
                      step="0.1"
                      value={minTStat}
                      onChange={(e) => setMinTStat(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-[#DDE5DF] bg-white px-2 py-1.5 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-ink/70">Max Half-Life (d)</label>
                    <input
                      type="number"
                      step="1.0"
                      value={maxHalfLife}
                      onChange={(e) => setMaxHalfLife(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-[#DDE5DF] bg-white px-2 py-1.5 text-xs text-ink"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={running}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-medium text-canvas shadow-glow transition hover:opacity-90 disabled:opacity-50"
              >
                {running ? (
                  <>
                    <RotateCcw className="h-4 w-4 animate-spin" />
                    Running Signal Test…
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Run Signal Evaluation
                  </>
                )}
              </button>

              <div className="border-t border-ink/[0.06] pt-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink/50">Save Signal to Library</p>
                <div className="mt-2 space-y-2">
                  <input
                    type="text"
                    placeholder="Signal Name (e.g. momentum_v1)"
                    value={signalSaveName}
                    onChange={(e) => setSignalSaveName(e.target.value)}
                    className="block w-full rounded-lg border border-[#DDE5DF] bg-white px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Description / Hypothesis"
                    value={signalSaveDesc}
                    onChange={(e) => setSignalSaveDesc(e.target.value)}
                    className="block w-full rounded-lg border border-[#DDE5DF] bg-white px-2.5 py-1.5 text-xs text-ink"
                  />
                  <button
                    type="button"
                    onClick={handleSaveToLibrary}
                    disabled={savingSignal || !signalSaveName.trim()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition disabled:border disabled:border-[#DDE5DF] disabled:bg-white disabled:text-ink/40"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {savingSignal ? 'Saving...' : 'Save New Version to Library'}
                  </button>
                  {saveSuccessMessage && (
                    <p className="text-[11px] text-profit font-medium">{saveSuccessMessage}</p>
                  )}
                </div>
              </div>
            </form>
          </div>

          {/* Test History */}
          <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <History className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                Signal Tests
              </h3>
              <div className="flex items-center gap-3">
                {tests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      try { localStorage.setItem('spectra_alpha_cleared_at', String(Date.now())); } catch {}
                      setTests([]);
                      setSelectedId(null);
                      void fetch('/api/engine/api/v1/alpha/signal-tests', { method: 'DELETE' }).catch(() => {});
                    }}
                    className="text-xs text-ink/50 hover:text-loss hover:underline"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadTests()}
                  className="text-xs text-emerald-900 dark:text-emerald-400 hover:underline"
                >
                  Refresh
                </button>
              </div>
            </div>
            {tests.length === 0 ? (
              <p className="mt-3 text-xs text-ink/50">No signal tests recorded yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-ink/[0.04]">
                {tests.map((t) => {
                  const active = t.id === selectedId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTestId(t.id)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-ink/[0.03]',
                        active ? 'text-emerald-900 dark:text-emerald-400' : 'text-ink hover:text-emerald-900 dark:text-emerald-400',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-medium">{t.signal_name}</span>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                              t.passed_gate
                                ? 'bg-profit/10 text-profit border border-profit/30'
                                : 'bg-loss/10 text-loss border border-loss/30',
                            )}
                          >
                            {t.passed_gate ? 'Passed' : 'Failed'}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-ink/50">
                          Mean IC: {(t.mean_ic ?? 0).toFixed(4)} · t: {(t.ic_t_stat ?? 0).toFixed(2)}
                        </p>
                      </div>
                      <span className="font-mono text-[10px] text-ink/40">
                        <div className="shrink-0 text-right leading-tight">
                        <div>{new Date(t.created_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                        <div className="text-[10px] text-ink/45">
                          {new Date(t.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Main Panel: Detailed Metrics & Visualizations */}
        <div data-tour="alpha-results" className="space-y-6 lg:col-span-8">
          {selectedTest ? (
            <>
              {/* Header card with export actions */}
              <div className="sticky top-2 z-20 rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-6 shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-ink">{selectedTest.signal_name}</h2>
                      <span className="rounded-full border border-[#DDE5DF] bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-ink/70">
                        {primaryHorizon}D Horizon
                      </span>
                      <span className="rounded-full border border-[#DDE5DF] bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-ink/70">
                        Q{quantileReturns.length || quantileCount}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                          selectedTest.passed_gate
                            ? 'border border-profit/30 bg-profit/10 text-profit'
                            : 'border border-loss/30 bg-loss/10 text-loss',
                        )}
                      >
                        {selectedTest.passed_gate ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" /> Gate Passed
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-3.5 w-3.5" /> Gate Failed
                          </>
                        )}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-ink/50">
                      ID: <span title={selectedTest.id}>{selectedTest.id.slice(0, 8)}</span> · Evaluated {new Date(selectedTest.created_at).toLocaleString('en-US')}
                    </p>
                    {compareTestId && (() => {
                      const other = tests.find((t) => t.id === compareTestId);
                      if (!other) return null;
                      const dIc = selectedTest.mean_ic - other.mean_ic;
                      const dT = selectedTest.ic_t_stat - other.ic_t_stat;
                      const dSp = (selectedTest.top_bottom_spread - other.top_bottom_spread) * 10_000;
                      return (
                        <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-xl border border-[#DDE5DF] bg-stone-50 px-3 py-1.5 text-xs">
                          <span className="font-medium text-ink/70">vs {other.signal_name}:</span>
                          <span className={cn('font-mono font-semibold', dIc >= 0 ? 'text-profit' : 'text-loss')}>
                            Δ IC {dIc >= 0 ? '+' : ''}{dIc.toFixed(4)}
                          </span>
                          <span className={cn('font-mono font-semibold', dT >= 0 ? 'text-profit' : 'text-loss')}>
                            Δ t {dT >= 0 ? '+' : ''}{dT.toFixed(2)}
                          </span>
                          <span className={cn('font-mono font-semibold', dSp >= 0 ? 'text-profit' : 'text-loss')}>
                            Δ Spread {dSp >= 0 ? '+' : ''}{dSp.toFixed(0)} bps
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Export Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    {tests.length > 1 && (
                      <select
                        value={compareTestId ?? ''}
                        onChange={(e) => setCompareTestId(e.target.value || null)}
                        aria-label="Compare with another test"
                        className="max-w-[160px] truncate appearance-none rounded-lg border border-[#DDE5DF] bg-white px-2.5 py-1.5 text-xs font-medium text-ink/75 focus:border-emerald-900 focus:outline-none"
                      >
                        <option value="">Compare with...</option>
                        {tests
                          .filter((t) => t.id !== selectedTest.id)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.signal_name} ({t.mean_ic.toFixed(3)})
                            </option>
                          ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={exporting !== null}
                      onClick={() => handleExport('pdf')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-emerald-900/20 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {exporting === 'pdf' ? 'Exporting…' : 'PDF Report'}
                    </button>
                    <button
                      type="button"
                      disabled={exporting !== null}
                      onClick={() => handleExport('json')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:border-ink/20 disabled:opacity-50"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      JSON
                    </button>
                    <button
                      type="button"
                      disabled={exporting !== null}
                      onClick={() => handleExport('csv')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:border-ink/20 disabled:opacity-50"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      CSV
                    </button>
                  </div>
                </div>

                {/* Overfitting Guard Display */}
                <div className="mt-4 border-t border-ink/[0.06] pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink">
                      Overfitting Guard: Tests run on this dataset
                    </span>
                    <span
                      className={cn(
                        'num font-mono text-xs font-semibold px-2 py-0.5 rounded-md',
                        selectedTest.tests_run_count > 5
                          ? 'bg-amber-500/10 text-rose-700 border border-amber-500/30'
                          : 'bg-ink/[0.05] text-ink/80',
                      )}
                    >
                      {selectedTest.tests_run_count} {selectedTest.tests_run_count === 1 ? 'test' : 'tests'}
                    </span>
                  </div>
                  {selectedTest.tests_run_count > 5 && (
                    <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#DDE5DF] bg-stone-50 p-3 text-xs text-ink/75">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Elevated Test Count Notice</p>
                        <p className="mt-0.5 opacity-90">
                          {selectedTest.tests_run_count} signal evaluations have been run against this dataset version. High iteration counts inflate false discovery rates and rank correlation significance. Consider holdout validation before deployment.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* KPI Summary Grid */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-4 transition-colors hover:border-emerald-900/25">
                  <p className="text-[11px] uppercase tracking-wider text-ink/50">
                    <MetricLabel metric="mean_ic">Mean IC ({selectedTest.primary_horizon}d)</MetricLabel>
                  </p>
                  <p className={cn('num mt-1 text-2xl font-bold', selectedTest.mean_ic >= 0 ? 'text-profit' : 'text-loss')}>
                    {selectedTest.mean_ic.toFixed(4)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink/40">Spearman rank corr</p>
                </div>

                <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-4 transition-colors hover:border-emerald-900/25">
                  <p className="text-[11px] uppercase tracking-wider text-ink/50">
                    <MetricLabel metric="ic_t_stat">t-Statistic</MetricLabel>
                  </p>
                  <p className={cn('num mt-1 text-2xl font-bold', Math.abs(selectedTest.ic_t_stat) >= 2 ? 'text-ink' : 'text-ink/60')}>
                    {selectedTest.ic_t_stat.toFixed(2)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink/40">Stdev: {selectedTest.ic_stdev.toFixed(4)}</p>
                </div>

                <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-4 transition-colors hover:border-emerald-900/25">
                  <p className="whitespace-nowrap text-[11px] uppercase tracking-wider text-ink/50">
                    <MetricLabel metric="decay_half_life">Decay Half-Life</MetricLabel>
                  </p>
                  <p className="num mt-1 text-2xl font-bold text-emerald-900 dark:text-emerald-400">
                    {selectedTest.half_life_days > 0 ? (
                      <>
                        {selectedTest.half_life_days.toFixed(1)} <span className="text-sm font-normal text-ink/60">days</span>
                      </>
                    ) : (
                      'N/A'
                    )}
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink/40">Exponential fit (t₁/₂)</p>
                </div>

                <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-4 transition-colors hover:border-emerald-900/25">
                  <p className="text-[11px] uppercase tracking-wider text-ink/50">
                    <MetricLabel metric="quantile_spread">Q{quantileReturns.length || quantileCount} - Q1 Spread</MetricLabel>
                  </p>
                  <p className={cn('num mt-1 text-2xl font-bold', selectedTest.top_bottom_spread >= 0 ? 'text-profit' : 'text-loss')}>
                    {(selectedTest.top_bottom_spread * 10_000).toFixed(0)} <span className="text-xs font-normal text-ink/60">bps</span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink/40">Turnover: {(selectedTest.top_quantile_turnover * 100).toFixed(1)}%</p>
                </div>
              </div>

              {/* Multi-Horizon Decay Section */}
              <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <TrendingUp className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                      Multi-Horizon Decay Curve
                    </h3>
                    <p className="text-xs text-ink/50">
                      Predictive power decay over 1, 5, 10, and 20 trading days: IC(h) ≈ IC₀ · 2^(-h / t₁/₂)
                    </p>
                  </div>
                </div>

                {horizonIcs.length > 0 && (
                  <div className="mt-6 h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={horizonIcs} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
                        <XAxis dataKey="horizon" unit="d" stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} />
                        <YAxis stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} domain={['auto', 'auto']} />
                        <Tooltip
                          contentStyle={colors.tooltip}
                          formatter={(val: unknown) => [typeof val === 'number' ? val.toFixed(4) : String(val), 'Mean IC']}
                          labelFormatter={(label) => `Horizon: ${label} Days`}
                        />
                        <Line
                          type="monotone"
                          dataKey="mean_ic"
                          name="Observed Mean IC"
                          stroke={'#F59E0B'}
                          strokeWidth={2.5}
                          dot={{ fill: '#F59E0B', r: 4 }}
                          activeDot={{ r: 6 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {/* Horizon IC Table */}
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-ink/[0.06] text-[11px] uppercase tracking-wider text-ink/50">
                        <th className="py-2">Horizon</th>
                        <th className="py-2">Mean IC</th>
                        <th className="py-2">IC Stdev</th>
                        <th className="py-2">t-Statistic</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink/[0.04] font-mono">
                      {horizonIcs.map((h) => (
                        <tr key={h.horizon}>
                          <td className="py-2 text-ink font-semibold">{h.horizon} Day{h.horizon > 1 ? 's' : ''}</td>
                          <td className={cn('py-2', h.mean_ic >= 0 ? 'text-profit' : 'text-loss')}>
                            {h.mean_ic.toFixed(4)}
                          </td>
                          <td className="py-2 text-ink/70">{h.ic_stdev.toFixed(4)}</td>
                          <td className="py-2 text-ink/70">{h.ic_t_stat.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Quantile Performance & Turnover */}
              <div className="rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-zinc-900 p-6 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <Layers className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
                      Quantile Spread & Monotonicity
                    </h3>
                    <p className="text-xs text-ink/50">
                      Forward return sorting across quantiles (Q1 lowest score to Q{quantileReturns.length || quantileCount} highest score).
                    </p>
                  </div>
                </div>

                {quantileReturns.length > 0 && (
                  <div className="mt-6 h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={quantileReturns} margin={{ top: 18, right: 20, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
                        <XAxis dataKey="quantile" tickFormatter={(q) => `Q${q}`} stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} />
                        <YAxis stroke={colors.axis} tick={{ fill: colors.tick, fontSize: 11 }} tickFormatter={(v) => `${(v * 100).toFixed(1)}%`} />
                        <Tooltip
                          contentStyle={colors.tooltip}
                          formatter={(v: unknown) => [
                            typeof v === 'number' ? `${(v * 10_000).toFixed(1)} bps (${(v * 100).toFixed(2)}%)` : String(v),
                            'Mean Return',
                          ]}
                          labelFormatter={(label) => `Quantile Q${label}`}
                        />
                        <Bar dataKey="mean_forward_return" radius={[4, 4, 0, 0]}>
                          {quantileReturns.map((entry, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={entry.mean_forward_return >= 0 ? '#F59E0B' : colors.loss}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-ink/[0.06] bg-ink/[0.02] p-3 text-xs">
                    <span className="text-ink/50">
                      <MetricLabel metric="quantile_spread">Top-Minus-Bottom Spread</MetricLabel>
                    </span>
                    <p className="num mt-1 font-mono text-base font-bold text-ink">
                      {(selectedTest.top_bottom_spread * 10_000).toFixed(1)} bps
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink/40">Spread between top and bottom {(quantileReturns.length || quantileCount) === 10 ? 'decile' : 'quintile'} forward returns</p>
                  </div>
                  <div className="rounded-xl border border-ink/[0.06] bg-ink/[0.02] p-3 text-xs">
                    <span className="text-ink/50">
                      <MetricLabel metric="top_quantile_turnover">Top Quantile Turnover</MetricLabel>
                    </span>
                    <p className="num mt-1 font-mono text-base font-bold text-ink">
                      {(selectedTest.top_quantile_turnover * 100).toFixed(1)}%
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink/40">Fraction of constituents replaced each consecutive rebalance date</p>
                  </div>
                </div>
              </div>

              {/* Versioned Reports Panel (M16 Integration) */}
              <SignalTestReportPanel signalTestId={selectedTest.id} refreshKey={reportsRefresh} />
            </>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink/10 bg-white p-12 text-center">
              <FlaskConical className="h-10 w-10 text-ink/30" />
              <h3 className="mt-4 text-sm font-semibold text-ink">Ready to evaluate</h3>
              <p className="mt-1 max-w-sm text-xs text-ink/50">
                Run a signal evaluation using the form on the left, or click a previous run in Recent Evaluations to view its results.
              </p>
              {tests.length > 0 && (
                <button
                  type="button"
                  onClick={() => selectTestId(tests[0].id)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:border-emerald-900/40 hover:text-emerald-900 dark:text-emerald-400"
                >
                  <History className="h-3.5 w-3.5" />
                  View Latest Run ({tests[0].signal_name})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
