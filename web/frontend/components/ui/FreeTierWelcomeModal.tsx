'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, Lock, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { startFreeTrial, useSubscriptionTier } from '@/lib/useSubscriptionTier';

export function FreeTierWelcomeModal() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { tier, loading, trialEligible } = useSubscriptionTier();
  const [open, setOpen] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user || isAdmin || tier !== 'free') return;
    try {
      const key = `spectra_free_tier_popup_shown_${user.email}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        queueMicrotask(() => setOpen(true));
      }
    } catch {
      queueMicrotask(() => setOpen(true));
    }
  }, [loading, user, isAdmin, tier]);

  if (!open || isAdmin || tier !== 'free') return null;

  const handleStartTrial = async () => {
    setStartingTrial(true);
    setError(null);
    const res = await startFreeTrial('pro');
    setStartingTrial(false);
    if (!res.ok) {
      setError(res.error || 'Could not start free trial');
      return;
    }
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-ink/15 bg-panel shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-accent/15 blur-3xl" />

        {/* Header */}
        <div className="flex items-start justify-between border-b border-ink/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-full border border-ink/15 bg-ink/5 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink/70">
                Free Starter Plan · ₹0/mo
              </span>
              <h2 className="mt-1 text-base font-bold text-ink">Welcome to MathVest</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="rounded-lg p-1 text-ink/40 hover:bg-ink/10 hover:text-ink transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6 text-xs">
          <p className="leading-relaxed text-ink/75">
            You are currently signed in on the <strong className="text-ink">Free Starter</strong> tier. You have access to EOD charting, 8 core indicators, 5 backtests/day, basic EOD screening, and sample datasets.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-ink/10 bg-canvas/50 p-3.5 space-y-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Included in Free
              </p>
              <ul className="space-y-1.5 text-[11px] text-ink/80">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>5 EOD Backtests / day</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>8 Core Technical Indicators</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>3 Curated Sample Datasets</span>
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-3.5 space-y-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                Unlock on Paid / Trial
              </p>
              <ul className="space-y-1.5 text-[11px] text-ink/75">
                <li className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>1m / 15m Bars &amp; Live Feeds</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>Alpha, Risk &amp; Optimization Labs</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>Alpaca, Zerodha &amp; DhanHQ</span>
                </li>
              </ul>
            </div>
          </div>

          {error && <p className="text-xs text-loss">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-ink/10 bg-panel/80 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-xl border border-ink/15 px-4 py-2 text-xs font-semibold text-ink/70 hover:bg-ink/5 transition"
          >
            Continue on Free
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings/billing"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-ink/15 bg-ink/[0.04] px-3.5 py-2 text-xs font-semibold text-ink hover:bg-ink/10 transition"
            >
              View Plans
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {trialEligible && (
              <button
                type="button"
                disabled={startingTrial}
                onClick={handleStartTrial}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md hover:bg-emerald-500 transition disabled:opacity-50"
              >
                <Clock className="h-3.5 w-3.5" />
                {startingTrial ? 'Activating...' : 'Start 7-Day Pro Free Trial'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
