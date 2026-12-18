'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Play } from 'lucide-react';
import { runBenchmark } from '@/lib/api';
import { BASELINE, HEADLINE, pps } from '@/lib/baseline';
import { SAMPLE_CSV } from '@/lib/portfolio';
import { useAuth } from '@/lib/auth';
import { useEngineHealth } from '@/lib/useEngineHealth';
import { cn, formatCompact, formatDuration } from '@/lib/utils';
import { Spinner } from '@/components/ui/primitives';
import { useLaunchStudio } from './Header';

type Metric = 'throughput' | 'time' | 'memory';

const TABS: { value: Metric; short: string; long: string }[] = [
  { value: 'throughput', short: 'Throughput', long: 'Throughput (paths/sec)' },
  { value: 'time', short: 'Time', long: 'Execution Time (ms)' },
  { value: 'memory', short: 'Memory', long: 'Memory Usage (MB)' },
];

const SUB: Record<Metric, string> = {
  throughput: 'Simulated paths per second (higher is better)',
  time: 'Median wall time per 99% VaR run, log scale (lower is better)',
  memory: 'Whole-process peak RSS per run (lower is better)',
};

const fmt = (m: Metric, v: number) =>
  m === 'throughput'
    ? formatCompact(v)
    : m === 'time'
      ? v < 1
        ? `${(v * 1000).toFixed(0)}µs`
        : `${v.toFixed(v < 10 ? 2 : 1)}ms`
      : `${v.toFixed(1)}MB`;

export function Benchmarks() {
  const engine = useEngineHealth();
  const { isAuthenticated, openAuthModal } = useAuth();
  const launch = useLaunchStudio();
  const [metric, setMetric] = useState<Metric>('throughput');
  const [live, setLive] = useState<Record<number, number> | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const data = useMemo(
    () =>
      BASELINE.rows.map((r) => {
        const rustMs = live?.[r.paths] ?? r.rust_ms;
        const v = (ms: number, mb: number) => (metric === 'throughput' ? pps(r.paths, ms) : metric === 'time' ? ms : mb);
        return {
          label: formatCompact(r.paths, 0).toUpperCase(),
          rust: v(rustMs, r.rust_mem_mb),
          numpy: v(r.numpy_ms, r.numpy_mem_mb),
        };
      }),
    [metric, live],
  );

  const measureLive = async () => {
    setRunning(true);
    setError('');
    try {
      const out: Record<number, number> = {};
      for (const r of BASELINE.rows) {
        const reps = r.paths >= 1_000_000 ? 2 : 3;
        const b = await runBenchmark({ portfolio_csv: SAMPLE_CSV, simulations: r.paths, repetitions: reps, warmups: 1 });
        out[r.paths] = Math.min(...b.benchmarks.filter((x) => x.status === 'available').map((x) => x.latency_ms.p50));
        setLive({ ...out });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benchmark failed');
    } finally {
      setRunning(false);
    }
  };

  const log = metric === 'time';
  const minV = Math.min(...data.flatMap((d) => [d.rust, d.numpy]));
  const logFloor = 10 ** Math.floor(Math.log10(minV));
  const rustLabel = live ? 'SpectraLabs (Rust) · your engine, live' : 'SpectraLabs (Rust)';

  return (
    <>
      {/* Chapter IV (Warm Ivory): Honest Engine Benchmarks */}
      <section id="benchmarks" className="scroll-mt-20 bg-[#F4F0E8] py-24 text-[#111115] lg:py-36">
        <div className="mx-auto grid max-w-[1380px] gap-14 px-6 sm:px-10 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 lg:col-span-5">
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-[#8B6F3D]" aria-hidden />
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#8B6F3D]">
                04 / Engine Benchmarks
              </p>
            </div>
            <h2 className="mt-5 text-[2.2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#111115] sm:text-[2.85rem]">
              Real performance.{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#8B6F3D]">
                Measured honestly.
              </span>
            </h2>
            <p className="mt-5 text-[15.5px] leading-7 text-[#111115]/75">
              Same VaR kernel, same machine:{' '}
              <strong className="font-semibold text-[#111115]">
                {HEADLINE.speedupVsNumpy.toFixed(1)}× faster
              </strong>{' '}
              than vectorised NumPy at {formatCompact(HEADLINE.largestPaths, 0)} paths, using{' '}
              <strong className="font-semibold text-[#111115]">
                {HEADLINE.memoryRatio.toFixed(1)}× less memory
              </strong>
              . A 10k-path VaR runs in {HEADLINE.smallMs ? formatDuration(HEADLINE.smallMs) : '—'}.
            </p>
            <p className="mt-3 text-xs leading-5 text-[#111115]/55">
              NumPy runs compiled C for this kernel, so the gap is honest rather than dramatic. Parallel speed-up grows
              with core count.
            </p>
            <Link
              href="/studio?tab=benchmark"
              className="mt-8 inline-flex items-center gap-2 rounded-full border border-[#111115]/20 px-6 py-3 text-xs font-semibold text-[#111115] transition hover:border-[#8B6F3D] hover:text-[#8B6F3D]"
            >
              View Full Benchmarks <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="min-w-0 border-t border-[#111115]/15 pt-8 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-12 lg:pt-0">
            <div className="flex flex-col justify-between gap-4 border-b border-[#111115]/12 pb-5 xl:flex-row xl:items-center">
              <div>
                <h3 className="text-base font-semibold text-[#111115]">
                  {metric === 'throughput'
                    ? 'Monte Carlo Throughput Comparison'
                    : metric === 'time'
                      ? 'Monte Carlo Execution Time'
                      : 'Monte Carlo Memory Usage'}
                </h3>
                <p className="mt-0.5 text-xs text-[#111115]/55">{SUB[metric]}</p>
              </div>

              <div
                role="radiogroup"
                aria-label="bench-metric"
                className="inline-flex self-start rounded-full border border-[#111115]/15 bg-[#EAE4D7] p-1"
              >
                {TABS.map((t) => {
                  const active = t.value === metric;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setMetric(t.value)}
                      className={cn(
                        'rounded-full px-3.5 py-1 text-[11px] font-semibold transition-all',
                        active ? 'bg-[#111115] text-[#F4F0E8]' : 'text-[#111115]/60 hover:text-[#111115]',
                      )}
                    >
                      <span className="sm:hidden">{t.short}</span>
                      <span className="hidden sm:inline">{t.long}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#111115]/75">
              <span className="flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded-sm bg-[#8B6F3D]" />
                {rustLabel}
              </span>
              <span className="flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded-sm bg-[#111115]/35" />
                Python (NumPy {BASELINE.host.numpy})
              </span>
            </div>

            <div className="mt-4 h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 24, right: 8, bottom: 4, left: 0 }} barGap={6} barCategoryGap="24%">
                  <CartesianGrid stroke="rgba(17, 17, 21, 0.08)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: 'rgba(17, 17, 21, 0.65)', fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: 'rgba(17, 17, 21, 0.16)' }}
                  />
                  <YAxis
                    scale={log ? 'log' : 'linear'}
                    domain={log ? [logFloor, 'auto'] : [0, 'auto']}
                    allowDataOverflow
                    tick={{ fill: 'rgba(17, 17, 21, 0.55)', fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={56}
                    tickFormatter={(v: number) => fmt(metric, v)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(17, 17, 21, 0.04)' }}
                    contentStyle={{
                      backgroundColor: '#111115',
                      border: '1px solid rgba(200, 169, 110, 0.35)',
                      borderRadius: '10px',
                      color: '#F4F0E8',
                      fontSize: '12px',
                    }}
                    formatter={(v, n) => [fmt(metric, Number(v)), n === 'rust' ? rustLabel : 'NumPy']}
                    labelFormatter={(l) => `${l} paths`}
                  />
                  <Bar dataKey="rust" fill="#8B6F3D" radius={[3, 3, 0, 0]} animationDuration={700}>
                    <LabelList
                      dataKey="rust"
                      position="top"
                      formatter={(v: unknown) => fmt(metric, Number(v))}
                      style={{ fill: '#8B6F3D', fontSize: 11, fontWeight: 600 }}
                    />
                  </Bar>
                  <Bar dataKey="numpy" fill="rgba(17, 17, 21, 0.28)" radius={[3, 3, 0, 0]} animationDuration={700}>
                    <LabelList
                      dataKey="numpy"
                      position="top"
                      formatter={(v: unknown) => fmt(metric, Number(v))}
                      style={{ fill: 'rgba(17, 17, 21, 0.6)', fontSize: 11 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#111115]/12 pt-4">
              <p className="text-[11px] leading-4 text-[#111115]/55">
                Reference run · {BASELINE.host.cpu}, {BASELINE.host.threads} threads · {BASELINE.measured} ·{' '}
                <code className="font-mono">web/bench/bench_baseline.py</code>
                {live && <span className="text-[#8B6F3D]"> · Rust bars now from your engine; NumPy stays reference</span>}
                {error && <span className="text-[#9F1239]"> · {error}</span>}
              </p>

              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={measureLive}
                  disabled={engine.status !== 'online' || running || metric === 'memory'}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border border-[#111115]/20 px-4 py-1.5 text-xs font-semibold text-[#111115] transition hover:border-[#8B6F3D] hover:text-[#8B6F3D] disabled:opacity-45',
                    metric === 'memory' && 'hidden',
                  )}
                  title={engine.status !== 'online' ? 'Start the engine to measure live' : undefined}
                >
                  {running ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} Measure Rust live
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal('signup')}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border border-[#111115]/20 px-4 py-1.5 text-xs font-semibold text-[#111115] transition hover:border-[#8B6F3D] hover:text-[#8B6F3D]',
                    metric === 'memory' && 'hidden',
                  )}
                >
                  <Play className="h-3.5 w-3.5" /> Sign up to measure live
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Chapter V (Deep Charcoal): Editorial Closing Composition */}
      <section className="bg-[#09090C] py-28 text-[#F4F0E8] lg:py-36">
        <div className="mx-auto flex max-w-[1380px] flex-col items-start justify-between gap-12 px-6 sm:px-10 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-[#C8A96E]" aria-hidden />
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#C8A96E]">
                05 / Get Started
              </p>
            </div>
            <h2 className="mt-5 text-[2.4rem] font-semibold leading-[1.04] tracking-[-0.035em] text-[#F4F0E8] sm:text-[3.5rem]">
              Built for those who validate{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#C8A96E]">
                before
              </span>{' '}
              they allocate.
            </h2>
            <p className="mt-5 max-w-xl text-[15.5px] leading-7 text-[#A1A1AA]">
              Begin on the free tier with interactive backtesting, statistical validation, and Learning Center modules—or
              launch Quant Studio directly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={launch}
              className="group inline-flex items-center gap-3 rounded-full bg-[#F4F0E8] px-7 py-3.5 text-sm font-semibold text-[#09090C] transition-all hover:bg-[#C8A96E] active:scale-[0.98]"
            >
              Launch Quant Studio
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
            </button>
            <Link
              href="/learn"
              className="inline-flex items-center rounded-full border border-[#F4F0E8]/20 px-6 py-3.5 text-sm font-medium text-[#F4F0E8] transition hover:border-[#C8A96E] hover:text-[#C8A96E]"
            >
              Learning Center
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
