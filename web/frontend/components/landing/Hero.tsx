'use client';

import Link from 'next/link';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowDownRight, ArrowRight } from 'lucide-react';
import { useRef } from 'react';
import { useLaunchStudio } from './Header';
import { QuantitativeManifold3D } from './QuantitativeManifold3D';

export function Hero() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const launch = useLaunchStudio();

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });
  const textY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [0, 56]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.75], reduce ? [1, 1] : [1, 0.15]);

  const rise = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 22 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <section
      ref={sectionRef}
      className="dark relative isolate flex min-h-[680px] flex-col justify-between overflow-hidden bg-[#040711] text-slate-100 lg:min-h-[100svh]"
    >
      {/* Real-time 3D Stochastic Probability Manifold */}
      <QuantitativeManifold3D className="pointer-events-none absolute inset-0 -z-20" />

      {/* Directional contrast scrim so editorial typography stays razor-sharp */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgba(4,7,17,0.92)_0%,rgba(4,7,17,0.72)_42%,rgba(4,7,17,0.22)_78%,rgba(4,7,17,0.55)_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-36 bg-gradient-to-t from-canvas via-[#040711]/70 to-transparent"
      />

      {/* Main editorial composition */}
      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative mx-auto flex w-full max-w-[1360px] flex-1 flex-col justify-center px-6 pb-12 pt-28 sm:px-10 lg:pt-32"
      >
        <div className="max-w-[740px]">
          <motion.div {...rise(0)} className="flex items-center gap-3">
            <span className="h-px w-8 bg-cyan-400/70" aria-hidden />
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-cyan-300">
              SpectraLabs · Quantitative Validation Engine
            </p>
          </motion.div>

          <motion.h1
            {...rise(0.08)}
            className="mt-6 text-[2.65rem] font-bold leading-[1.02] tracking-[-0.035em] text-white sm:text-[3.75rem] lg:text-[4.5rem]"
          >
            Validate quantitative edge{' '}
            <span className="bg-gradient-to-r from-[#38BDF8] via-[#22D3EE] to-slate-200 bg-clip-text text-transparent">
              before capital is at risk.
            </span>
          </motion.h1>

          <motion.p
            {...rise(0.16)}
            className="mt-6 max-w-[560px] text-base leading-7 text-slate-300/90 sm:text-[17px]"
          >
            SpectraLabs is a deterministic research environment for developing, backtesting, and statistically
            stress-testing systematic strategies—separating genuine signal from backtest illusion.
          </motion.p>

          <motion.div {...rise(0.24)} className="mt-9 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={launch}
              className="group inline-flex items-center gap-2.5 rounded-full bg-cyan-400 px-7 py-3.5 text-sm font-bold text-[#03131A] transition-all hover:bg-cyan-300 hover:shadow-[0_0_32px_rgba(34,211,238,0.45)] active:scale-[0.98]"
            >
              Launch Quant Studio
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>

            <a
              href="#features"
              className="group inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.03] px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition-all hover:border-cyan-300/50 hover:bg-white/[0.07]"
            >
              Why Validation Matters
              <ArrowDownRight className="h-4 w-4 text-cyan-300 transition-transform group-hover:translate-x-0.5 group-hover:translate-y-0.5" />
            </a>
          </motion.div>
        </div>
      </motion.div>

      {/* Bottom architectural metadata strip */}
      <motion.div
        {...rise(0.32)}
        className="relative mx-auto w-full max-w-[1360px] border-t border-white/10 px-6 py-5 sm:px-10"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] tracking-wide text-slate-400">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <span>
              <strong className="font-semibold text-slate-200">ENGINE</strong> · Std-only Rust (0 unsafe blocks)
            </span>
            <span>
              <strong className="font-semibold text-slate-200">SIMULATION</strong> · Zero look-ahead event loop
            </span>
            <span>
              <strong className="font-semibold text-slate-200">DEFENSE</strong> · DSR, PBO &amp; Metered Holdout Vault
            </span>
          </div>
          <Link
            href="/learn"
            className="text-cyan-300/90 transition hover:text-cyan-200"
          >
            New to systematic investing? Start in Learning Center →
          </Link>
        </div>
      </motion.div>
    </section>
  );
}
