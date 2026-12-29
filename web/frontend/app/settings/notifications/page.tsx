'use client';

import { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertHistory } from '@/components/alerts/AlertHistory';
import { AlertRulesTable } from '@/components/studio/alerts/AlertRulesTable';
import { Footer } from '@/components/landing/Footer';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { isWebPushSupported, registerPushSubscription, unregisterPushSubscription } from '@/lib/webpush';
import { Bell, MessageSquare, Send, CheckCircle2, AlertCircle, ExternalLink, ShieldCheck, Smartphone, RefreshCw } from 'lucide-react';

interface WebhookItem {
  id: string;
  url: string;
  description: string;
  masked_secret: string;
  enabled: boolean;
  created_at: string;
}

function NotificationsContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const unsubscribeParam = searchParams.get('unsubscribe');
  const initialTab = searchParams.get('tab') === 'rules'
    ? 'rules'
    : searchParams.get('tab') === 'history'
    ? 'history'
    : searchParams.get('tab') === 'webhooks'
    ? 'webhooks'
    : 'preferences';

  const [activeTab, setActiveTab] = useState<'preferences' | 'rules' | 'webhooks' | 'history'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [unsubscribed, setUnsubscribed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [emailEnabled, setEmailEnabled] = useState(false);
  const [webhookEnabled, setWebhookEnabled] = useState(false);
  const [inAppEnabled, setInAppEnabled] = useState(false);
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [webPushEnabled, setWebPushEnabled] = useState(false);
  const [digestEnabled, setDigestEnabled] = useState(true);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(false);
  const [quietHoursStart, setQuietHoursStart] = useState('22:00');
  const [quietHoursEnd, setQuietHoursEnd] = useState('08:00');
  const [timezone, setTimezone] = useState('UTC');
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  // Telegram state
  const [telegramConnected, setTelegramConnected] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState<string | null>(null);
  const [telegramPairingToken, setTelegramPairingToken] = useState<string | null>(null);
  const [telegramBotUsername, setTelegramBotUsername] = useState<string>('MathVestAlertsBot');
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [telegramMessage, setTelegramMessage] = useState<string | null>(null);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const pairingPollRef = useRef<NodeJS.Timeout | null>(null);

  // Web Push state
  const [webPushSupported, setWebPushSupported] = useState(false);
  const [webPushPermission, setWebPushPermission] = useState<NotificationPermission>('default');
  const [webPushLoading, setWebPushLoading] = useState(false);
  const [webPushMessage, setWebPushMessage] = useState<string | null>(null);
  const [webPushError, setWebPushError] = useState<string | null>(null);

  // Webhooks state
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [newUrl, setNewUrl] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [addingWebhook, setAddingWebhook] = useState(false);
  const [webhookMessage, setWebhookMessage] = useState<string | null>(null);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [newlyCreatedSecret, setNewlyCreatedSecret] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  const loadTelegramStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/engine/api/v1/alerts/telegram/status');
      if (res.ok) {
        const data = await res.json();
        setTelegramConnected(Boolean(data.paired));
        setTelegramChatId(data.chat_id || null);
        if (data.bot_username) setTelegramBotUsername(data.bot_username);
        return Boolean(data.paired);
      }
    } catch {
      // offline or unauthenticated
    }
    return false;
  }, []);

  const loadWebPushStatus = useCallback(async () => {
    if (typeof window !== 'undefined') {
      const supported = isWebPushSupported();
      setWebPushSupported(supported);
      if (supported && 'Notification' in window) {
        setWebPushPermission(Notification.permission);
      }
    }
  }, []);

  async function loadWebhooks() {
    try {
      const res = await fetch('/api/engine/api/v1/alerts/webhooks');
      if (res.ok) {
        const data = await res.json();
        setWebhooks(data.webhooks || []);
      }
    } catch {
      // Offline or unauthenticated
    }
  }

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
            setInAppEnabled(Boolean(data.in_app_enabled));
            setTelegramEnabled(Boolean(data.telegram_enabled));
            setWebPushEnabled(Boolean(data.web_push_enabled));
            setDigestEnabled(data.digest_enabled !== undefined ? Boolean(data.digest_enabled) : true);
            setQuietHoursEnabled(Boolean(data.quiet_hours_enabled));
            if (data.quiet_hours_start) setQuietHoursStart(data.quiet_hours_start);
            if (data.quiet_hours_end) setQuietHoursEnd(data.quiet_hours_end);
            if (data.timezone) setTimezone(data.timezone);
          }
        } catch {
          // Unauthenticated or offline
        }
        await Promise.all([loadWebhooks(), loadTelegramStatus(), loadWebPushStatus()]);
      }
      setLoading(false);
    }
    init();

    return () => {
      if (pairingPollRef.current) clearInterval(pairingPollRef.current);
    };
  }, [token, unsubscribeParam, loadTelegramStatus, loadWebPushStatus]);

  const handleConnectTelegram = async () => {
    setTelegramLoading(true);
    setTelegramError(null);
    setTelegramMessage(null);
    try {
      const res = await fetch('/api/engine/api/v1/alerts/telegram/pair', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setTelegramPairingToken(data.token);
        if (data.bot_username) setTelegramBotUsername(data.bot_username);

        // Start polling for pairing confirmation
        if (pairingPollRef.current) clearInterval(pairingPollRef.current);
        pairingPollRef.current = setInterval(async () => {
          const paired = await loadTelegramStatus();
          if (paired) {
            setTelegramMessage('Telegram account paired successfully!');
            setTelegramPairingToken(null);
            setTelegramEnabled(true);
            if (pairingPollRef.current) clearInterval(pairingPollRef.current);
          }
        }, 3000);
      } else {
        setTelegramError('Failed to generate Telegram pairing token.');
      }
    } catch {
      setTelegramError('Failed to contact engine for Telegram pairing.');
    } finally {
      setTelegramLoading(false);
    }
  };

  const handleTestTelegram = async () => {
    setTelegramLoading(true);
    setTelegramMessage(null);
    setTelegramError(null);
    try {
      const res = await fetch('/api/engine/api/v1/alerts/telegram/test', { method: 'POST' });
      if (res.ok) {
        setTelegramMessage('Test alert sent to your Telegram chat!');
      } else {
        const data = await res.json();
        setTelegramError(data.error || 'Failed to send test alert.');
      }
    } catch {
      setTelegramError('Connection error sending Telegram test alert.');
    } finally {
      setTelegramLoading(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    if (!confirm('Disconnect Telegram? You will no longer receive alerts via Telegram.')) return;
    setTelegramLoading(true);
    try {
      const res = await fetch('/api/engine/api/v1/alerts/telegram/disconnect', { method: 'POST' });
      if (res.ok) {
        setTelegramConnected(false);
        setTelegramChatId(null);
        setTelegramEnabled(false);
        setTelegramMessage('Telegram account disconnected.');
      }
    } catch {
      setTelegramError('Failed to disconnect Telegram.');
    } finally {
      setTelegramLoading(false);
    }
  };

  const handleEnableWebPush = async () => {
    setWebPushLoading(true);
    setWebPushError(null);
    setWebPushMessage(null);
    try {
      const keyRes = await fetch('/api/engine/api/v1/alerts/webpush/vapid-key');
      if (!keyRes.ok) throw new Error('Failed to retrieve VAPID public key from engine.');
      const { public_key: vapidKey } = await keyRes.json();

      const subscription = await registerPushSubscription(vapidKey);
      if (!subscription) throw new Error('Could not establish push subscription.');

      const subRes = await fetch('/api/engine/api/v1/alerts/webpush/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription),
      });

      if (subRes.ok) {
        setWebPushEnabled(true);
        setWebPushPermission('granted');
        setWebPushMessage('Web Push notifications enabled for this browser!');
      } else {
        throw new Error('Failed to save push subscription with engine.');
      }
    } catch (err: unknown) {
      setWebPushError(err instanceof Error ? err.message : 'Failed to enable Web Push.');
    } finally {
      setWebPushLoading(false);
    }
  };

  const handleDisableWebPush = async () => {
    setWebPushLoading(true);
    setWebPushError(null);
    setWebPushMessage(null);
    try {
      const endpoint = await unregisterPushSubscription();
      if (endpoint) {
        await fetch('/api/engine/api/v1/alerts/webpush/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        });
      }
      setWebPushEnabled(false);
      setWebPushMessage('Web Push notifications disabled for this browser.');
    } catch {
      setWebPushError('Failed to unregister Web Push.');
    } finally {
      setWebPushLoading(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMessage(null);
    setError(null);

    try {
      const res = await fetch('/api/engine/api/v1/me/alerts/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email_enabled: emailEnabled,
          webhook_enabled: webhookEnabled,
          in_app_enabled: inAppEnabled,
          telegram_enabled: telegramEnabled,
          web_push_enabled: webPushEnabled,
          digest_enabled: digestEnabled,
          quiet_hours_enabled: quietHoursEnabled,
          quiet_hours_start: quietHoursStart,
          quiet_hours_end: quietHoursEnd,
          timezone: timezone.trim() || 'UTC',
        }),
      });

      if (res.ok) {
        setSavedMessage('Notification preferences updated successfully.');
      } else {
        setError('Failed to save preferences.');
      }
    } catch {
      setError('An error occurred while saving.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUrl.startsWith('https://')) {
      setWebhookError('Webhook URL must use HTTPS.');
      return;
    }
    setAddingWebhook(true);
    setWebhookError(null);
    setWebhookMessage(null);

    try {
      const res = await fetch('/api/engine/api/v1/alerts/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: newUrl.trim(), description: newDesc.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewUrl('');
        setNewDesc('');
        setNewlyCreatedSecret(data.webhook.signing_secret);
        setWebhookMessage('Webhook endpoint registered successfully.');
        await loadWebhooks();
      } else {
        setWebhookError(data.error || 'Failed to register webhook.');
      }
    } catch {
      setWebhookError('Failed to communicate with engine.');
    } finally {
      setAddingWebhook(false);
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    if (!confirm('Are you sure you want to delete this webhook destination?')) return;
    try {
      const res = await fetch(`/api/engine/api/v1/alerts/webhooks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setWebhooks((prev) => prev.filter((w) => w.id !== id));
      }
    } catch {
      // continue
    }
  };

  const handleRotateSecret = async (id: string) => {
    if (!confirm('Rotate signing secret? Payloads signed with the previous secret will no longer verify.')) return;
    try {
      const res = await fetch(`/api/engine/api/v1/alerts/webhooks/${id}/rotate`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setNewlyCreatedSecret(data.new_signing_secret);
        setWebhookMessage(`Secret rotated for endpoint. Copy the new secret below.`);
        await loadWebhooks();
      } else {
        setWebhookError(data.error || 'Failed to rotate secret.');
      }
    } catch {
      setWebhookError('Failed to rotate secret.');
    }
  };

  const handleTestWebhook = async (id: string) => {
    setTestingId(id);
    setTestResults((prev) => ({ ...prev, [id]: { ok: false, message: 'Sending test ping...' } }));
    try {
      const res = await fetch(`/api/engine/api/v1/alerts/webhooks/${id}/test`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setTestResults((prev) => ({
          ...prev,
          [id]: { ok: true, message: `Delivered (HTTP ${data.status_code}, ${data.duration_ms}ms)` },
        }));
      } else {
        setTestResults((prev) => ({
          ...prev,
          [id]: { ok: false, message: `Failed: ${data.error || 'Connection error'}` },
        }));
      }
    } catch (e: unknown) {
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: false, message: `Test failed: ${e instanceof Error ? e.message : 'Unknown'}` },
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] dark:bg-zinc-950 text-ink p-6 md:p-12">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider text-emerald-900 dark:text-emerald-400 font-mono">Settings</span>
            <span className="text-xs text-ink/50">/</span>
            <Link href="/studio" className="text-xs text-ink/60 hover:text-ink underline">
              Back to Studio
            </Link>
            </div>
            <div className="flex items-center gap-2 text-xs text-ink/60">
              <span>Appearance</span>
              <ThemeToggle />
            </div>
          </div>
          <h1 className="text-2xl font-bold mt-2 text-ink">Alerts & Notifications</h1>
          <p className="text-sm text-ink/60 mt-1">
            Manage your delivery preferences, configure webhooks, and inspect delivery outcomes.
          </p>

          <div className="flex items-center gap-2 mt-5">
            <button
              type="button"
              onClick={() => setActiveTab('preferences')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'preferences'
                  ? 'bg-ink/10 text-ink border border-ink/15'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Preferences
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rules')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'rules'
                  ? 'bg-ink/10 text-ink border border-ink/15'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Alert Rules
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('webhooks')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'webhooks'
                  ? 'bg-ink/10 text-ink border border-ink/15'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Webhooks ({webhooks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'history'
                  ? 'bg-ink/10 text-ink border border-ink/15'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Alert History
            </button>
          </div>
        </div>

        {unsubscribed && (
          <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-sm">
            You have been unsubscribed from email alerts. You will not receive further notifications unless you opt back in below.
          </div>
        )}

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-sm">
            {error}
          </div>
        )}

        {savedMessage && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm">
            {savedMessage}
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-ink/60 text-sm">Loading notification settings...</div>
        ) : activeTab === 'rules' ? (
          <AlertRulesTable />
        ) : activeTab === 'history' ? (
          <AlertHistory />
        ) : activeTab === 'webhooks' ? (
          <div className="space-y-6">
            {webhookMessage && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                {webhookMessage}
              </div>
            )}
            {webhookError && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {webhookError}
              </div>
            )}
            {newlyCreatedSecret && (
              <div className="p-4 rounded-xl bg-[#00F2FE]/10 border border-[#00F2FE]/30 space-y-2">
                <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-400">New Webhook Signing Secret:</div>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono bg-ink/[0.06] px-3 py-1.5 rounded-lg border border-ink/10 text-ink select-all break-all">
                    {newlyCreatedSecret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(newlyCreatedSecret);
                      alert('Secret copied to clipboard.');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-ink/10 text-xs font-medium hover:bg-white/20 transition-all text-ink shrink-0"
                  >
                    Copy
                  </button>
                </div>
                <div className="text-[11px] text-ink/60">
                  Save this secret now. It is used to verify the <code className="text-ink">X-Spectra-Signature</code> header on incoming payloads.
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-ink/10 bg-ink/[0.03] p-6 space-y-4">
              <h2 className="text-base font-semibold text-ink">Add Webhook Endpoint</h2>
              <p className="text-xs text-ink/60">
                Endpoints receive signed POST payloads for risk breaches, backtest completions, and paper fills. All requests route through the secure SSRF guard (HTTPS required; private and internal IPs are refused).
              </p>
              <form onSubmit={handleCreateWebhook} className="space-y-3">
                <div>
                  <label className="text-[11px] text-ink/50 block mb-1">Destination URL (HTTPS only)</label>
                  <input
                    type="url"
                    required
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder="https://api.example.com/webhooks/spectra"
                    className="w-full px-3 py-2 rounded-xl bg-ink/[0.04] border border-ink/10 text-xs font-mono text-ink focus:outline-none focus:border-[#00F2FE]"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-ink/50 block mb-1">Description (Optional)</label>
                  <input
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Production alert handler, Slack integration, etc."
                    className="w-full px-3 py-2 rounded-xl bg-ink/[0.04] border border-ink/10 text-xs text-ink focus:outline-none focus:border-[#00F2FE]"
                  />
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={addingWebhook}
                    className="px-4 py-2 rounded-xl bg-[#00F2FE] text-[#040711] font-semibold text-xs hover:brightness-110 disabled:opacity-50 transition-all"
                  >
                    {addingWebhook ? 'Validating...' : 'Add Webhook'}
                  </button>
                </div>
              </form>
            </div>

            <div className="rounded-2xl border border-ink/10 bg-ink/[0.03] p-6 space-y-4">
              <h2 className="text-base font-semibold text-ink">Configured Endpoints</h2>
              {webhooks.length === 0 ? (
                <div className="text-xs text-ink/50 py-4 text-center">No webhook endpoints configured yet.</div>
              ) : (
                <div className="space-y-3">
                  {webhooks.map((wh) => (
                    <div
                      key={wh.id}
                      className="p-4 rounded-xl bg-ink/[0.02] border border-white/5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="font-mono text-xs text-ink break-all">{wh.url}</div>
                          {wh.description && (
                            <div className="text-xs text-ink/60 mt-0.5">{wh.description}</div>
                          )}
                          <div className="text-[11px] font-mono text-ink/50 mt-1">
                            Signing Secret: <span className="text-ink/60">{wh.masked_secret}</span>
                          </div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase font-mono">
                          Active
                        </span>
                      </div>

                      {testResults[wh.id] && (
                        <div
                          className={`text-xs px-3 py-1.5 rounded-lg border font-mono ${
                            testResults[wh.id].ok
                              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                              : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                          }`}
                        >
                          {testResults[wh.id].message}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-2 border-t border-white/5 justify-end">
                        <button
                          type="button"
                          disabled={testingId === wh.id}
                          onClick={() => handleTestWebhook(wh.id)}
                          className="px-3 py-1 rounded-lg bg-ink/5 text-xs text-emerald-900 dark:text-emerald-400 border border-[#00F2FE]/20 hover:bg-[#00F2FE]/10 transition-all disabled:opacity-50"
                        >
                          {testingId === wh.id ? 'Testing...' : 'Test Delivery'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRotateSecret(wh.id)}
                          className="px-3 py-1 rounded-lg bg-ink/5 text-xs text-amber-400 border border-amber-500/20 hover:bg-amber-500/10 transition-all"
                        >
                          Rotate Secret
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWebhook(wh.id)}
                          className="px-3 py-1 rounded-lg bg-ink/5 text-xs text-rose-400 border border-rose-500/20 hover:bg-rose-500/10 transition-all"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-ink/10 bg-ink/[0.03] p-6">
            <form onSubmit={handleSavePreferences} className="space-y-6">
              {/* In-App Notifications Channel */}
              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-ink/[0.02] border border-white/5">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-lg bg-[#00F2FE]/10 p-2 text-emerald-900 dark:text-emerald-400 border border-[#00F2FE]/20">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-medium text-ink text-sm">In-App Notification Drawer & Toasts</div>
                    <div className="text-xs text-ink/60 mt-0.5">
                      Receive real-time floating toast alerts while active in Studio, and store all historical alerts in your navbar notification bell drawer.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={inAppEnabled}
                  onChange={(e) => setInAppEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              {/* Telegram Channel */}
              <div className="p-4 rounded-xl bg-ink/[0.02] border border-white/5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-lg bg-[#0088cc]/10 p-2 text-[#0088cc] border border-[#0088cc]/20">
                      <Send className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-medium text-ink text-sm">Telegram Bot Alerts</div>
                      <div className="text-xs text-ink/60 mt-0.5">
                        Deliver critical execution alerts, margin triggers, and risk breaches directly to your private Telegram chat via @{telegramBotUsername}.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={telegramEnabled}
                    onChange={(e) => setTelegramEnabled(e.target.checked)}
                    className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                  />
                </div>

                {telegramMessage && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                    {telegramMessage}
                  </div>
                )}
                {telegramError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                    {telegramError}
                  </div>
                )}

                <div className="pt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink/60">Status:</span>
                    {telegramConnected ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="h-3 w-3" /> Connected {telegramChatId ? `(${telegramChatId})` : ''}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-500/15 text-slate-400 border border-slate-500/30">
                        Not paired
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {telegramConnected ? (
                      <>
                        <button
                          type="button"
                          disabled={telegramLoading}
                          onClick={handleTestTelegram}
                          className="px-3 py-1.5 rounded-lg bg-ink/5 text-xs text-emerald-900 dark:text-emerald-400 border border-[#00F2FE]/20 hover:bg-[#00F2FE]/10 transition-all disabled:opacity-50"
                        >
                          {telegramLoading ? 'Sending...' : 'Test Delivery'}
                        </button>
                        <button
                          type="button"
                          disabled={telegramLoading}
                          onClick={handleDisconnectTelegram}
                          className="px-3 py-1.5 rounded-lg bg-ink/5 text-xs text-rose-400 border border-rose-500/20 hover:bg-rose-500/10 transition-all disabled:opacity-50"
                        >
                          Disconnect
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={telegramLoading}
                        onClick={handleConnectTelegram}
                        className="px-3 py-1.5 rounded-lg bg-[#0088cc]/20 text-xs text-[#0088cc] border border-[#0088cc]/40 hover:bg-[#0088cc]/30 transition-all font-medium disabled:opacity-50"
                      >
                        {telegramLoading ? 'Connecting...' : 'Connect Telegram'}
                      </button>
                    )}
                  </div>
                </div>

                {telegramPairingToken && (
                  <div className="mt-3 p-3.5 rounded-xl bg-[#0088cc]/10 border border-[#0088cc]/25 space-y-2.5">
                    <div className="text-xs font-semibold text-ink flex items-center justify-between">
                      <span>Complete Telegram Pairing:</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-[#0088cc] font-mono">
                        <RefreshCw className="h-3 w-3 animate-spin" /> Waiting for bot activation...
                      </span>
                    </div>
                    <p className="text-[11px] text-ink/60">
                      Click the link below or send <code className="text-ink font-mono bg-ink/[0.04] px-1 py-0.5 rounded">/start {telegramPairingToken}</code> to @{telegramBotUsername}.
                    </p>
                    <div className="flex items-center gap-2">
                      <a
                        href={`https://t.me/${telegramBotUsername}?start=${telegramPairingToken}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0088cc] text-ink text-xs font-medium hover:brightness-110 transition"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Open in Telegram</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}
              </div>

              {/* Web Push Channel */}
              <div className="p-4 rounded-xl bg-ink/[0.02] border border-white/5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-lg bg-purple-500/10 p-2 text-purple-400 border border-purple-500/20">
                      <Smartphone className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-medium text-ink text-sm">Browser Web Push Notifications</div>
                      <div className="text-xs text-ink/60 mt-0.5">
                        Receive instant browser push notifications on your desktop or mobile device even when MathVest is closed.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={webPushEnabled}
                    onChange={(e) => setWebPushEnabled(e.target.checked)}
                    className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                  />
                </div>

                {webPushMessage && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                    {webPushMessage}
                  </div>
                )}
                {webPushError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                    {webPushError}
                  </div>
                )}

                <div className="pt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink/60">Browser Support:</span>
                    {webPushSupported ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Supported ({webPushPermission})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
                        Not supported in this browser
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {webPushEnabled ? (
                      <button
                        type="button"
                        disabled={webPushLoading || !webPushSupported}
                        onClick={handleDisableWebPush}
                        className="px-3 py-1.5 rounded-lg bg-ink/5 text-xs text-rose-400 border border-rose-500/20 hover:bg-rose-500/10 transition-all disabled:opacity-50"
                      >
                        {webPushLoading ? 'Updating...' : 'Disable on this device'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={webPushLoading || !webPushSupported}
                        onClick={handleEnableWebPush}
                        className="px-3 py-1.5 rounded-lg bg-purple-500/20 text-xs text-purple-300 border border-purple-500/40 hover:bg-purple-500/30 transition-all font-medium disabled:opacity-50"
                      >
                        {webPushLoading ? 'Enabling...' : 'Enable Web Push'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Email Channel */}
              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-ink/[0.02] border border-white/5">
                <div>
                  <div className="font-medium text-ink text-sm">Email Channel</div>
                  <div className="text-xs text-ink/60 mt-0.5">
                    Receive alert notifications at your verified account email address. Every alert includes a one-click unsubscribe link.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              {/* Webhook Channel */}
              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-ink/[0.02] border border-white/5">
                <div>
                  <div className="font-medium text-ink text-sm">Webhook Channel</div>
                  <div className="text-xs text-ink/60 mt-0.5">
                    Deliver alerts to your configured webhook endpoints with signed HMAC-SHA256 headers through the SSRF guard.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={webhookEnabled}
                  onChange={(e) => setWebhookEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-ink/[0.02] border border-white/5">
                <div>
                  <div className="font-medium text-ink text-sm">Hourly Digest (Decision 4)</div>
                  <div className="text-xs text-ink/60 mt-0.5">
                    Batch finished backtest and paper trading events into an hourly digest email to prevent floods. Risk breaches always deliver at once.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={digestEnabled}
                  onChange={(e) => setDigestEnabled(e.target.checked)}
                  className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              <div className="p-4 rounded-xl bg-ink/[0.02] border border-white/5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="font-medium text-ink text-sm">Quiet Hours (Decision 7)</div>
                    <div className="text-xs text-ink/60 mt-0.5">
                      Hold non-urgent emails during your night hours in your local time zone. Risk breaches are never delayed.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={quietHoursEnabled}
                    onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                    className="h-5 w-5 rounded border-white/20 bg-ink/5 text-emerald-900 dark:text-emerald-400 focus:ring-0 focus:outline-none cursor-pointer mt-0.5"
                  />
                </div>
                {quietHoursEnabled && (
                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/5">
                    <div>
                      <label className="text-[11px] text-ink/50 block mb-1">Start (HH:MM)</label>
                      <input
                        type="text"
                        value={quietHoursStart}
                        onChange={(e) => setQuietHoursStart(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-ink/[0.04] border border-ink/10 text-xs font-mono text-ink focus:outline-none focus:border-[#00F2FE]"
                        placeholder="22:00"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-ink/50 block mb-1">End (HH:MM)</label>
                      <input
                        type="text"
                        value={quietHoursEnd}
                        onChange={(e) => setQuietHoursEnd(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-ink/[0.04] border border-ink/10 text-xs font-mono text-ink focus:outline-none focus:border-[#00F2FE]"
                        placeholder="08:00"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-ink/50 block mb-1">Timezone</label>
                      <input
                        type="text"
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-ink/[0.04] border border-ink/10 text-xs font-mono text-ink focus:outline-none focus:border-[#00F2FE]"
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
      <Footer className="mt-20" />
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#040711] text-ink p-8">Loading...</div>}>
      <NotificationsContent />
    </Suspense>
  );
}
