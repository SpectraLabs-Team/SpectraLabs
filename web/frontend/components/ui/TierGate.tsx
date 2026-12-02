'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ArrowRight, CheckCircle2, Clock, Lock, Sparkles } from 'lucide-react';
import { GlassCard } from './primitives';
import { startFreeTrial, TIER_META, useSubscriptionTier, type PlanTier } from '@/lib/useSubscriptionTier';
import { cn } from '@/lib/utils';

interface TierGateProps {
  requiredTier: PlanTier;
  featureName: string;
  description: string;
  highlights?: string[];
  children: ReactNode;
  compact?: boolean;
}

export function TierGate({
  requiredTier,
  featureName,
  description,
  highlights = [],
  children,
  compact = false,
}: TierGateProps) {
  const { tier, isTierAllowed, loading, trialEligible } = useSubscriptionTier();
  const [startingTrial, setStartingTrial] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);

  if (loading || isTierAllowed(requiredTier)) {
    return <>{children}</>;
  }

  const canStartTrial = tier === 'free' && trialEligible && (requiredTier === 'plus' || requiredTier === 'pro');
  const handleStartTrial = async () => {
    setStartingTrial(true);
    setTrialError(null);
    const res = await startFreeTrial(requiredTier === 'plus' ? 'plus' : 'pro');
    if (!res.ok) {
      setTrialError(res.error || 'Could not start free trial');
    }
    setStartingTrial(false);
  };

  const reqMeta = TIER_META[requiredTier];
  const curMeta = TIER_META[tier];

  if (compact) {
    return (
      <GlassCard className="border-amber-500/25 bg-amber-500/[0.03] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-400">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-ink">{featureName}</h4>
                <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase', reqMeta.badgeClass)}>
                  {reqMeta.label} · {reqMeta.price}
                </span>
              </div>
              <p className="mt-1 text-xs text-ink/65">{description}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canStartTrial && (
              <button
                type="button"
                disabled={startingTrial}
                onClick={handleStartTrial}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition disabled:opacity-50"
              >
                <Clock className="h-3.5 w-3.5" />
                {startingTrial ? 'Activating...' : '7-Day Free Trial'}
              </button>
            )}
            <Link
              href="/settings/billing"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-glow transition hover:opacity-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Upgrade to {reqMeta.short}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </GlassCard>
    );
  }

  return (
    <div className="mx-auto max-w-3xl py-8">
      <GlassCard className="relative overflow-hidden border-ink/10 p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />

        <div className="flex flex-col items-start gap-5">
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className={cn('rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase', reqMeta.badgeClass)}>
                    {reqMeta.label} Feature
                  </span>
                  <span className="font-mono text-xs text-ink/45">
                    Current: {curMeta.label}
                  </span>
                </div>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink">{featureName}</h2>
              </div>
            </div>
            <div className="text-right font-mono">
              <span className="text-lg font-bold text-ink">{reqMeta.price}</span>
              <span className="block text-[11px] text-ink/45">or save 17% yearly</span>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-ink/70">{description}</p>

          {highlights.length > 0 && (
            <div className="w-full rounded-xl border border-ink/[0.08] bg-ink/[0.02] p-4">
              <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink/45">
                Included when you upgrade to {reqMeta.label}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {highlights.map((item) => (
                  <div key={item} className="flex items-start gap-2 text-xs text-ink/80">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trialError && (
            <p className="text-xs text-loss">{trialError}</p>
          )}

          <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-ink/[0.07] pt-5">
            <p className="text-xs text-ink/50">
              {canStartTrial
                ? 'Try 7 days free with zero card required, or subscribe anytime via Razorpay / UPI.'
                : 'Upgrade anytime with Razorpay Checkout (UPI QR, Cards, NetBanking) & GST invoicing.'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              {canStartTrial && (
                <button
                  type="button"
                  disabled={startingTrial}
                  onClick={handleStartTrial}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <Clock className="h-4 w-4" />
                  {startingTrial ? 'Activating 7-Day Trial...' : `Start 7-Day Free Trial (${reqMeta.short})`}
                </button>
              )}
              <Link
                href="/settings/billing"
                className="inline-flex items-center gap-2 rounded-xl bg-accent-gradient px-5 py-2.5 text-xs font-semibold text-onaccent shadow-glow transition hover:opacity-95"
              >
                <Sparkles className="h-4 w-4" />
                Compare Plans &amp; Upgrade to {reqMeta.short}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
