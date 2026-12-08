'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, CheckCircle2, Cpu, Database, LayoutDashboard, ShieldCheck } from 'lucide-react';

const PILLARS = [
  {
    step: '01',
    title: 'Quant Studio UI',
    subtitle: 'Next.js 15 · React 19',
    desc: 'Company Research, live Macro Ticker, Paper Trading, and interactive risk & benchmark visualizations.',
    icon: LayoutDashboard,
  },
  {
    step: '02',
    title: 'Async Orchestration',
    subtitle: 'Axum 0.8 · Tokio · PostgreSQL',
    desc: 'Streaming SSE job heartbeats, Alpaca broker proxy, SEC EDGAR ingestion, and hash-chained audit logs.',
    icon: Database,
  },
  {
    step: '03',
    title: 'Std-Only Rust Engines',
    subtitle: 'unsafe_code = "forbid"',
    desc: 'Zero external runtime crates. Monte Carlo VaR, event-driven backtester, and DSR/CSCV validation.',
    icon: Cpu,
  },
];

const PARITY_BADGES = [
  'Byte-exact C++ golden-file parity',
  '39 backtester golden runs',
  '4,800 ledger operations verified',
  '0 unsafe code blocks',
];

export function Architecture() {
  const reduce = useReducedMotion();
  return (
    <section id="architecture" className="scroll-mt-24" aria-labelledby="architecture-title">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
        <p className="font-mono text-[11.5px] font-medium uppercase tracking-[0.22em] text-ink/60">Architecture</p>
        <h2 id="architecture-title" className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-[2.15rem]">
          Built for Speed. Verified Against C++.
        </h2>
        <p className="mt-3 text-sm leading-6 text-ink/60">
          Clean separation between the interactive Quant Studio, async API orchestration, and deterministic Rust compute engines.
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {PILLARS.map((p, i) => {
            const Icon = p.icon;
            return (
              <motion.div
                key={p.step}
                initial={reduce ? false : { opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ delay: i * 0.08, duration: 0.4 }}
                className="glass relative flex flex-col justify-between p-6"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="font-mono text-xs text-ink/35">{p.step}</span>
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-ink">{p.title}</h3>
                  <p className="mt-0.5 font-mono text-[11px] text-accent">{p.subtitle}</p>
                  <p className="mt-2.5 text-xs leading-5 text-ink/60">{p.desc}</p>
                </div>
                {i < PILLARS.length - 1 && (
                  <ArrowRight className="mt-4 hidden h-4 w-4 text-ink/25 md:block self-end" />
                )}
              </motion.div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-panel/60 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <ShieldCheck className="h-4 w-4 text-profit" />
            <span>Frozen C++ Golden-File Parity</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-ink/65">
            {PARITY_BADGES.map((b) => (
              <span key={b} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-profit" />
                {b}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
