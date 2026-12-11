'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SAMPLE_CSV, parseCsv } from '@/lib/portfolio';
import { formatCurrency } from '@/lib/utils';
import { useLaunchStudio } from './Header';
import { BullBearScene3D } from './BullBearScene3D';
import { NetworkBullBear3D } from './NetworkBullBear3D';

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
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [modelsReady, setModelsReady] = useState(true);

  useEffect(() => {
    if (reduce) return;
    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      setPointer({ x: nx, y: ny });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reduce]);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const bgScale = useTransform(scrollYProgress, [0, 1], reduce ? [1, 1] : [1.03, 1.12]);
  const textY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [0, 56]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.72], reduce ? [1, 1] : [1, 0.14]);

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
      className="dark relative isolate flex min-h-[740px] flex-col justify-between overflow-hidden bg-[#070709] text-[#F4F0E8] lg:min-h-[100svh]"
    >
      {/* Fallback Cinematic Plate when /models/bull.glb & bear.glb are not yet mounted */}
      {!modelsReady && (
        <motion.div
          aria-hidden
          style={{
            scale: bgScale,
            x: reduce ? 0 : pointer.x * -10,
            y: reduce ? 0 : pointer.y * -6,
          }}
          className="pointer-events-none absolute -inset-4 -z-30 transition-transform duration-700 ease-out will-change-transform"
        >
          <Image
            src="/images/hero-bull-bear.jpg"
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            className="object-cover object-[center_58%] sm:object-[center_54%]"
          />
        </motion.div>
      )}

      {/* 3D Surface-Sampled Network Bull & Bear (activates automatically when /models/bull.glb & bear.glb exist) */}
      <NetworkBullBear3D
        className="pointer-events-none absolute inset-0 -z-25 h-full w-full"
        onModelsUnavailable={() => setModelsReady(false)}
      />

      {/* Atmospheric Embers & Mist Overlay */}
      <BullBearScene3D className="pointer-events-none absolute inset-0 -z-20 h-full w-full" />

      {/* Directional Vignettes preserving upper-left headline clarity while keeping Bull & Bear vivid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(105deg,rgba(7,7,9,0.88)_0%,rgba(7,7,9,0.62)_38%,rgba(7,7,9,0.18)_70%,rgba(7,7,9,0.45)_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-[#070709]/80 to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-44 bg-gradient-to-t from-[#070709] via-[#070709]/70 to-transparent"
      />

      {/* Main Editorial Composition */}
      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative mx-auto flex w-full max-w-[1380px] flex-1 flex-col justify-between px-6 pb-8 pt-24 sm:px-10 lg:pt-28"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Upper-left Editorial Headline */}
          <div className="lg:col-span-7">
            <motion.div {...reveal(0)} className="flex items-center gap-3.5">
              <span className="h-px w-10 bg-[#C8A96E]" aria-hidden />
              <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-[#C8A96E]">
                00 / SpectraLabs — Quantitative Research &amp; Risk Engine
              </p>
            </motion.div>

            <motion.h1
              {...reveal(0.08)}
              className="mt-5 text-[2.55rem] font-semibold leading-[0.98] tracking-[-0.035em] text-[#F4F0E8] sm:text-[3.8rem] lg:text-[4.55rem]"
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
              className="mt-5 max-w-[500px] text-[15px] leading-6 text-[#D4D4D8]/85 sm:text-[16px] sm:leading-7"
            >
              Research, backtest, and statistically stress-test quantitative strategies in a deterministic Rust
              environment—separating genuine market edge from overfitting before capital is at risk.
            </motion.p>

            <motion.div {...reveal(0.24)} className="mt-7 flex flex-wrap items-center gap-4">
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
                className="group inline-flex items-center gap-2.5 rounded-full border border-[#F4F0E8]/25 bg-[#070709]/40 px-6 py-3.5 text-sm font-medium text-[#F4F0E8] backdrop-blur-sm transition-all hover:border-[#C8A96E]/60 hover:text-[#C8A96E]"
              >
                Explore Methodology
                <ArrowDown className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-y-0.5" />
              </a>
            </motion.div>
          </div>

          {/* Upper-right Subtle Benchmark Index Reference */}
          <motion.div
            {...reveal(0.22)}
            className="hidden justify-end gap-10 pt-2 font-mono tabular-nums lg:col-span-5 lg:flex"
          >
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA]">NIFTY 50 · Sample</p>
              <p className="mt-1 flex items-baseline gap-2 text-lg font-semibold text-[#F4F0E8]">
                24,215.60 <span className="text-xs font-medium text-emerald-400">▲ +1.12%</span>
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA]">S&amp;P 500 · Sample</p>
              <p className="mt-1 flex items-baseline gap-2 text-lg font-semibold text-[#F4F0E8]">
                6,827.41 <span className="text-xs font-medium text-emerald-400">▲ +0.32%</span>
              </p>
            </div>
          </motion.div>
        </div>
      </motion.div>

      {/* Bottom Financial Reference Ticker & Architectural Strip */}
      <motion.div {...reveal(0.3)} className="relative border-t border-[#F4F0E8]/10 bg-[#070709]/80 backdrop-blur-sm">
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
