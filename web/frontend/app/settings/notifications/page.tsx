'use client';

import { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertHistory } from '@/components/alerts/AlertHistory';
import { ChannelPreferencesTab } from '@/components/alerts/ChannelPreferencesTab';
import { WebhookSettingsTab } from '@/components/alerts/WebhookSettingsTab';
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

          <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveTab('preferences')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'preferences'
                  ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Preferences
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rules')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'rules'
                  ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Alert Rules
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('webhooks')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'webhooks'
                  ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
                  : 'text-ink/60 hover:text-ink'
              }`}
            >
              Webhooks ({webhooks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold transition-all ${
                activeTab === 'history'
                  ? 'bg-emerald-900 text-white shadow-xs dark:bg-emerald-700'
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
          <WebhookSettingsTab
            webhooks={webhooks}
            newUrl={newUrl}
            onNewUrlChange={setNewUrl}
            newDesc={newDesc}
            onNewDescChange={setNewDesc}
            addingWebhook={addingWebhook}
            webhookMessage={webhookMessage}
            webhookError={webhookError}
            newlyCreatedSecret={newlyCreatedSecret}
            testingId={testingId}
            testResults={testResults}
            onCreateWebhook={handleCreateWebhook}
            onTestWebhook={handleTestWebhook}
            onRotateSecret={handleRotateSecret}
            onDeleteWebhook={handleDeleteWebhook}
          />
        ) : (
          <ChannelPreferencesTab
            inAppEnabled={inAppEnabled}
            onInAppEnabledChange={setInAppEnabled}
            telegramEnabled={telegramEnabled}
            onTelegramEnabledChange={setTelegramEnabled}
            telegramConnected={telegramConnected}
            telegramChatId={telegramChatId}
            telegramPairingToken={telegramPairingToken}
            telegramBotUsername={telegramBotUsername}
            telegramLoading={telegramLoading}
            telegramMessage={telegramMessage}
            telegramError={telegramError}
            onTestTelegram={handleTestTelegram}
            onDisconnectTelegram={handleDisconnectTelegram}
            onConnectTelegram={handleConnectTelegram}
            webPushEnabled={webPushEnabled}
            onWebPushEnabledChange={setWebPushEnabled}
            webPushSupported={webPushSupported}
            webPushPermission={webPushPermission}
            webPushLoading={webPushLoading}
            webPushMessage={webPushMessage}
            webPushError={webPushError}
            onEnableWebPush={handleEnableWebPush}
            onDisableWebPush={handleDisableWebPush}
            emailEnabled={emailEnabled}
            onEmailEnabledChange={setEmailEnabled}
            webhookEnabled={webhookEnabled}
            onWebhookEnabledChange={setWebhookEnabled}
            digestEnabled={digestEnabled}
            onDigestEnabledChange={setDigestEnabled}
            quietHoursEnabled={quietHoursEnabled}
            onQuietHoursEnabledChange={setQuietHoursEnabled}
            quietHoursStart={quietHoursStart}
            onQuietHoursStartChange={setQuietHoursStart}
            quietHoursEnd={quietHoursEnd}
            onQuietHoursEndChange={setQuietHoursEnd}
            timezone={timezone}
            onTimezoneChange={setTimezone}
            saving={saving}
            onSubmit={handleSavePreferences}
          />
        )}
      </div>
      <Footer className="mt-20" />
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF8F4] text-ink p-8 dark:bg-zinc-950">Loading...</div>}>
      <NotificationsContent />
    </Suspense>
  );
}
