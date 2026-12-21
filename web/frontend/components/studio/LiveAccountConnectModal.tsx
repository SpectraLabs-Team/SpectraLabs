'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, KeyRound, Lock, ShieldAlert, X } from 'lucide-react';
import {
  LIVE_AGREEMENT_CLAUSES,
  brokerDisplayName,
  isLiveProviderAvailable,
  type LiveBrokerProvider,
} from '@/lib/liveAccount';
import { TIER_LIMITS, useSubscriptionTier } from '@/lib/useSubscriptionTier';
import { cn } from '@/lib/utils';

export function LiveAccountConnectModal({
  open,
  onClose,
  onConnect,
}: {
  open: boolean;
  onClose: () => void;
  onConnect: (params: {
    broker: LiveBrokerProvider;
    accountLabel: string;
    acknowledgedNoAdvice: boolean;
    acknowledgedNoLossLiability: boolean;
  }) => void;
}) {
  const { tier } = useSubscriptionTier();
  const canConnectLive = TIER_LIMITS[tier].liveBrokerAllowed;

  const [broker, setBroker] = useState<LiveBrokerProvider>('groww');
  const [accountLabel, setAccountLabel] = useState('');
  const [apiKeyHint, setApiKeyHint] = useState('');
  const [noAdvice, setNoAdvice] = useState(false);
  const [noLossLiability, setNoLossLiability] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const providerAvailable = isLiveProviderAvailable(broker);
  const canSubmit =
    canConnectLive &&
    providerAvailable &&
    noAdvice &&
    noLossLiability &&
    confirmText.trim().toUpperCase() === 'I AGREE';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConnectLive) return;
    if (!providerAvailable) {
      setError(`${brokerDisplayName(broker)} live integration is not available yet. Please use Groww — we will support ${brokerDisplayName(broker)} in future updates.`);
      return;
    }
    if (!noAdvice || !noLossLiability || confirmText.trim().toUpperCase() !== 'I AGREE') {
      setError('Please check both agreement boxes and type "I AGREE" to connect your live account.');
      return;
    }
    setError('');
    onConnect({
      broker,
      accountLabel: accountLabel.trim() || `${brokerDisplayName(broker)}${apiKeyHint ? ` (${apiKeyHint.slice(-4)})` : ''}`,
      acknowledgedNoAdvice: noAdvice,
      acknowledgedNoLossLiability: noLossLiability,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-connect-title"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 id="live-connect-title" className="text-base font-semibold text-ink">
                Live Brokerage Account Integration
              </h2>
              <p className="text-xs text-ink/55">
                Connect your live brokerage account · Included in Pro, Institutional &amp; Customized Paid Plans
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live integration modal"
            className="rounded-lg p-1 text-ink/50 hover:bg-ink/10 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!canConnectLive ? (
          <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-ink">
                  Live Brokerage Integration requires Pro Trader, Institutional, or a Customized Paid Plan
                </p>
                <p className="text-ink/65">
                  Your current tier (<span className="font-mono uppercase">{tier}</span>) includes Paper Trading only.
                  Add the <strong>Live Broker Account Integration</strong> module in your Customized Paid Plan or upgrade to Pro.
                </p>
                <Link
                  href="/account?tab=billing"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 font-semibold text-onaccent shadow-glow"
                >
                  Customize Paid Plan / Upgrade →
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs text-ink/70">
                Live Broker Provider
                <select
                  value={broker}
                  onChange={(e) => {
                    setBroker(e.target.value as LiveBrokerProvider);
                    setError('');
                  }}
                  className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-3 py-2 text-xs text-ink"
                >
                  <option value="groww">Groww (Live — Available Now)</option>
                  <option value="alpaca">Alpaca Live Markets (Coming in Future Updates)</option>
                  <option value="zerodha">Zerodha Kite Connect (Coming in Future Updates)</option>
                  <option value="dhan">DhanHQ Live (Coming in Future Updates)</option>
                </select>
              </label>
              <label className="block text-xs text-ink/70">
                Account Label (Optional)
                <input
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder="e.g. Main Margin Account"
                  className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-3 py-2 text-xs text-ink"
                />
              </label>
            </div>

            {!providerAvailable && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] p-3.5 text-xs text-amber-200">
                <p className="font-semibold text-amber-300">
                  {brokerDisplayName(broker)} is not available yet
                </p>
                <p className="mt-1 text-ink/75">
                  Live integration for {brokerDisplayName(broker)} is not available right now. Please use{' '}
                  <strong>Groww</strong> to connect your live account — we will add {brokerDisplayName(broker)} in future updates.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setBroker('groww');
                    setError('');
                  }}
                  className="mt-2.5 rounded-lg bg-accent px-3 py-1 text-[11px] font-semibold text-onaccent"
                >
                  Switch to Groww Live
                </button>
              </div>
            )}

            <label className="block text-xs text-ink/70">
              {broker === 'groww' ? 'Groww Live API Key / Client ID' : 'Live API Key ID / Client ID'}
              <div className="relative mt-1">
                <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink/40" />
                <input
                  value={apiKeyHint}
                  onChange={(e) => setApiKeyHint(e.target.value)}
                  placeholder="Enter live key ID (or use saved keys in Settings → Broker Keys)"
                  className="w-full rounded-lg border border-ink/15 bg-canvas py-2 pl-8 pr-3 font-mono text-xs text-ink"
                />
              </div>
            </label>

            {/* Mandatory Non-Advisory & Loss Liability Agreement */}
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.05] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Mandatory Live Trading Non-Advisory &amp; Loss Liability Agreement
              </div>
              <div className="mt-2.5 max-h-44 space-y-2.5 overflow-y-auto pr-1 text-[11px] leading-relaxed text-ink/75">
                {LIVE_AGREEMENT_CLAUSES.map((c) => (
                  <div key={c.title} className="rounded-lg border border-ink/[0.07] bg-canvas/50 p-2.5">
                    <p className="font-semibold text-ink">{c.title}</p>
                    <p className="mt-0.5 text-ink/65">{c.body}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 space-y-2 text-xs">
                <label className="flex items-start gap-2 text-ink/85">
                  <input
                    type="checkbox"
                    checked={noAdvice}
                    onChange={(e) => setNoAdvice(e.target.checked)}
                    className="mt-0.5 rounded border-ink/25"
                  />
                  <span>
                    I understand and agree that <strong>MathVest does NOT give trading or investment advice</strong>.
                  </span>
                </label>
                <label className="flex items-start gap-2 text-ink/85">
                  <input
                    type="checkbox"
                    checked={noLossLiability}
                    onChange={(e) => setNoLossLiability(e.target.checked)}
                    className="mt-0.5 rounded border-ink/25"
                  />
                  <span>
                    I understand and agree that <strong>MathVest / MathVest is NOT responsible for any financial loss</strong> resulting from live trading.
                  </span>
                </label>
              </div>

              <label className="mt-3 block text-[11px] text-ink/70">
                Type <code className="rounded bg-ink/10 px-1 py-0.5 font-mono text-ink">I AGREE</code> to confirm:
                <input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="I AGREE"
                  className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 font-mono text-xs text-ink"
                />
              </label>
            </div>

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/70 hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition',
                  canSubmit
                    ? 'bg-rose-600 text-white shadow-sm hover:bg-rose-500'
                    : 'cursor-not-allowed bg-ink/10 text-ink/40',
                )}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Accept Agreement &amp; Connect Live Account
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
