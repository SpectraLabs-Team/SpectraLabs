'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, CheckCircle2, ShieldAlert, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/utils';

interface Pillar {
  id: string;
  num: string;
  shortName: string;
  tag: string;
  title: string;
  headline: string;
  description: string;
  proof: string;
}

const PILLARS: Pillar[] = [
  {
    id: 'rust-core',
    num: '01',
    shortName: 'Rust Core',
    tag: 'Deterministic simulation',
    title: 'Std-only Rust engine',
    headline: 'Reproducible down to the last basis point.',
    description:
      'Every bar, fill, and portfolio state runs inside a zero-unsafe Rust simulation kernel with fixed-seed determinism—no hidden Python loop drift or silent look-ahead.',
    proof: '0 unsafe · fixed-seed replay',
  },
  {
    id: 'slippage',
    num: '02',
    shortName: 'Slippage & STT',
    tag: 'Realistic friction',
    title: 'Indian F&O + equity cost model',
    headline: 'Paper profits meet real market impact.',
    description:
      'Models STT, exchange transaction charges, stamp duty, GST, and bid-ask/volume slippage so fragile high-turnover strategies fail in research—not in live capital.',
    proof: 'NSE / BSE cost-aware',
  },
  {
    id: 'dsr',
    num: '03',
    shortName: 'Deflated Sharpe',
    tag: 'Multiple-testing penalty',
    title: 'Deflated Sharpe Ratio (DSR)',
    headline: 'Adjusts performance for every trial you ran.',
    description:
      'Tracks the number of parameter combinations tested and discounts inflated Sharpe ratios caused by selection bias, skewness, and fat-tailed returns.',
    proof: 'Bailey & López de Prado DSR',
  },
  {
    id: 'pbo',
    num: '04',
    shortName: 'PBO / CSCV',
    tag: 'Overfitting check',
    title: 'Combinatorial cross-validation',
    headline: 'Quantifies the probability your edge is noise.',
    description:
      'Partitions historical data into combinatorial sub-periods (CSCV) to measure how often in-sample winners underperform out-of-sample.',
    proof: '9-check Survival Lab',
  },
  {
    id: 'holdout',
    num: '05',
    shortName: 'Holdout Vault',
    tag: 'Out-of-sample seal',
    title: 'Metered blind Holdout Vault',
    headline: 'One-way gate against data snooping.',
    description:
      'Reserves an untouched out-of-sample slice behind a metered audit log so teams cannot repeatedly tune parameters against the final validation window.',
    proof: 'Immutable audit trail',
  },
  {
    id: 'parquet',
    num: '06',
    shortName: 'Parquet Lake',
    tag: 'Zero-network replay',
    title: 'Indian Historical Parquet Lake',
    headline: 'Backtest years of NSE/BSE data without rate limits.',
    description:
      'Queries local columnar Parquet bars across NIFTY, BANKNIFTY, and NSE equities at high throughput—eliminating slow broker API throttling during sweeps.',
    proof: 'Local columnar cache',
  },
  {
    id: 'byok',
    num: '07',
    shortName: 'BYOK & Risk',
    tag: 'Self-directed control',
    title: 'Zerodha, DhanHQ & Groww BYOK',
    headline: 'Your keys, your limits, explicit risk gates.',
    description:
      'Connect your own broker credentials with encrypted storage, pre-trade exposure checks, kill switches, and mandatory risk-acknowledgment gates before live routing.',
    proof: 'Self-directed execution only',
  },
];

const PAIN_COMPARISONS = [
  {
    pain: 'Blank-editor bounce',
    oldWay: 'Hours wiring data loaders, lot sizes, and boilerplate before testing a single hypothesis.',
    spectraWay: '1-Click Cloner with 5 pre-built Indian F&O & equity templates (Short Straddle, VIX Spread, Iron Condor, Momentum).',
  },
  {
    pain: 'Illusion of 3.5+ Sharpe',
    oldWay: 'Running 200 spreadsheet or script tweaks until one equity curve looks smooth.',
    spectraWay: 'Survival Lab & public /scorecard grade every strategy with DSR, PBO/CSCV, and blind Holdout Vault.',
  },
  {
    pain: 'Fragmented broker & risk tools',
    oldWay: 'Backtesting in one script, checking VaR in Excel, and manually placing orders blind.',
    spectraWay: 'Unified Studio: Research -> Monte Carlo & EVT Risk Lab -> BYOK Broker Adapter (Zerodha, DhanHQ, Groww).',
  },
];

const PLATFORM_FEATURES = [
  {
    name: 'Strategy Studio & Backtester',
    tag: 'Research & Alpha',
    href: '/studio?tab=strategies',
    summary:
      'Author Python Safe-AST or DSL strategies, clone 5 pre-built Indian F&O templates, and run zero-lookahead backtests with realistic STT, brokerage, and slippage.',
  },
  {
    name: 'Survival Lab & /scorecard',
    tag: 'Overfitting Defense',
    href: '/scorecard',
    summary:
      'Audit any trade log or strategy with Deflated Sharpe Ratio (DSR), Combinatorial Cross-Validation (PBO/CSCV), 9 robustness checks, and a blind Holdout Vault.',
  },
  {
    name: 'Risk, Stress & Credit Analytics',
    tag: 'Portfolio Risk',
    href: '/studio?tab=risk',
    summary:
      'Run Monte Carlo VaR/CVaR, Extreme Value Theory tail risk, HMM regimes, plus Credit Risk (PD/LGD/EAD/ECL), Counterparty PFE, and Credit Spread CS01.',
  },
  {
    name: 'Market Intelligence & News',
    tag: 'Real-Time Feeds',
    href: '/studio?tab=intelligence',
    summary:
      'Track deduplicated US, Indian, and global financial news, Stocks in News rankings, contextual sentiment, SEC EDGAR filings, and return windows around events.',
  },
  {
    name: 'Paper & BYOK Broker Execution',
    tag: 'Indian & US Markets',
    href: '/studio?tab=paper',
    summary:
      'Test live market charts in simulated paper trading or connect Zerodha Kite, DhanHQ, Groww, or Alpaca via BYOK with pre-trade risk limits and kill switches.',
  },
  {
    name: 'Enterprise Governance & Reporting',
    tag: 'Institutional',
    href: '/studio?tab=enterprise',
    summary:
      'Dual-control Maker-Checker approvals, RBAC, EOD VaR batch, Order Connectivity staging, Statement Reconciliation, and Basel Traffic Light backtesting.',
  },
  {
    name: 'Company Research & Screeners',
    tag: 'Fundamental & Screening',
    href: '/studio?tab=company-research',
    summary:
      'Inspect SEC EDGAR filings, financial statements, valuation multiples, and custom watchlists & stock screeners.',
  },
  {
    name: 'Portfolio & Benchmark Lab',
    tag: 'Attribution',
    href: '/studio?tab=portfolio',
    summary:
      'Construct multi-asset portfolios, run factor & sector attribution, and benchmark performance against custom indices.',
  },
  {
    name: 'Quant Learn & Ask MathVest',
    tag: 'Education & Copilot',
    href: '/learn',
    summary:
      'Master quantitative metrics, formulas, and risk concepts in /learn or query your workspace with the Ask MathVest AI copilot.',
  },
];

export function StrategyStackBuilder() {
  const prefersReduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const current = PILLARS[activeIndex];

  return (
    <>
      {/* Kinetic Marquee / Ribbon */}
      <div className="overflow-hidden border-y border-[#F4F0E8]/10 bg-[#0D0D12] py-3.5">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-center gap-x-8 gap-y-2 px-6 font-mono text-[11px] uppercase tracking-[0.22em] text-[#C8A96E]/90 sm:justify-between sm:px-10">
          <span>MathVest · Mathematically Invest</span>
          <span className="hidden text-[#F4F0E8]/25 sm:inline">/</span>
          <span>Backtesting &amp; Survival Lab</span>
          <span className="hidden text-[#F4F0E8]/25 sm:inline">/</span>
          <span>Market &amp; Credit Risk</span>
          <span className="hidden text-[#F4F0E8]/25 lg:inline">/</span>
          <span className="hidden lg:inline">Market Intelligence &amp; BYOK Execution</span>
        </div>
      </div>

      {/* Clear Platform Features Overview */}
      <section id="features" className="bg-[#F4F0E8] text-[#111115]">
        <div className="mx-auto max-w-[1380px] px-6 pt-20 pb-16 sm:px-10 sm:pt-24">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex items-center gap-3">
                <span className="h-px w-8 bg-[#8B6F3D]" aria-hidden />
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#8B6F3D]">
                  01 / Platform Features
                </p>
              </div>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-[#111115] sm:text-4xl">
                Everything inside{' '}
                <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#8B6F3D]">
                  MathVest.
                </span>
              </h2>
            </div>
          <p className="max-w-md text-sm leading-6 text-[#52525B]">
            One connected workspace spanning strategy research, overfitting defense, portfolio &amp; credit risk, live financial news, and disciplined execution.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_FEATURES.map((feat) => (
            <Link
              key={feat.name}
              href={feat.href}
              className="group flex flex-col justify-between rounded-2xl border border-[#14141A]/10 bg-white p-6 shadow-sm transition hover:border-[#8B6F3E]/50 hover:shadow-md"
            >
              <div>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#8B6F3E]">
                  {feat.tag}
                </span>
                <h3 className="mt-2.5 text-lg font-semibold text-[#14141A] group-hover:text-[#8B6F3E] transition-colors">
                  {feat.name}
                </h3>
                <p className="mt-2 text-xs leading-5 text-[#52525B]">{feat.summary}</p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 font-mono text-[11px] text-[#14141A]/80 group-hover:text-[#8B6F3E]">
                Explore <ArrowUpRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          ))}
        </div>
        </div>
      </section>

      {/* Interactive 02 / Seven Transparent Layers */}
      <section className="bg-[#09090C] text-[#F4F0E8]">
        <div className="mx-auto max-w-[1380px] px-6 py-16 sm:px-10 sm:py-20">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-[#C8A96E]" aria-hidden />
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.26em] text-[#C8A96E]">
                02 / Inside every validated strategy
              </p>
            </div>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-[#F4F0E8] sm:text-4xl lg:text-[2.75rem]">
              Seven transparent layers.{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#C8A96E]">
                Zero black-box hype.
              </span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-[#A1A1AA]">
            Click any layer below to inspect how MathVest turns raw market hypotheses into statistically audited research.
          </p>
        </div>

        {/* Interactive Progress + Selector Pills */}
        <div className="mt-10 rounded-2xl border border-[#F4F0E8]/12 bg-[#101015] p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F4F0E8]/10 pb-5">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Strategy validation layers">
              {PILLARS.map((pillar, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`pillar-panel-${pillar.id}`}
                    id={`pillar-tab-${pillar.id}`}
                    onClick={() => setActiveIndex(idx)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition-all',
                      selected
                        ? 'border-[#C8A96E] bg-[#C8A96E] text-[#09090C] shadow-[0_0_24px_rgba(200,169,110,0.22)]'
                        : 'border-[#F4F0E8]/12 bg-[#09090C]/70 text-[#D4D4D8] hover:border-[#C8A96E]/45 hover:text-[#F4F0E8]'
                    )}
                  >
                    <span className={cn('font-mono text-[10px]', selected ? 'text-[#09090C]/80' : 'text-[#C8A96E]')}>
                      {pillar.num}
                    </span>
                    <span>{pillar.shortName}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 font-mono text-xs text-[#A1A1AA]">
              <span className="tabular-nums text-[#F4F0E8]">
                {current.num} / 07
              </span>
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#F4F0E8]/10" aria-hidden>
                <div
                  className="h-full rounded-full bg-[#C8A96E] transition-all duration-300"
                  style={{ width: `${((activeIndex + 1) / PILLARS.length) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Active Pillar Detail Panel */}
          <motion.div
            key={current.id}
            id={`pillar-panel-${current.id}`}
            role="tabpanel"
            aria-labelledby={`pillar-tab-${current.id}`}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="mt-7 grid gap-8 lg:grid-cols-12 lg:items-center"
          >
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C8A96E]/30 bg-[#C8A96E]/10 px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#C8A96E]">
                <span>{current.num} · {current.tag}</span>
              </div>
              <h3 className="mt-4 text-2xl font-semibold tracking-[-0.02em] text-[#F4F0E8] sm:text-3xl">
                {current.title}
              </h3>
              <p className="mt-2 font-[family-name:var(--font-editorial)] text-xl italic text-[#C8A96E]">
                {current.headline}
              </p>
              <p className="mt-4 max-w-2xl text-[15px] leading-7 text-[#D4D4D8]/85">
                {current.description}
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[#F4F0E8]/10 bg-[#09090C] p-6">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#A1A1AA]">
                  Verification Standard
                </p>
                <p className="mt-2 font-mono text-base font-semibold text-[#F4F0E8]">{current.proof}</p>
                <div className="mt-5 flex items-center justify-between border-t border-[#F4F0E8]/10 pt-4">
                  <button
                    type="button"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % PILLARS.length)}
                    className="inline-flex items-center gap-1.5 font-mono text-xs text-[#C8A96E] transition hover:text-[#F4F0E8]"
                  >
                    Next layer ({PILLARS[(activeIndex + 1) % PILLARS.length].num}) →
                  </button>
                  <Link
                    href="/studio"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F0E8] transition hover:text-[#C8A96E]"
                  >
                    Try in Studio <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Relatable Problem -> Solution ("No Quant Team? No Problem.") */}
        <div className="mt-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[#C8A96E]">
                No Quant Team? No Problem.
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-[#F4F0E8] sm:text-3xl">
                Built to eliminate the three silent killers of systematic trading.
              </h2>
            </div>
            <Link
              href="/scorecard"
              className="inline-flex items-center gap-2 self-start rounded-full border border-[#F4F0E8]/20 px-4 py-2 text-xs font-medium text-[#F4F0E8] transition hover:border-[#C8A96E] hover:text-[#C8A96E]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#C8A96E]" />
              Grade your trade log free (/scorecard)
            </Link>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {PAIN_COMPARISONS.map((item) => (
              <div
                key={item.pain}
                className="flex flex-col justify-between rounded-2xl border border-[#F4F0E8]/10 bg-[#101015] p-6 transition hover:border-[#C8A96E]/35"
              >
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#C8A96E]">{item.pain}</p>
                  <div className="mt-4 rounded-xl border border-rose-500/15 bg-rose-500/[0.04] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-medium text-rose-300">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      <span>Typical workflow</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-[#A1A1AA]">{item.oldWay}</p>
                  </div>
                  <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3.5">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>With MathVest</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-[#F4F0E8]/90">{item.spectraWay}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        </div>
      </section>
    </>
  );
}
