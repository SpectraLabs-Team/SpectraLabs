'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, CheckCircle2, Copy, Cpu, Download, Gauge, Info, Lock, MemoryStick, Play, RotateCcw, Server, Square, Zap } from 'lucide-react';
import { BENCHMARK_PATH_BUDGET, getCpuTelemetry, runBenchmark } from '@/lib/api';
import { cancelJob, createJob, waitForJob, type Job, type JobResult, type JobStatus } from '@/lib/jobs';
import type { BenchmarkResult, CpuTelemetry } from '@/lib/types';
import { cn, formatBytes, formatCompact, formatDuration } from '@/lib/utils';
import { Badge, ErrorNote, Segmented, Spinner } from '@/components/ui/primitives';
import { chartColors, useTheme } from '@/lib/theme';
import { usePortfolio } from './PortfolioContext';
import { InfoTip } from '@/components/ui/MetricInfo';

const SIZES = [10_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];
const WARMUPS = 1;
/** Peak loss buffers per path: kernel output + collected losses + sorted copy for the quantile, 8 bytes each. */
const BYTES_PER_PATH = 24;

/** As many repetitions as fit the API's 10M total-path budget, at most 5. */
const repsFor = (n: number) => Math.max(1, Math.min(5, Math.floor(BENCHMARK_PATH_BUDGET / (3 * n)) - WARMUPS));

function niceCeil(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

function ThroughputGauge({ label, value, max, color, detail }: { label: string; value: number | null; max: number; color: string; detail: string }) {
  const frac = value ? Math.min(1, value / max) : 0;
  const r = 70;
  const len = Math.PI * r;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 180 104" className="w-full max-w-[220px]" role="img" aria-label={`${label}: ${value ? formatCompact(value) : 'no data'} paths per second`}>
        <path d="M20 94 A70 70 0 0 1 160 94" fill="none" className="stroke-ink/[0.08]" strokeWidth="12" strokeLinecap="round" />
        <motion.path
          d="M20 94 A70 70 0 0 1 160 94"
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={len}
          initial={{ strokeDashoffset: len }}
          animate={{ strokeDashoffset: len * (1 - frac) }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: `drop-shadow(0 0 6px ${color}88)` }}
        />
        <text x="90" y="78" textAnchor="middle" className="fill-ink font-mono tabular-nums text-[22px] font-semibold">
          {value ? formatCompact(value) : '—'}
        </text>
        <text x="90" y="96" textAnchor="middle" className="fill-ink/50 font-mono text-[9px]">
          paths / sec
        </text>
      </svg>
      <p className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-ink/90">{label} <InfoTip metric="paths_per_second" label={`${label} paths per second`} /></p>
      <p className="text-[11px] text-ink/50">{detail}</p>
    </div>
  );
}

export function BenchmarkLab() {
  const { theme } = useTheme();
  const cc = chartColors(theme);
  const isDark = theme === 'dark';
  const tickColor = isDark ? '#94a3b8' : '#475569';
  const tooltipInk = isDark ? '#e2e8f0' : '#0f172a';
  const COLORS = { CPU: '#6D28D9', Parallel: '#047857' };
  const { csv, engine, positions } = usePortfolio();
  const online = engine.status === 'online';
  const [host, setHost] = useState<CpuTelemetry | null>(null);
  const [results, setResults] = useState<Record<number, BenchmarkResult>>({});
  const [sizeErrors, setSizeErrors] = useState<Record<number, string>>({});
  const [current, setCurrent] = useState<number | null>(null);
  const [activeJob, setActiveJob] = useState<Job<BenchmarkResult> | null>(null);
  const [jobStatus, setJobStatus] = useState<JobStatus | null>(null);
  const [error, setError] = useState('');
  const [scale, setScale] = useState<'linear' | 'log'>('log');
  const [syncFallback, setSyncFallback] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const abortRef = useRef(false);
  const syncAbortRef = useRef<AbortController | null>(null);
  const pickupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current = true;
      syncAbortRef.current?.abort();
      if (pickupTimerRef.current) clearTimeout(pickupTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (online) getCpuTelemetry().then(setHost).catch(() => setHost(null));
  }, [online]);

  const runSizes = async (sizes: number[], clearExisting: boolean) => {
    abortRef.current = false;
    syncAbortRef.current?.abort();
    if (pickupTimerRef.current) clearTimeout(pickupTimerRef.current);
    setSyncFallback(false);
    setError('');
    if (clearExisting) {
      setResults({});
      setSizeErrors({});
    } else {
      setSizeErrors((prev) => {
        const next = { ...prev };
        for (const n of sizes) delete next[n];
        return next;
      });
    }
    setActiveJob(null);
    setJobStatus(null);
    let useSyncDirect = false;
    let hadFallback = false;
    let hadFailure = false;

    const runSync = async (n: number) => {
      const controller = new AbortController();
      syncAbortRef.current = controller;
      try {
        return await runBenchmark(
          { portfolio_csv: csv, simulations: n, repetitions: repsFor(n), warmups: WARMUPS },
          controller.signal,
        );
      } finally {
        if (syncAbortRef.current === controller) syncAbortRef.current = null;
      }
    };

    for (const n of sizes) {
      if (abortRef.current) break;
      setCurrent(n);
      try {
        let benchReport: BenchmarkResult | null = null;
        if (useSyncDirect) {
          benchReport = await runSync(n);
        } else {
          try {
            const job = await createJob<BenchmarkResult>({
              kind: 'benchmark',
              payload: { portfolio_csv: csv, simulations: n, repetitions: repsFor(n), warmups: WARMUPS },
            });
            setActiveJob(job);
            setJobStatus(job.status);

            const pickupPromise = waitForJob<BenchmarkResult>(job.id, {
              timeoutMs: 15 * 60_000,
              onUpdate: setActiveJob,
            });

            const timeoutOrPickup = await Promise.race([
              pickupPromise,
              new Promise<null>((resolve) => {
                pickupTimerRef.current = setTimeout(() => resolve(null), 3500);
              }),
            ]);
            if (pickupTimerRef.current) {
              clearTimeout(pickupTimerRef.current);
              pickupTimerRef.current = null;
            }

            if (timeoutOrPickup !== null) {
              const finished = timeoutOrPickup;
              setJobStatus(finished.status);
              if (finished.status === 'cancelled') break;
              if (finished.status !== 'succeeded' || !finished.result) throw new Error(finished.error || 'Benchmark job failed');
              const res = finished.result as (JobResult<BenchmarkResult> & Partial<BenchmarkResult>) | null;
              benchReport = res?.report ?? (res as BenchmarkResult);
            } else {
              if (abortRef.current) break;
              useSyncDirect = true;
              hadFallback = true;
              setSyncFallback(true);
              setActiveJob(null);
              setJobStatus(null);
              cancelJob(job.id).catch(() => {});
              benchReport = await runSync(n);
            }
          } catch {
            if (abortRef.current) break;
            useSyncDirect = true;
            hadFallback = true;
            setSyncFallback(true);
            setActiveJob(null);
            setJobStatus(null);
            benchReport = await runSync(n);
          }
        }

        if (abortRef.current) break;
        if (benchReport) {
          setResults((s) => ({ ...s, [n]: benchReport! }));
          setSizeErrors((s) => {
            if (!(n in s)) return s;
            const next = { ...s };
            delete next[n];
            return next;
          });
        }
        setActiveJob(null);
      } catch (e) {
        if (abortRef.current) break;
        hadFailure = true;
        const msg = e instanceof Error ? e.message : 'Benchmark failed';
        setSizeErrors((s) => ({ ...s, [n]: msg }));
        setError((prev) => prev || `${formatCompact(n, 0)}: ${msg}`);
      }
    }
    setCurrent(null);
    if (!hadFailure && !abortRef.current && hadFallback) {
      setSyncFallback(false);
    }
  };

  const sweep = () => runSizes(SIZES, true);
  const failedSizes = SIZES.filter((n) => sizeErrors[n]);
  const retryFailed = () => {
    if (failedSizes.length) runSizes(failedSizes, false);
  };

  const cancelSweep = async () => {
    abortRef.current = true;
    syncAbortRef.current?.abort();
    syncAbortRef.current = null;
    if (pickupTimerRef.current) {
      clearTimeout(pickupTimerRef.current);
      pickupTimerRef.current = null;
    }
    if (!activeJob) {
      setCurrent(null);
      return;
    }
    try {
      setActiveJob(await cancelJob(activeJob.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel benchmark');
    }
  };

  const done = SIZES.filter((n) => results[n]);
  const series = useMemo(
    () =>
      SIZES.filter((n) => results[n]).map((n) => {
        const b = results[n].benchmarks;
        const cpu = b.find((x) => x.requested_backend === 'CPU');
        const par = b.find((x) => x.requested_backend === 'Parallel');
        return { paths: n, label: formatCompact(n, 0), CPU: cpu?.latency_ms.p50 ?? null, Parallel: par?.latency_ms.p50 ?? null, cpuPps: cpu?.paths_per_second ?? 0, parPps: par?.paths_per_second ?? 0 };
      }),
    [results],
  );
  const largest = done.length ? results[done[done.length - 1]] : null;
  const last = series[series.length - 1];
  const gaugeMax = niceCeil(Math.max(1, ...series.map((s) => Math.max(s.cpuPps, s.parPps))) * 1.15);
  const running = current !== null;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
              <Cpu className="h-3.5 w-3.5" />
              Compute &amp; Execution Performance
            </div>
            <h2 className="mt-1 text-xl font-semibold text-ink">Hardware Benchmarks</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-ink/65">
              Compare single-threaded CPU vs parallel all-core Monte Carlo VaR latency across 10K–1M paths on this host.
            </p>
          </div>
          <Badge tone={online ? 'profit' : 'neutral'}>{online ? 'Engine Online' : 'Engine Offline'}</Badge>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <section data-tour="benchmark-chart" className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-ink">Latency vs path count</h2>
              <p className="mt-0.5 text-xs text-ink/50">median engine wall time per VaR run · {positions.length}-position book · lower is better</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Segmented label="bench-scale" value={scale} onChange={setScale} size="sm" options={[{ value: 'log', label: 'log' }, { value: 'linear', label: 'linear' }]} />
              {running ? (
                <button type="button" onClick={cancelSweep} className="btn-secondary px-3 py-1.5 text-xs">
                  <Square className="h-3.5 w-3.5" /> Cancel
                </button>
              ) : null}
              {!running && failedSizes.length > 0 && (
                <button
                  type="button"
                  onClick={retryFailed}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry failed ({failedSizes.length})
                </button>
              )}
              {done.length > 0 && (
                <>
                <button
                  type="button"
                  onClick={() => {
                    const rows = [['paths', 'cpu_p50_ms', 'parallel_p50_ms', 'cpu_pps', 'parallel_pps'].join(',')];
                    for (const s of series) {
                      rows.push([s.paths, s.CPU ?? '', s.Parallel ?? '', s.cpuPps, s.parPps].join(','));
                    }
                    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'hardware-benchmark-results.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), host, results }, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'hardware-benchmark-results.json';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40"
                >
                  <Download className="h-3.5 w-3.5" /> Export JSON
                </button>
                </>
              )}
              <button type="button" onClick={sweep} disabled={!online || running} className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-700 dark:hover:bg-emerald-600">
                {running ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {running ? `Running ${formatCompact(current!, 0)}…` : done.length ? 'Re-run sweep' : 'Run sweep'}
              </button>
            </div>
          </div>

          {running && activeJob && (
            <div className="mt-3" aria-live="polite">
              <div className="flex justify-between text-[11px] text-ink/55">
                <span>
                  Job {activeJob.id.slice(0, 8)} ·{' '}
                  {activeJob.cancel_requested && !['cancelled', 'succeeded', 'failed'].includes(jobStatus ?? activeJob.status)
                    ? 'cancelling'
                    : (jobStatus ?? activeJob.status)}
                </span>
                <span>{Math.round(activeJob.progress * 100)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/5">
                <div className="h-full rounded-full bg-emerald-700 transition-[width]" style={{ width: `${Math.max(0, Math.min(100, activeJob.progress * 100))}%` }} />
              </div>
            </div>
          )}

          {syncFallback && (
            <div role="status" className="mt-3 flex items-center gap-2 rounded-lg border border-ink/10 bg-canvas/50 px-3 py-1.5 text-[11px] text-ink/65">
              <Info className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>Worker queue unavailable — running directly on the API engine (synchronous fallback).</span>
            </div>
          )}

          <div className="mt-4 flex gap-1.5">
            {SIZES.map((n) => (
              <div key={n} className="flex-1" title={sizeErrors[n] ? `Failed: ${sizeErrors[n]}` : undefined}>
                <div className={cn('h-1 rounded-full transition-colors', results[n] ? 'bg-emerald-700' : sizeErrors[n] ? 'bg-red-500/80' : current === n ? 'animate-pulse bg-emerald-700/50' : 'bg-ink/[0.07]')} />
                <p className={cn('num tabular-nums mt-1 text-center text-[10px]', sizeErrors[n] ? 'text-red-600 dark:text-red-400' : 'text-ink/40')}>{formatCompact(n, 0)}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 h-[270px] [&_.recharts-tooltip-item]:!text-inherit [&_.recharts-tooltip-label]:!text-inherit" style={{ color: tooltipInk }}>
            {series.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 14, right: 12, bottom: 8, left: 0 }}>
                  <CartesianGrid stroke={cc.grid} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} tickLine={false} axisLine={{ stroke: cc.axis }} />
                  <YAxis
                    scale={scale}
                    domain={
                      scale === 'log'
                        ? [(dataMin: number) => Math.max(0.1, dataMin * 0.8), (dataMax: number) => dataMax * 1.2]
                        : [0, (dataMax: number) => Math.max(1, dataMax * 1.15)]
                    }
                    allowDecimals={false}
                    allowDataOverflow={false}
                    tickFormatter={(v: number) => (v < 1 ? `${(v * 1000).toFixed(0)}µs` : `${v.toFixed(v < 10 ? 1 : 0)}ms`)}
                    tick={{ fill: tickColor, fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{ ...cc.tooltip, color: tooltipInk }}
                    labelStyle={{ color: tooltipInk, fontWeight: 600 }}
                    itemStyle={{ color: tooltipInk }}
                    formatter={(v, name) => [formatDuration(Number(v)), name]}
                    labelFormatter={(l) => `${l} paths`}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: tickColor }} />
                  <Line type="monotone" dataKey="CPU" name="CPU · 1 thread" stroke={COLORS.CPU} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} isAnimationActive={false} />
                  <Line type="monotone" dataKey="Parallel" name="Parallel · all cores" stroke={COLORS.Parallel} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-ink/50">
                {running ? (
                  <>
                    <Spinner /> Timing the first size…
                  </>
                ) : online ? (
                  <>Run a sweep from 10k to 1M paths. Each size times CPU, Parallel, and CUDA (Institutional Quant Paid Tier).</>
                ) : (
                  <>Start the engine to benchmark your hardware.</>
                )}
              </div>
            )}
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
        </section>

        <section className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Server className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> Host
          </h2>
          {host ? (
            <dl className="mt-4 space-y-3 text-sm">
              {[
                ['Logical threads', host.cpu_threads],
                ['Physical cores', host.cpu_cores],
                ['Memory', host.memory_total_gb > 0 ? `${host.memory_used_gb.toFixed(1)} / ${host.memory_total_gb.toFixed(1)} GB` : host.source === 'unavailable' ? 'Unavailable' : 'Available (Host Managed)'],
                ['CPU load', host.cpu_utilization > 0 ? `${host.cpu_utilization.toFixed(1)}%` : host.source === 'unavailable' ? 'Unavailable' : 'Active (Ready)'],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex justify-between gap-3">
                  <dt className="text-ink/50">{k}</dt>
                  <dd className="num tabular-nums text-ink/90">{v}</dd>
                </div>
              ))}
            </dl>
          ) : online ? (
            <div role="status" aria-label="Loading host telemetry" className="mt-4 space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-4 animate-pulse rounded bg-ink/[0.06]" />
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink/50">Host telemetry needs the engine.</p>
          )}
          <div className="mt-5 rounded-lg border border-ink/[0.07] bg-canvas/60 p-3 text-[11.5px] leading-5 text-ink/50">
            <p>
              <span className="text-ink/75">Parallel</span> splits paths into fixed seeded chunks, so its results are identical on any thread count. On small runs, thread start-up can make it slower than CPU, which is why <span className="font-mono">auto</span> picks CPU there.
            </p>
          </div>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Gauge className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> Throughput
            </h2>
            {last && <span className="num tabular-nums text-[11px] text-ink/50">at {last.label} paths</span>}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4">
            <ThroughputGauge label="CPU" value={last?.cpuPps ?? null} max={gaugeMax} color={COLORS.CPU} detail="single-threaded reference" />
            <ThroughputGauge label="Parallel" value={last?.parPps ?? null} max={gaugeMax} color={COLORS.Parallel} detail={host ? `${host.cpu_threads} threads` : 'all cores'} />
          </div>
          {series.length > 0 && (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[420px] text-[12px]">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wider text-ink/40">
                    <th className="py-1.5 text-left font-medium">Paths</th>
                    <th className="py-1.5 text-right font-medium"><span className="inline-flex items-center gap-1">CPU p50 <InfoTip metric="latency_p50" label="CPU p50" /></span></th>
                    <th className="py-1.5 text-right font-medium"><span className="inline-flex items-center gap-1">Parallel p50 <InfoTip metric="latency_p50" label="Parallel p50" /></span></th>
                    <th className="py-1.5 text-right font-medium"><span className="inline-flex items-center gap-1">Speed-up <InfoTip metric="parallel_speedup" label="Speed-up" /></span></th>
                  </tr>
                </thead>
                <tbody className="num tabular-nums">
                  {series.map((s) => {
                    const up = s.CPU && s.Parallel ? s.CPU / s.Parallel : null;
                    return (
                      <tr key={s.paths} className="border-t border-ink/[0.04]">
                        <td className="py-1.5 text-ink/75">{s.paths.toLocaleString()}</td>
                        <td className="py-1.5 text-right text-ink/60">{s.CPU !== null ? formatDuration(s.CPU) : '—'}</td>
                        <td className="py-1.5 text-right text-ink/60">{s.Parallel !== null ? formatDuration(s.Parallel) : '—'}</td>
                        <td className={cn('py-1.5 text-right', up && up >= 1 ? 'text-profit' : 'text-caution')}>{up ? `${up.toFixed(2)}×` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <MemoryStick className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> Memory footprint
          </h2>
          <p className="mt-1 text-[11.5px] leading-5 text-ink/50">
            Estimated peak loss buffers: {BYTES_PER_PATH} B/path (kernel output, collected losses and the sorted copy for the quantile, 8 bytes each). Derived from the engine code, not measured.
          </p>
          <ul className="mt-4 space-y-2.5">
            {SIZES.map((n) => {
              const bytes = n * BYTES_PER_PATH;
              const frac = bytes / (SIZES[SIZES.length - 1] * BYTES_PER_PATH);
              return (
                <li key={n} className="grid grid-cols-[52px_1fr_64px] items-center gap-3 text-[12px]">
                  <span className="num tabular-nums text-ink/60">{formatCompact(n, 0)}</span>
                  <div className="h-1.5 overflow-hidden rounded-full bg-ink/5">
                    <motion.div className="h-full rounded-full bg-gradient-to-r from-emerald-800 to-emerald-500 dark:from-emerald-600 dark:to-emerald-400" initial={{ width: 0 }} animate={{ width: `${Math.max(2, frac * 100)}%` }} transition={{ duration: 0.6 }} />
                  </div>
                  <span className="num tabular-nums text-right text-ink/75">{formatBytes(bytes)}</span>
                </li>
              );
            })}
          </ul>
          {host && (
            <p className="num tabular-nums mt-4 text-[11px] text-ink/50">
              1M paths ≈ {formatBytes(1_000_000 * BYTES_PER_PATH)}
              {host.memory_total_gb > 0
                ? ` = ${((1_000_000 * BYTES_PER_PATH) / (host.memory_total_gb * 1024 ** 3) * 100).toFixed(2)}% of host RAM`
                : ''}
            </p>
          )}
        </section>
      </div>

      <section data-tour="benchmark-detail" className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/[0.06] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              {largest ? `Backend detail · ${largest.simulations.toLocaleString()} paths` : 'Backend detail'}
            </h2>
            <p className="mt-0.5 text-xs text-ink/50">
              {largest
                ? `${largest.requested_repetitions} timed runs after ${largest.warmups} warm-up · requested backend → backend that ran`
                : 'Run a sweep to compare CPU, Parallel, and CUDA backend latency percentiles.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {largest && (
              <button
                type="button"
                onClick={() => {
                  const header = '| Backend | Min | p50 | p95 | p99 | Max | Paths/s | Status |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |';
                  const rows = largest.benchmarks.map((b) =>
                    `| ${b.requested_backend}${b.backend !== b.requested_backend ? ` → ${b.backend}` : ''} | ${formatDuration(b.latency_ms.min)} | ${formatDuration(b.latency_ms.p50)} | ${formatDuration(b.latency_ms.p95)} | ${formatDuration(b.latency_ms.p99)} | ${formatDuration(b.latency_ms.max)} | ${formatCompact(b.paths_per_second)} | ${b.status} |`,
                  );
                  navigator.clipboard?.writeText([header, ...rows].join('\n')).catch(() => {});
                  setCopiedMd(true);
                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                  copyTimerRef.current = setTimeout(() => setCopiedMd(false), 2000);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink hover:border-emerald-900/40 dark:bg-canvas dark:hover:border-emerald-400/40"
              >
                {copiedMd ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedMd ? 'Copied!' : 'Copy Markdown'}
              </button>
            )}
            <Zap className="h-4 w-4 text-ink/40" />
          </div>
        </div>
        {largest ? (
          <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-wider text-ink/50">
                  <th className="px-5 py-2.5 font-medium">Backend</th>
                  {['min', 'p50', 'p95', 'p99', 'max', 'compute p50', 'paths/s'].map((h) => (
                    <th key={h} className="px-3 py-2.5 text-right font-medium">
                      {h}
                    </th>
                  ))}
                  <th className="px-5 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="num tabular-nums text-[12.5px]">
                {largest.benchmarks.map((b) => (
                  <tr key={b.requested_backend} className={cn('border-t border-ink/[0.04]', b.status === 'fallback' && 'text-ink/50')}>
                    <td className="px-5 py-2.5 font-sans text-ink/90">
                      <span className="flex items-center gap-2">
                        <Cpu className="h-3.5 w-3.5 text-ink/50" />
                        {b.requested_backend}
                        {b.backend !== b.requested_backend && <span className="text-ink/50">→ {b.backend}</span>}
                      </span>
                    </td>
                    {[b.latency_ms.min, b.latency_ms.p50, b.latency_ms.p95, b.latency_ms.p99, b.latency_ms.max, b.compute_ms.p50].map((v, i) => (
                      <td key={i} className="px-3 py-2.5 text-right">
                        {formatDuration(v)}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right text-ink/90">{formatCompact(b.paths_per_second)}</td>
                    <td className="px-5 py-2.5 text-right">
                      {b.status === 'available' ? (
                        <Badge tone="profit">
                          <CheckCircle2 className="h-3 w-3" /> available
                        </Badge>
                      ) : (
                        <Badge tone="accent">
                          <Lock className="h-3 w-3" /> Paid Tier
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.06] px-5 py-3 text-[11px] text-ink/55">
            <span>
              <strong>CUDA GPU Acceleration</strong> is reserved for the <strong>Institutional Quant</strong> paid tier. Standard runs execute on multi-core Parallel CPU.
            </span>
            <Link href="/settings/billing" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
              Upgrade for CUDA GPU →
            </Link>
          </div>
          </>
        ) : (
          <div className="px-5 py-6 text-center text-xs text-ink/50">
            No completed sweep yet. Timing percentiles will appear here once the first path size finishes.
          </div>
        )}
      </section>
    </div>
  );
}
