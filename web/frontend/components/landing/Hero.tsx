'use client';

import Link from 'next/link';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useRef } from 'react';
import { SAMPLE_CSV, parseCsv } from '@/lib/portfolio';
import { formatCurrency } from '@/lib/utils';
import { useLaunchStudio } from './Header';
import { QuantitativeManifold3D } from './QuantitativeManifold3D';

const SAMPLE_POSITIONS = parseCsv(SAMPLE_CSV).positions;

const TICKER_ITEMS: { sym: string; price: string; delta: string; up: boolean }[] = [
  ...SAMPLE_POSITIONS.slice(0, 4).map((p, idx) => {
    const deltas = ['+0.85%', '+2.65%', '+0.92%', '-0.41%'];
    const ups = [true, true, true, false];
    return {
      sym: p.symbol,
      price: formatCurrency(p.price),
      delta: deltas[idx % deltas.length],
      up: ups[idx % ups.length],
    };
  }),
  { sym: 'US10Y', price: '4.28%', delta: '-0.03', up: false },
  { sym: 'VIX', price: '14.62', delta: '-1.14%', up: false },
  { sym: 'DXY', price: '104.18', delta: '+0.22%', up: true },
];

export function Hero() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const launch = useLaunchStudio();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const textY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [0, 64]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.72], reduce ? [1, 1] : [1, 0.12]);

  const reveal = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 24 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.85, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <section
      ref={sectionRef}
      className="dark relative isolate flex min-h-[720px] flex-col justify-between overflow-hidden bg-[#09090C] text-[#F4F0E8] lg:min-h-[100svh]"
    >
      {/* Subtle architectural coordinate hairlines */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-30 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #F4F0E8 1px, transparent 1px), linear-gradient(to bottom, #F4F0E8 1px, transparent 1px)',
          backgroundSize: '88px 88px',
        }}
      />

      {/* 3D Volatility Skew Surface, Market Pillars & Multi-Horizon Trajectories */}
      <QuantitativeManifold3D className="pointer-events-none absolute inset-0 -z-20" />

      {/* Editorial directional vignette keeping left typography sharp */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(9,9,12,0.95)_0%,rgba(9,9,12,0.80)_38%,rgba(9,9,12,0.16)_74%,rgba(9,9,12,0.58)_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-36 bg-gradient-to-t from-[#09090C] to-transparent"
      />

      {/* Main Editorial Composition */}
      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative mx-auto flex w-full max-w-[1380px] flex-1 flex-col justify-center px-6 pb-8 pt-28 sm:px-10 lg:pt-32"
      >
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <motion.div {...reveal(0)} className="flex items-center gap-3.5">
              <span className="h-px w-10 bg-[#C8A96E]" aria-hidden />
              <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-[#C8A96E]">
                00 / SpectraLabs — Quantitative Research &amp; Risk Engine
              </p>
            </motion.div>

            <motion.h1
              {...reveal(0.08)}
              className="mt-7 text-[2.75rem] font-semibold leading-[0.98] tracking-[-0.035em] text-[#F4F0E8] sm:text-[4.1rem] lg:text-[5.15rem]"
            >
              Precision{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic tracking-[-0.015em] text-[#C8A96E]">
                validation
              </span>
              <br />
              for systematic{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic tracking-[-0.015em] text-[#F4F0E8]">
                alpha.
              </span>
            </motion.h1>

            <motion.p
              {...reveal(0.16)}
              className="mt-7 max-w-[540px] text-[15.5px] leading-7 text-[#A1A1AA] sm:text-[16.5px]"
            >
              Research, backtest, and statistically stress-test quantitative strategies in a deterministic Rust
              environment—separating genuine market edge from overfitting before capital is at risk.
            </motion.p>

            <motion.div {...reveal(0.24)} className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={launch}
                className="group inline-flex items-center gap-3 rounded-full bg-[#F4F0E8] px-7 py-3.5 text-sm font-semibold text-[#09090C] transition-all hover:bg-[#C8A96E] active:scale-[0.98]"
              >
                Launch Quant Studio
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </button>

              <a
                href="#features"
                className="group inline-flex items-center gap-2.5 rounded-full border border-[#F4F0E8]/20 px-6 py-3.5 text-sm font-medium text-[#F4F0E8] transition-all hover:border-[#C8A96E]/60 hover:text-[#C8A96E]"
              >
                Explore Methodology
                <ArrowDown className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-y-0.5" />
              </a>
            </motion.div>
          </div>

          {/* Subtle Mathematical Coordinate Readout on Desktop */}
          <motion.div
            {...reveal(0.28)}
            className="hidden border-l border-[#F4F0E8]/15 pl-6 font-mono text-[11px] leading-6 text-[#A1A1AA] lg:col-span-4 lg:block"
          >
            <p className="text-[#C8A96E]">MODEL SURFACE · σ(K, T)</p>
            <p className="mt-1 text-[#F4F0E8]/80">dSₜ = μSₜ dt + σ(K, T) Sₜ dWₜ</p>
            <p className="mt-2 text-[#A1A1AA]/75">
              Zero look-ahead bar loop · Monte Carlo VaR/CVaR · DSR / CSCV Overfitting Defense
            </p>
          </motion.div>
        </div>
      </motion.div>

      {/* Bottom Financial Reference Ticker & Architectural Strip */}
      <motion.div {...reveal(0.32)} className="relative border-t border-[#F4F0E8]/10 bg-[#09090C]/85 backdrop-blur-sm">
        {/* Horizontal Sample Market Reference Ticker */}
        <div className="overflow-hidden border-b border-[#F4F0E8]/[0.07] py-2.5">
          <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-6 sm:px-10">
            <div className="flex flex-wrap items-center gap-x-7 gap-y-1.5 font-mono text-[11px] tabular-nums">
              {TICKER_ITEMS.map((item) => (
                <span key={item.sym} className="inline-flex items-center gap-2">
                  <span className="font-semibold text-[#F4F0E8]">{item.sym}</span>
                  <span className="text-[#A1A1AA]">{item.price}</span>
                  <span className={item.up ? 'text-emerald-400' : 'text-rose-400'}>{item.delta}</span>
                </span>
              ))}
            </div>
            <span className="hidden shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-[#A1A1AA]/65 xl:inline">
              Illustrative sample book · No live feed
            </span>
          </div>
        </div>

        {/* Core Engine Invariants */}
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-6 py-4 font-mono text-[11px] tracking-[0.06em] text-[#A1A1AA] sm:px-10">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <span>
              <strong className="font-medium text-[#F4F0E8]">CORE</strong> · Std-only Rust (0 unsafe blocks)
            </span>
            <span>
              <strong className="font-medium text-[#F4F0E8]">SIMULATION</strong> · Zero look-ahead event loop
            </span>
            <span>
              <strong className="font-medium text-[#F4F0E8]">VALIDATION</strong> · DSR, PBO / CSCV &amp; Holdout Vault
            </span>
          </div>
          <Link href="/learn" className="text-[#C8A96E] transition hover:text-[#F4F0E8]">
            Learning Center →
          </Link>
        </div>
      </motion.div>
    </section>
  );
}
