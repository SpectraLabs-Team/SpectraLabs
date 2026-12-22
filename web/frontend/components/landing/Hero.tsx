'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowRight, ArrowUpRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SAMPLE_CSV, parseCsv } from '@/lib/portfolio';
import { formatCurrency } from '@/lib/utils';
import { useLaunchStudio } from './Header';
import { BullBearScene3D } from './BullBearScene3D';
import { NetworkBullBear3D } from './NetworkBullBear3D';

const SAMPLE_POSITIONS = parseCsv(SAMPLE_CSV).positions;

const TOP_TICKER_ITEMS: { sym: string; price: string; delta: string; up: boolean }[] = [
  { sym: 'NIFTY 50', price: '24,215.60', delta: '+1.12%', up: true },
  { sym: 'S&P 500', price: '6,827.41', delta: '+0.32%', up: true },
  ...SAMPLE_POSITIONS.slice(0, 3).map((p, idx) => {
    const deltas = ['+0.85%', '+2.65%', '-0.41%'];
    const ups = [true, true, false];
    return {
      sym: p.symbol,
      price: formatCurrency(p.price),
      delta: deltas[idx % deltas.length],
      up: ups[idx % ups.length],
    };
  }),
];

const TICKER_LABELS = ['NIFTY 50', 'S&P 500', 'AAPL', 'MSFT', 'GOOGL'] as const;

export function Hero() {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const launch = useLaunchStudio();
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const [modelsReady, setModelsReady] = useState(true);
  const [tickerItems, setTickerItems] = useState<{ sym: string; price: string; delta: string; up: boolean }[] | null>(null);
  const [liveFeed, setLiveFeed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    try {
      const cached = window.sessionStorage.getItem('mathvest_landing_quotes_v1');
      if (cached) {
        const parsed = JSON.parse(cached) as { items: { sym: string; price: string; delta: string; up: boolean }[]; at: number };
        if (Array.isArray(parsed?.items) && parsed.items.length > 0 && Date.now() - (parsed.at || 0) < 10 * 60_000) {
          setTickerItems(parsed.items);
          setLiveFeed(true);
        }
      }
    } catch {
      // ignore storage errors
    }

    async function loadQuotes() {
      try {
        const res = await fetch('/api/market/landing-quotes', { cache: 'no-store' });
        if (!res.ok) {
          if (!cancelled) setTickerItems((prev) => prev ?? TOP_TICKER_ITEMS);
          return;
        }
        const data = await res.json();
        if (!cancelled && data?.ok && data.live && Array.isArray(data.quotes) && data.quotes.length > 0) {
          const mapped = TICKER_LABELS
            .map((label) => {
              const q = data.quotes.find((item: { label: string }) => item.label === label);
              if (!q) return null;
              const priceStr =
                q.currency === 'USD'
                  ? formatCurrency(q.price)
                  : Number(q.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
              const up = Number(q.changePct) >= 0;
              const deltaStr = `${up ? '+' : ''}${Number(q.changePct).toFixed(2)}%`;
              return { sym: q.label, price: priceStr, delta: deltaStr, up };
            })
            .filter((item): item is { sym: string; price: string; delta: string; up: boolean } => item !== null);
          if (mapped.length > 0) {
            setTickerItems(mapped);
            setLiveFeed(true);
            try {
              window.sessionStorage.setItem('mathvest_landing_quotes_v1', JSON.stringify({ items: mapped, at: Date.now() }));
            } catch {
              // ignore storage errors
            }
            return;
          }
        }
        if (!cancelled) setTickerItems((prev) => prev ?? TOP_TICKER_ITEMS);
      } catch {
        if (!cancelled) setTickerItems((prev) => prev ?? TOP_TICKER_ITEMS);
      }
    }
    loadQuotes();
    const id = setInterval(loadQuotes, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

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
  const bgScale = useTransform(scrollYProgress, [0, 1], reduce ? [1, 1] : [1.02, 1.1]);
  const textY = useTransform(scrollYProgress, [0, 1], reduce ? [0, 0] : [0, 52]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.72], reduce ? [1, 1] : [1, 0.14]);

  const reveal = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 20 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <section
      ref={sectionRef}
      className="dark relative isolate flex min-h-[760px] flex-col justify-between overflow-hidden bg-[#070709] text-[#F4F0E8] lg:min-h-[100svh]"
    >
      {/* Networked Champagne-Gold Bull & Silver-Graphite Bear Backdrop */}
      <motion.div
        aria-hidden
        style={{
          scale: bgScale,
          x: reduce ? 0 : pointer.x * -9,
          y: reduce ? 0 : pointer.y * -5,
        }}
        className="pointer-events-none absolute -inset-4 -z-30 transition-transform duration-700 ease-out will-change-transform"
      >
        <Image
          src="/images/hero-network-bull-bear.jpg"
          alt=""
          fill
          priority
          unoptimized
          sizes="100vw"
          className="object-cover object-[28%_64%] sm:object-[36%_62%]"
        />
      </motion.div>


      {/* Live Atmospheric Embers & Subtle Mist Pulse */}
      <BullBearScene3D className="pointer-events-none absolute inset-0 -z-20 h-full w-full" />

      {/* Directional Vignettes preserving left headline readability while keeping Bull & Bear vivid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgba(7,7,9,0.92)_0%,rgba(7,7,9,0.68)_34%,rgba(7,7,9,0.12)_65%,rgba(7,7,9,0.35)_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-28 bg-gradient-to-t from-[#070709] via-[#070709]/60 to-transparent"
      />

      {/* Top Financial Reference Ticker Strip directly under Header */}
      <div className="relative mt-16 border-y border-[#F4F0E8]/[0.08] bg-[#070709]/75 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-6 py-2.5 sm:px-10">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-1 font-mono text-[11px] tabular-nums">
            {tickerItems
              ? tickerItems.map((item) => (
                  <span key={item.sym} className="inline-flex items-center gap-2">
                    <span className={liveFeed ? 'h-1.5 w-1.5 rounded-full bg-emerald-400' : 'h-1.5 w-1.5 rounded-full border border-[#F4F0E8]/25'} aria-hidden />
                    <span className="font-medium text-[#A1A1AA]">{item.sym}</span>
                    <span className="font-semibold text-[#F4F0E8]">{item.price}</span>
                    <span className={item.up ? 'text-emerald-400' : 'text-rose-400'}>
                      {item.up ? '▲' : '▼'} {item.delta}
                    </span>
                  </span>
                ))
              : TICKER_LABELS.map((sym) => (
                  <span key={sym} className="inline-flex items-center gap-2 opacity-60">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F4F0E8]/30" aria-hidden />
                    <span className="font-medium text-[#A1A1AA]">{sym}</span>
                    <span className="font-semibold text-[#F4F0E8]/50">—</span>
                  </span>
                ))}
          </div>
          <span className="hidden shrink-0 font-mono text-[10px] uppercase tracking-[0.16em] text-[#A1A1AA]/75 xl:inline">
            {liveFeed ? 'Live market feed' : 'Connecting live feed…'}
          </span>
        </div>
      </div>

      {/* Main Editorial Composition */}
      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative mx-auto flex w-full max-w-[1380px] flex-1 flex-col justify-center px-6 py-10 sm:px-10"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Editorial Headline & Actions */}
          <div className="lg:col-span-7">
            <motion.div {...reveal(0)} className="flex items-center gap-3.5">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.26em] text-[#C8A96E]">
                MathVest · Mathematically Invest
              </p>
              <span className="h-px w-10 bg-[#F4F0E8]/30" aria-hidden />
            </motion.div>

            <motion.h1
              {...reveal(0.08)}
              className="mt-5 text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.03em] text-[#F4F0E8] sm:text-[3.75rem] lg:text-[4.35rem]"
            >
              MathVest
              <br />
              <span className="font-[family-name:var(--font-editorial)] font-normal italic tracking-[-0.015em] text-[#C8A96E]">
                Mathematically
              </span>{' '}
              <span className="font-[family-name:var(--font-editorial)] font-normal italic tracking-[-0.015em] text-[#F4F0E8]">
                invest.
              </span>
            </motion.h1>

            <motion.p
              {...reveal(0.16)}
              className="mt-5 max-w-[490px] text-[15px] leading-6 text-[#D4D4D8]/85 sm:text-[15.5px] sm:leading-7"
            >
              Research, backtest, and statistically stress-test quantitative strategies across US and Indian markets
              before capital is at risk.
            </motion.p>

            <motion.div {...reveal(0.24)} className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={launch}
                className="group inline-flex items-center gap-2.5 rounded-full bg-[#F4F0E8] px-6 py-3 text-sm font-semibold text-[#09090C] transition-all hover:bg-[#C8A96E] active:scale-[0.98]"
              >
                Launch Quant Studio
                <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>

              <a
                href="#features"
                className="inline-flex items-center gap-2 rounded-full border border-[#F4F0E8]/25 bg-[#070709]/50 px-6 py-3 text-sm font-medium text-[#F4F0E8] backdrop-blur-sm transition-all hover:border-[#C8A96E]/60 hover:text-[#C8A96E]"
              >
                Explore Features
              </a>
            </motion.div>

            <motion.a
              {...reveal(0.3)}
              href="#features"
              className="mt-10 inline-flex items-center gap-2 border-l border-[#F4F0E8]/25 pl-3 font-mono text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA] transition hover:text-[#F4F0E8]"
            >
              Scroll to explore <ArrowDown className="h-3 w-3" />
            </motion.a>
          </div>
        </div>
      </motion.div>

      {/* Bottom MathVest Signature Strip */}
      <motion.div
        {...reveal(0.34)}
        className="relative mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-4 border-t border-[#F4F0E8]/10 px-6 py-4 font-mono text-[10.5px] tracking-[0.08em] text-[#A1A1AA] sm:px-10"
      >
        <div className="flex items-center gap-4">
          <span className="font-semibold tracking-[0.2em] text-[#F4F0E8]">MATHVEST</span>
          <span className="text-[#A1A1AA]/70">MATHEMATICALLY INVEST · RESEARCH FIRST</span>
        </div>
        <Link href="/learn" className="inline-flex items-center gap-1.5 text-[#C8A96E] transition hover:text-[#F4F0E8]">
          Learning Center <ArrowRight className="h-3 w-3" />
        </Link>
      </motion.div>
    </section>
  );
}
