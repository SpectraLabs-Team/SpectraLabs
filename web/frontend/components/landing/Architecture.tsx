'use client';

import { motion, useReducedMotion } from 'framer-motion';

const STRATA = [
  {
    index: '01',
    layer: 'Quant Studio Interface',
    stack: 'Next.js 16 · React 19 · TypeScript',
    detail:
      'Safe-AST strategy editor, SEC EDGAR company research, live macro sensitivity, and interactive portfolio risk surfaces.',
    invariant: 'Zero client-side simulation approximations',
  },
  {
    index: '02',
    layer: 'Async API & Broker Orchestration',
    stack: 'Axum 0.8 · Tokio · PostgreSQL 16',
    detail:
      'Streaming SSE job progress, Alpaca paper proxy, live market ingestion, and SHA-256 hash-chained audit logs.',
    invariant: 'Workspace-isolated execution & audit trail',
  },
  {
    index: '03',
    layer: 'Deterministic Rust Compute Core',
    stack: 'Std-only Rust · unsafe_code = "forbid"',
    detail:
      'Zero external runtime dependencies in the simulation kernel. Monte Carlo VaR/CVaR, event-driven backtester, and DSR/CSCV validation.',
    invariant: '39 backtester golden runs · 4,800 ledger ops verified',
  },
];

/**
 * Chapter III (Graphite): Horizontal Architectural Strata Ledger.
 */
export function Architecture() {
  const reduce = useReducedMotion();

  return (
    <section
      id="architecture"
      className="scroll-mt-20 bg-[#101015] py-24 text-[#F4F0E8] lg:py-36"
      aria-labelledby="architecture-title"
    >
      <div className="mx-auto max-w-[1380px] px-6 sm:px-10">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-[#C8A96E]" aria-hidden />
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#C8A96E]">
                03 / Architecture &amp; Credibility
              </p>
            </div>
            <h2
              id="architecture-title"
              className="mt-5 text-[2.2rem] font-semibold leading-[1.06] tracking-[-0.03em] text-[#F4F0E8] sm:text-[3.15rem]"
            >
              Deterministic by construction.{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#C8A96E]">
                Byte-exact
              </span>{' '}
              against C++.
            </h2>
          </div>

          <p className="text-[15px] leading-7 text-[#A1A1AA] lg:col-span-5">
            Every run is fingerprinted across dataset, strategy, and configuration hashes—ensuring results are
            reproducible months later, not ephemeral numbers on a dashboard.
          </p>
        </div>

        {/* Horizontal Architectural Strata */}
        <div className="mt-16 divide-y divide-[#F4F0E8]/12 border-y border-[#F4F0E8]/12">
          {STRATA.map((s, i) => (
            <motion.div
              key={s.index}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.55, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="group grid gap-6 py-8 transition-colors hover:bg-[#F4F0E8]/[0.02] lg:grid-cols-12 lg:items-center lg:px-4"
            >
              <div className="flex items-baseline gap-5 lg:col-span-4">
                <span className="font-mono text-xs text-[#C8A96E]">{s.index}</span>
                <div>
                  <h3 className="text-xl font-semibold tracking-tight text-[#F4F0E8]">{s.layer}</h3>
                  <p className="mt-1 font-mono text-[11px] text-[#A1A1AA]">{s.stack}</p>
                </div>
              </div>

              <p className="text-sm leading-6 text-[#A1A1AA] lg:col-span-5">{s.detail}</p>

              <div className="font-mono text-[11px] text-[#C8A96E] lg:col-span-3 lg:text-right">
                {s.invariant}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
