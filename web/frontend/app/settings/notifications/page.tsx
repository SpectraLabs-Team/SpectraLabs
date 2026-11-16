'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertHistory } from '@/components/alerts/AlertHistory';

function NotificationsContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const unsubscribeParam = searchParams.get('unsubscribe');
  const initialTab = searchParams.get('tab') === 'history' ? 'history' : 'preferences';

  const [activeTab, setActiveTab] = useState<'preferences' | 'history'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [unsubscribed, setUnsubscribed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [emailEnabled, setEmailEnabled] = useState(false);
  const [webhookEnabled, setWebhookEnabled] = useState(false);
  const [digestEnabled, setDigestEnabled] = useState(true);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState('22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('08:00');
  const [timezone, setTimezone] = useState('UTC');
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      setLoading(true);
      if (token && (unsubscribeParam === '1' || unsubscribeParam === 'true')) {
        try {
          const res = await fetch(`/api/v1/alerts/unsubscribe?token=${encodeURIComponent(token)}&channel=email`);
          if (res.ok) {
            setUnsubscribed(true);
            setEmailEnabled(false);
          } else {
            setError('The unsubscribe link is invalid or expired.');
          }
        } catch {
          setError('Failed to process unsubscribe request.');
        }
      } else {
        try {
          const res = await fetch('/api/engine/api/v1/me/alerts/preferences');
          if (res.ok) {
            const data = await res.json();
            setEmailEnabled(Boolean(data.email_enabled));
            setWebhookEnabled(Boolean(data.webhook_enabled));
            setDigestEnabled(data.digest_enabled !== undefined ? Boolean(data.digest_enabled) : true);
            setQuietHoursEnabled(Boolean(data.quiet_hours_enabled));
            if (data.quiet_hours_start) setQuietHoursStart(data.quiet_hours_start);
            if (data.quiet_hours_end) setQuietHoursEnd(data.quiet_hours_end);
            if (data.timezone) setTimezone(data.timezone);
          }
        } catch {
          // Unauthenticated or offline
        }
      }
      setLoading(false);
    }
    init();
  }, [token, unsubscribeParam]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const res = await fetch('/api/engine/api/v1/me/alerts/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email_enabled: emailEnabled,
          webhook_enabled: webhookEnabled,
          digest_enabled: digestEnabled,
          quiet_hours_enabled: quietHoursEnabled,
          quiet_hours_start: quietHoursStart,
          quiet_hours_end: quietHoursEnd,
          timezone,
        }),
      });
      if (res.ok) {
        setSavedMessage('Preferences saved successfully.');
        setUnsubscribed(false);
      } else {
        setError('Failed to save preferences. Sign in to update your notification settings.');
      }
    } catch {
      setError('An unexpected error occurred while saving.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#040711] text-[#F1F5F9] px-4 py-12 flex justify-center items-start">
      <div
        className={`w-full ${
          activeTab === 'history' ? 'max-w-2xl' : 'max-w-lg'
        } bg-[#0B0F19] border border-white/10 rounded-2xl p-8 shadow-2xl transition-all`}
      >
        <div className="mb-6 pb-4 border-b border-white/5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold tracking-wider text-[#00F2FE] uppercase">
              Spectra Labs · Notification Settings
            </span>
            <Link href="/studio" className="text-xs text-[#94A3B8] hover:text-white underline">
              Back to Studio
            </Link>
          </div>
          <h1 className="text-2xl font-bold mt-2 text-white">Alerts & Notifications</h1>
          <p className="text-sm text-[#94A3B8] mt-1">
            Manage your delivery preferences and view the audit log of all triggered alerts.
          </p>

          <div className="flex items-center gap-2 mt-5">
            <button
              type="button"
              onClick={() => setActiveTab('preferences')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'preferences'
                  ? 'bg-white/10 text-white border border-white/15'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Preferences
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'history'
                  ? 'bg-white/10 text-white border border-white/15'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Alert History
            </button>
          </div>
        </div>

        {activeTab === 'history' ? (
          <AlertHistory />
        ) : loading ? (
          <div className="py-8 text-center text-sm text-[#64748B]">Loading preferences...</div>
        ) : (
          <div>
            {unsubscribed && (
              <div className="mb-6 p-4 rounded-xl bg-rose-950/30 border border-rose-500/30 text-sm text-rose-200">
                <div className="font-semibold text-rose-400 mb-1">Unsubscribed successfully</div>
                You have been unsubscribed from email alerts. You will not receive any further alert emails.
              </div>
            )}

            {savedMessage && (
              <div className="mb-6 p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-sm text-emerald-200">
                {savedMessage}
              </div>
            )}

            {error && (
              <div className="mb-6 p-4 rounded-xl bg-amber-950/30 border border-amber-500/30 text-sm text-amber-200">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-6">
              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <div>
                  <div className="font-medium text-white text-sm">Email Alerts</div>
                  <div className="text-xs text-[#94A3B8] mt-0.5">
                    Receive immediate emails for risk breaches and notifications for finished backtests. Off by default.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-white/5 text-[#00F2FE] focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <div>
                  <div className="font-medium text-white text-sm">Webhook Alerts</div>
                  <div className="text-xs text-[#94A3B8] mt-0.5">
                    Deliver signed HTTPS webhook payloads to your configured endpoints (Phase M27b).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={webhookEnabled}
                  onChange={(e) => setWebhookEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-white/5 text-[#00F2FE] focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/5">
                <div>
                  <div className="font-medium text-white text-sm">Hourly Digest (Decision 4)</div>
                  <div className="text-xs text-[#94A3B8] mt-0.5">
                    Batch finished backtest and paper trading events into an hourly digest email to prevent floods. Risk breaches always deliver at once.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={digestEnabled}
                  onChange={(e) => setDigestEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-white/5 text-[#00F2FE] focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="font-medium text-white text-sm">Quiet Hours (Decision 7)</div>
                    <div className="text-xs text-[#94A3B8] mt-0.5">
                      Hold non-urgent emails during your night hours in your local time zone. Risk breaches are never delayed.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={quietHoursEnabled}
                    onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                    className="h-5 w-5 rounded border-white/20 bg-white/5 text-[#00F2FE] focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                  />
                </div>
                {quietHoursEnabled && (
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/5">
                    <div>
                      <label className="text-[11px] text-[#64748B] block mb-1">Start (HH:MM)</label>
                      <input
                        type="text"
                        value={quietHoursStart}
                        onChange={(e) => setQuietHoursStart(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#00F2FE]"
                        placeholder="22:00"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[#64748B] block mb-1">End (HH:MM)</label>
                      <input
                        type="text"
                        value={quietHoursEnd}
                        onChange={(e) => setQuietHoursEnd(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#00F2FE]"
                        placeholder="08:00"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-[#64748B] block mb-1">Timezone</label>
                      <input
                        type="text"
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-[#00F2FE]"
                        placeholder="IST, UTC, EST"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#00F2FE] text-[#040711] font-semibold text-xs tracking-wide hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#040711] text-white p-8">Loading...</div>}>
      <NotificationsContent />
    </Suspense>
  );
}
