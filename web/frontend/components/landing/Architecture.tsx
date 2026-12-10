'use client';

import { motion, useReducedMotion } from 'framer-motion';

const LAYERS = [
  {
    step: '01',
    title: 'Quant Studio Interface',
    stack: 'Next.js 16 · React 19 · TypeScript',
    desc: 'Interactive chart workspaces, Safe-AST code editor, SEC EDGAR company research, and real-time portfolio risk telemetry.',
  },
  {
    step: '02',
    title: 'Async API & Broker Orchestration',
    stack: 'Axum 0.8 · Tokio · PostgreSQL 16',
    desc: 'Streaming SSE job progress, Alpaca paper proxy, live market ingestion, and tamper-evident hash-chained audit logs.',
  },
  {
    step: '03',
    title: 'Deterministic Rust Compute Core',
    stack: 'Std-only Rust · unsafe_code = "forbid"',
    desc: 'Zero external runtime dependencies in the simulation kernel. Monte Carlo VaR/CVaR, event-driven backtester, and DSR/CSCV validation.',
  },
];

const INVARIANTS = [
  'Byte-exact C++ golden-file parity',
  '39 backtester golden runs verified',
  '4,800 ledger operations verified',
  '0 unsafe code blocks',
];

/**
 * Section 6: Why users should trust SpectraLabs — architectural separation and deterministic verification.
 */
export function Architecture() {
  const reduce = useReducedMotion();

  return (
    <section id="architecture" className="scroll-mt-24 border-b border-ink/[0.08] py-24 lg:py-32" aria-labelledby="architecture-title">
      <div className="mx-auto grid max-w-[1360px] gap-14 px-6 sm:px-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
        {/* Left: Editorial Trust Anchor */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.55 }}
          className="lg:sticky lg:top-28"
        >
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.24em] text-accent">
            03 · Architecture &amp; Trust
          </p>
          <h2 id="architecture-title" className="mt-4 text-3xl font-bold leading-[1.12] tracking-tight text-ink sm:text-[2.65rem]">
            Deterministic by construction. Verified against C++.
          </h2>
          <p className="mt-5 text-[15.5px] leading-7 text-ink/70">
            Every simulation run is fingerprinted across dataset, strategy, and configuration hashes—so results are
            reproducible months later, not ephemeral numbers on a screen.
          </p>

          <ul className="mt-8 space-y-2.5 border-t border-ink/10 pt-6 font-mono text-xs text-ink/70">
            {INVARIANTS.map((inv) => (
              <li key={inv} className="flex items-center gap-2.5">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
                <span>{inv}</span>
              </li>
            ))}
          </ul>
        </motion.div>

        {/* Right: Staggered Architectural Strata */}
        <div className="space-y-4">
          {LAYERS.map((layer, i) => (
            <motion.div
              key={layer.step}
              initial={reduce ? false : { opacity: 0, x: 18 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="group rounded-2xl border border-ink/12 bg-panel/60 p-6 transition-colors hover:border-accent/40 sm:p-7"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-4">
                  <span className="font-mono text-xs font-semibold text-accent">{layer.step}</span>
                  <h3 className="text-lg font-bold tracking-tight text-ink">{layer.title}</h3>
                </div>
                <span className="font-mono text-[11px] text-ink/50">{layer.stack}</span>
              </div>
              <p className="mt-3 pl-8 text-sm leading-6 text-ink/70">{layer.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
