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
