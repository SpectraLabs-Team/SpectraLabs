'use client';

import Image from 'next/image';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { type ReactNode, useRef } from 'react';
import { cn } from '@/lib/utils';

export function GlassCard({ className, children, as: Tag = 'div', ...rest }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cn('glass shadow-panel', className)} {...rest}>
      {children}
    </Tag>
  );
}

/** A card whose border glows where the cursor is. */
export function GlowCard({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
      className={cn('glow-card glass shadow-panel', className)}
    >
      {children}
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
  label,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-lg border border-ink/10 bg-canvas/70 p-0.5', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative flex-1 whitespace-nowrap rounded-md font-medium transition-colors',
              size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
              active ? 'text-onaccent' : 'text-ink/60 hover:text-ink/90',
            )}
          >
            {active && <motion.span layoutId={`seg-${label}`} className="absolute inset-0 rounded-md bg-emerald-900 shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function RangeSlider({
  value,
  min,
  max,
  step,
  onChange,
  label,
  display,
  hint,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
  display: ReactNode;
  hint?: ReactNode;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <span className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium text-ink/60">{label}</span>
        <span className="num text-sm font-semibold text-ink/90">{display}</span>
      </span>
      <input
        type="range"
        className="range w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${fill}%` } as React.CSSProperties}
      />
      {hint && <span className="mt-1.5 flex justify-between text-[10px] text-ink/50 num">{hint}</span>}
    </label>
  );
}

export function StatusDot({ tone }: { tone: 'online' | 'offline' | 'checking' }) {
  return (
    <span className="relative flex h-2 w-2">
      {tone === 'online' && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-profit opacity-60" />}
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', tone === 'online' ? 'bg-profit' : tone === 'offline' ? 'bg-loss' : 'bg-slate-500 animate-pulse-dot')} />
    </span>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'profit' | 'loss' | 'caution'; className?: string }) {
  const tones = {
    neutral: 'border-ink/10 bg-ink/[0.04] text-ink/75',
    accent: 'border-accent/30 bg-accent/10 text-accent',
    profit: 'border-profit/30 bg-profit/10 text-profit',
    loss: 'border-loss/30 bg-loss/10 text-loss',
    caution: 'border-caution/30 bg-caution/10 text-caution',
  } as const;
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider', tones[tone], className)}>{children}</span>;
}

const LOADER_TICKS = ['+0.42', '1.84', '-0.19', '2.15', '+0.73', '-0.08', '1.96', '+0.31'];

/**
 * Financial-data-inspired vertical numerical stream loader (no fake progress percentages).
 */
export function NumericMarketLoader({ className, label = 'Computing' }: { className?: string; label?: string }) {
  const reduce = useReducedMotion();
  return (
    <span
      className={cn('inline-flex items-center gap-2 font-mono text-[11px] tabular-nums leading-none', className)}
      role="status"
      aria-label={label}
    >
      <span
        aria-hidden
        className="relative inline-flex h-4 w-11 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)]"
      >
        {reduce ? (
          <span className="flex h-4 items-center text-accent">+0.42</span>
        ) : (
          <motion.span
            className="flex flex-col text-accent"
            animate={{ y: ['0%', '-50%'] }}
            transition={{ duration: 2.8, ease: 'linear', repeat: Infinity }}
          >
            {[...LOADER_TICKS, ...LOADER_TICKS].map((val, idx) => (
              <span key={idx} className="flex h-4 items-center justify-end pr-0.5 tracking-tight">
                {val}
              </span>
            ))}
          </motion.span>
        )}
      </span>
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <NumericMarketLoader className={className} />;
}

/** A number that cross-fades when it changes. */
export function AnimatedValue({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cn('relative inline-block', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={value} initial={{ opacity: 0, y: 6, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }} transition={{ duration: 0.22 }} className="inline-block">
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Brand logo. Renders the MathVest emblem and wordmark (`/images/mathvest-logo.png`).
 */
export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center justify-center', className)}>
      <Image
        src="/images/mathvest-logo.png"
        alt="MathVest"
        width={compact ? 36 : 44}
        height={compact ? 32 : 38}
        priority
        className={cn(
          'shrink-0 rounded-md object-contain',
          compact ? 'h-8 w-auto' : 'h-9 w-auto'
        )}
      />
    </span>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-lg border border-loss/30 bg-loss/[0.08] px-3 py-2.5 text-xs leading-5 text-rose-700 dark:text-rose-200">
      {children}
    </div>
  );
}
