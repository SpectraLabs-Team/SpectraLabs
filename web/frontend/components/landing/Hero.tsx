'use client';

import Link from 'next/link';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight } from 'lucide-react';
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
  const textY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [0, 64]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.7], reduce ? [1, 1] : [1, 0.12]);

  const reveal = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 26 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.85, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <section
      ref={sectionRef}
      className="dark relative isolate flex min-h-[700px] flex-col justify-between overflow-hidden bg-[#09090C] text-[#F4F0E8] lg:min-h-[100svh]"
    >
      {/* Subtle architectural coordinate hairlines */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-30 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #F4F0E8 1px, transparent 1px), linear-gradient(to bottom, #F4F0E8 1px, transparent 1px)',
          backgroundSize: '96px 96px',
        }}
      />

      {/* Sculptural 3D Harmonic Manifold & Covariance Orbitals */}
      <QuantitativeManifold3D className="pointer-events-none absolute inset-0 -z-20" />

      {/* Editorial directional vignette keeping left typography crisp */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(9,9,12,0.94)_0%,rgba(9,9,12,0.78)_38%,rgba(9,9,12,0.18)_74%,rgba(9,9,12,0.55)_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-[#09090C] to-transparent"
      />

      {/* Main Editorial Composition */}
      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative mx-auto flex w-full max-w-[1380px] flex-1 flex-col justify-center px-6 pb-10 pt-28 sm:px-10 lg:pt-32"
      >
        <div className="max-w-[780px]">
          <motion.div {...reveal(0)} className="flex items-center gap-3.5">
            <span className="h-px w-10 bg-[#C8A96E]" aria-hidden />
            <p className="font-mono text-[11px] uppercase tracking-[0.28em] text-[#C8A96E]">
              00 / SpectraLabs — Quantitative Research Institution
            </p>
          </motion.div>

          <motion.h1
            {...reveal(0.08)}
            className="mt-7 text-[2.8rem] font-semibold leading-[0.98] tracking-[-0.035em] text-[#F4F0E8] sm:text-[4.1rem] lg:text-[5.15rem]"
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
            {...reveal(0.18)}
            className="mt-7 max-w-[520px] text-[15.5px] leading-7 text-[#A1A1AA] sm:text-[16.5px]"
          >
            Research, backtest, and statistically stress-test quantitative investment strategies in a deterministic
            environment—separating durable market edge from historical coincidence before capital is at risk.
          </motion.p>

          <motion.div {...reveal(0.26)} className="mt-10 flex flex-wrap items-center gap-4">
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
      </motion.div>

      {/* Bottom Architectural Metadata Strip */}
      <motion.div
        {...reveal(0.34)}
        className="relative mx-auto w-full max-w-[1380px] border-t border-[#F4F0E8]/10 px-6 py-5 sm:px-10"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] tracking-[0.06em] text-[#A1A1AA]">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <span>
              <strong className="font-medium text-[#F4F0E8]">CORE</strong> · Std-only Rust (0 unsafe blocks)
            </span>
            <span>
              <strong className="font-medium text-[#F4F0E8]">BACKTESTER</strong> · Zero look-ahead event loop
            </span>
            <span>
              <strong className="font-medium text-[#F4F0E8]">VALIDATION</strong> · DSR, PBO / CSCV &amp; Holdout Vault
            </span>
          </div>
          <Link href="/learn" className="text-[#C8A96E] transition hover:text-[#F4F0E8]">
            New to systematic research? Learning Center →
          </Link>
        </div>
      </motion.div>
    </section>
  );
}
