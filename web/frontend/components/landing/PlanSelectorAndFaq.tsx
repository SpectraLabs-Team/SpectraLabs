'use client';

import { ArrowUpRight, Check, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { type BillingInterval, PLANS_CATALOG, type PlanTier } from '@/lib/billing';
import { cn } from '@/lib/utils';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQS: FaqItem[] = [
  {
    id: 'backtest-vs-live',
    question: 'Does a passing Survival Lab score guarantee live profits?',
    answer:
      'No. SpectraLabs is a quantitative research and validation platform, not an investment advisor. Backtests and statistical stress tests (DSR, PBO, Monte Carlo, Holdout Vault) help surface overfitting and fragility before capital is risked, but historical performance never guarantees future returns.',
  },
  {
    id: 'indian-brokers',
    question: 'Which brokers are supported for BYOK live integration?',
    answer:
      'SpectraLabs supports Bring-Your-Own-Key (BYOK) integration with Zerodha Kite Connect, DhanHQ, and Groww, alongside Alpaca for US equities. All live routing requires explicit risk-acknowledgment consent and remains strictly self-directed.',
  },
  {
    id: 'parquet-lake',
    question: 'Why does SpectraLabs use a local Parquet data lake for NSE/BSE?',
    answer:
      'Broker REST APIs enforce strict rate limits that bottleneck multi-year parameter sweeps. The local columnar Parquet lake replays historical NSE/BSE bars directly inside the Rust engine without network throttling.',
  },
  {
    id: 'templates-and-scorecard',
    question: 'Can I start without writing strategy code from scratch?',
    answer:
      'Yes. You can clone 5 pre-built Indian F&O and equity templates (NIFTY Short Straddle, VIX Spread, IT/Nasdaq Pair, Nifty 500 Momentum, Iron Condor) in one click inside Strategy Studio, or upload any existing trade log to /scorecard for an instant overfitting grade.',
  },
  {
    id: 'pricing-gst',
    question: 'How does billing work, and can I cancel anytime?',
    answer:
      'Start free on Free Starter with 5 backtests/day. Paid plans (Plus, Pro, Institutional) support Razorpay UPI Autopay and cards with GST-compliant invoicing (SAC 998314), and you can upgrade, downgrade, or cancel directly from your Billing settings.',
  },
];

export function PlanSelectorAndFaq() {
  const [interval, setInterval] = useState<BillingInterval>('monthly');
  const [selectedTier, setSelectedTier] = useState<PlanTier>('pro');
  const [openFaqId, setOpenFaqId] = useState<string>(FAQS[0].id);

  const selectedPlan = PLANS_CATALOG.find((p) => p.tier === selectedTier) ?? PLANS_CATALOG[2];
  const selectedPrice =
    interval === 'monthly' ? selectedPlan.monthlyPriceInr : selectedPlan.yearlyPriceInr;

  return (
    <section
      id="plans"
      className="border-t border-[#F4F0E8]/10 bg-[#09090C] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-[1380px] px-6 sm:px-10">
        {/* Interactive Stack / Plan Selector ("Choose your research stack") */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[#C8A96E]">
              Choose your research stack
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em] text-[#F4F0E8] sm:text-4xl">
              Start free. Scale when your{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic text-[#C8A96E]">
                research demands it.
              </span>
            </h2>
          </div>

          {/* Monthly / Yearly Toggle */}
          <div
            className="inline-flex self-start rounded-full border border-[#F4F0E8]/15 bg-[#101015] p-1"
            role="group"
            aria-label="Billing interval"
          >
            <button
              type="button"
              onClick={() => setInterval('monthly')}
              aria-pressed={interval === 'monthly'}
              className={cn(
                'rounded-full px-4 py-1.5 text-xs font-medium transition',
                interval === 'monthly'
                  ? 'bg-[#F4F0E8] text-[#09090C]'
                  : 'text-[#A1A1AA] hover:text-[#F4F0E8]'
              )}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setInterval('yearly')}
              aria-pressed={interval === 'yearly'}
              className={cn(
                'rounded-full px-4 py-1.5 text-xs font-medium transition',
                interval === 'yearly'
                  ? 'bg-[#F4F0E8] text-[#09090C]'
                  : 'text-[#A1A1AA] hover:text-[#F4F0E8]'
              )}
            >
              Yearly <span className="ml-1 text-[10px] text-[#C8A96E]">~17% off</span>
            </button>
          </div>
        </div>

        {/* Interactive Plan Cards */}
        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PLANS_CATALOG.map((plan) => {
            const isSelected = plan.tier === selectedTier;
            const price = interval === 'monthly' ? plan.monthlyPriceInr : plan.yearlyPriceInr;
            return (
              <button
                key={plan.tier}
                type="button"
                onClick={() => setSelectedTier(plan.tier)}
                aria-pressed={isSelected}
                className={cn(
                  'group flex flex-col justify-between rounded-2xl border p-6 text-left transition-all',
                  isSelected
                    ? 'border-[#C8A96E] bg-[#14141B] shadow-[0_0_32px_rgba(200,169,110,0.12)]'
                    : 'border-[#F4F0E8]/10 bg-[#101015] hover:border-[#F4F0E8]/25'
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#C8A96E]">
                      {plan.tier}
                    </span>
                    {plan.recommended && (
                      <span className="rounded-full bg-[#C8A96E]/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#C8A96E]">
                        Most popular
                      </span>
                    )}
                    {isSelected && !plan.recommended && (
                      <span className="rounded-full bg-[#F4F0E8]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#F4F0E8]">
                        Selected
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 text-lg font-semibold text-[#F4F0E8]">{plan.name}</h3>
                  <p className="mt-1.5 text-xs leading-5 text-[#A1A1AA]">{plan.tagline}</p>

                  <div className="mt-5 flex items-baseline gap-1.5 border-y border-[#F4F0E8]/10 py-4 font-mono tabular-nums">
                    <span className="text-3xl font-semibold text-[#F4F0E8]">
                      ₹{price.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-[#A1A1AA]">
                      {price === 0 ? 'forever' : interval === 'monthly' ? '/ month' : '/ year'}
                    </span>
                  </div>

                  <ul className="mt-4 space-y-2.5">
                    {plan.features.slice(0, 4).map((feat) => (
                      <li key={feat} className="flex items-start gap-2 text-xs leading-5 text-[#D4D4D8]/90">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C8A96E]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#C8A96E]">
                  {isSelected ? '✓ Selected stack' : 'Select stack →'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Plan Action Bar (ActivBite-style sticky summary strip) */}
        <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#C8A96E]/30 bg-[#121218] px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#C8A96E]">
              Selected Stack
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#F4F0E8]">
              {selectedPlan.name} ·{' '}
              <span className="font-mono text-[#C8A96E]">
                ₹{selectedPrice.toLocaleString('en-IN')}
                {selectedPrice === 0 ? ' (Free)' : interval === 'monthly' ? ' / mo' : ' / yr'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={selectedPlan.tier === 'free' ? '/studio' : `/settings/billing?plan=${selectedPlan.tier}&interval=${interval}`}
              className="inline-flex items-center gap-2 rounded-full bg-[#F4F0E8] px-5 py-2.5 text-xs font-semibold text-[#09090C] transition hover:bg-[#C8A96E]"
            >
              {selectedPlan.tier === 'free' ? 'Launch Free Studio' : `Continue with ${selectedPlan.name}`}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/settings/billing"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F4F0E8]/20 px-4 py-2.5 text-xs font-medium text-[#F4F0E8] transition hover:border-[#C8A96E] hover:text-[#C8A96E]"
            >
              Compare all features
            </Link>
          </div>
        </div>

        {/* Engineering Story + Accessible FAQ Accordion */}
        <div className="mt-20 grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[#C8A96E]">
              The SpectraLabs Story
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#F4F0E8] sm:text-3xl">
              Institutional statistical rigor, built for independent &amp; desk quants.
            </h2>
            <p className="mt-4 text-sm leading-7 text-[#D4D4D8]/80">
              Most retail backtesters celebrate fragile in-sample equity curves while hiding look-ahead bias,
              brokerage, STT, and multiple-testing inflation. We built SpectraLabs on a deterministic Rust core so
              every strategy—from a first cloned NIFTY template to an institutional multi-asset portfolio—faces
              the same statistical scrutiny before real capital is ever touched.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/studio"
                className="inline-flex items-center gap-2 rounded-full border border-[#C8A96E]/50 bg-[#C8A96E]/10 px-4 py-2 text-xs font-medium text-[#C8A96E] transition hover:bg-[#C8A96E] hover:text-[#09090C]"
              >
                Open Strategy Studio <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/learn"
                className="inline-flex items-center gap-2 rounded-full border border-[#F4F0E8]/15 px-4 py-2 text-xs font-medium text-[#F4F0E8] transition hover:border-[#F4F0E8]/40"
              >
                Read Quant Methodology
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-[#C8A96E]">
              Frequently asked questions
            </p>
            <div className="mt-4 divide-y divide-[#F4F0E8]/10 rounded-2xl border border-[#F4F0E8]/10 bg-[#101015]">
              {FAQS.map((faq) => {
                const isOpen = openFaqId === faq.id;
                return (
                  <div key={faq.id} className="px-6 py-4">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`faq-answer-${faq.id}`}
                      onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                      className="flex w-full items-center justify-between gap-4 text-left"
                    >
                      <span className="text-sm font-medium text-[#F4F0E8] sm:text-[15px]">
                        {faq.question}
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 shrink-0 text-[#C8A96E] transition-transform duration-200',
                          isOpen && 'rotate-180'
                        )}
                      />
                    </button>
                    {isOpen && (
                      <div
                        id={`faq-answer-${faq.id}`}
                        className="mt-3 pr-6 text-xs leading-6 text-[#A1A1AA] sm:text-[13.5px]"
                      >
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
