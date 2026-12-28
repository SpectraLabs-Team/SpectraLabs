'use client';

import Link from 'next/link';
import { Lock, X, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TIER_META, type PlanTier } from '@/lib/useSubscriptionTier';

interface TierUpgradeModalProps {
  feature: string;
  requiredTier: PlanTier;
  onClose: () => void;
}

export function TierUpgradeModal({ feature, requiredTier, onClose }: TierUpgradeModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-ink/15 bg-panel p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase', TIER_META[requiredTier].badgeClass)}>
                {TIER_META[requiredTier].label} · {TIER_META[requiredTier].price}
              </span>
              <h3 className="mt-1 text-base font-semibold text-ink">{feature}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink/50 hover:bg-ink/10 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink/70">
          Free Starter includes EOD charting (`1D`, `1W`, `1M`) and 8 core indicators. Upgrade to{' '}
          <strong className="text-ink">{TIER_META[requiredTier].label}</strong> to unlock{' '}
          {feature.toLowerCase()}.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5"
          >
            Stay on Free
          </button>
          <Link
            href="/settings/billing"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white shadow-glow hover:opacity-95"
          >
            <Zap className="h-3.5 w-3.5" />
            Upgrade Plan
          </Link>
        </div>
      </div>
    </div>
  );
}
