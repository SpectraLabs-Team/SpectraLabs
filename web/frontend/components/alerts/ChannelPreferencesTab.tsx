'use client';

import type { FormEvent } from 'react';
import { Bell, CheckCircle2, ExternalLink, RefreshCw, Send, Smartphone } from 'lucide-react';

interface ChannelPreferencesTabProps {
  inAppEnabled: boolean;
  onInAppEnabledChange: (v: boolean) => void;
  telegramEnabled: boolean;
  onTelegramEnabledChange: (v: boolean) => void;
  telegramConnected: boolean;
  telegramChatId: string | null;
  telegramPairingToken: string | null;
  telegramBotUsername: string;
  telegramLoading: boolean;
  telegramMessage: string | null;
  telegramError: string | null;
  onTestTelegram: () => void;
  onDisconnectTelegram: () => void;
  onConnectTelegram: () => void;
  webPushEnabled: boolean;
  onWebPushEnabledChange: (v: boolean) => void;
  webPushSupported: boolean;
  webPushPermission: NotificationPermission;
  webPushLoading: boolean;
  webPushMessage: string | null;
  webPushError: string | null;
  onEnableWebPush: () => void;
  onDisableWebPush: () => void;
  emailEnabled: boolean;
  onEmailEnabledChange: (v: boolean) => void;
  webhookEnabled: boolean;
  onWebhookEnabledChange: (v: boolean) => void;
  digestEnabled: boolean;
  onDigestEnabledChange: (v: boolean) => void;
  quietHoursEnabled: boolean;
  onQuietHoursEnabledChange: (v: boolean) => void;
  quietHoursStart: string;
  onQuietHoursStartChange: (v: string) => void;
  quietHoursEnd: string;
  onQuietHoursEndChange: (v: string) => void;
  timezone: string;
  onTimezoneChange: (v: string) => void;
  saving: boolean;
  onSubmit: (e: FormEvent) => void;
}

const cardClass =
  'rounded-xl border border-ink/[0.08] bg-zinc-50 p-4 dark:bg-zinc-800/50';
const checkboxClass =
  'mt-0.5 h-5 w-5 cursor-pointer rounded border-ink/20 bg-white accent-emerald-900 focus:outline-none focus:ring-0 dark:bg-zinc-900 dark:accent-emerald-500';

export function ChannelPreferencesTab({
  inAppEnabled,
  onInAppEnabledChange,
  telegramEnabled,
  onTelegramEnabledChange,
  telegramConnected,
  telegramChatId,
  telegramPairingToken,
  telegramBotUsername,
  telegramLoading,
  telegramMessage,
  telegramError,
  onTestTelegram,
  onDisconnectTelegram,
  onConnectTelegram,
  webPushEnabled,
  onWebPushEnabledChange,
  webPushSupported,
  webPushPermission,
  webPushLoading,
  webPushMessage,
  webPushError,
  onEnableWebPush,
  onDisableWebPush,
  emailEnabled,
  onEmailEnabledChange,
  webhookEnabled,
  onWebhookEnabledChange,
  digestEnabled,
  onDigestEnabledChange,
  quietHoursEnabled,
  onQuietHoursEnabledChange,
  quietHoursStart,
  onQuietHoursStartChange,
  quietHoursEnd,
  onQuietHoursEndChange,
  timezone,
  onTimezoneChange,
  saving,
  onSubmit,
}: ChannelPreferencesTabProps) {
  return (
    <div className="rounded-2xl border border-ink/[0.08] bg-white p-6 shadow-xs dark:bg-zinc-900">
      <form onSubmit={onSubmit} className="space-y-4">
        {/* In-App Notifications Channel */}
        <div className={`flex items-start justify-between gap-4 ${cardClass}`}>
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg border border-emerald-900/20 bg-emerald-50 p-2 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-400">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-medium text-ink">In-App Notification Drawer &amp; Toasts</div>
              <div className="mt-0.5 text-xs text-ink/60">
                Receive real-time floating toast alerts while active in Studio, and store all historical alerts in your navbar notification bell drawer.
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={inAppEnabled}
            onChange={(e) => onInAppEnabledChange(e.target.checked)}
            className={checkboxClass}
          />
        </div>

        {/* Telegram Channel */}
        <div className={`space-y-3 ${cardClass}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg border border-[#0088cc]/20 bg-[#0088cc]/10 p-2 text-[#0088cc]">
                <Send className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-medium text-ink">Telegram Bot Alerts</div>
                <div className="mt-0.5 text-xs text-ink/60">
                  Deliver critical execution alerts, margin triggers, and risk breaches directly to your private Telegram chat via @{telegramBotUsername}.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={telegramEnabled}
              onChange={(e) => onTelegramEnabledChange(e.target.checked)}
              className={checkboxClass}
            />
          </div>

          {telegramMessage && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-50 p-2.5 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
              {telegramMessage}
            </div>
          )}
          {telegramError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-50 p-2.5 text-xs text-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
              {telegramError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.08] pt-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-ink/60">Status:</span>
              {telegramConnected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Connected {telegramChatId ? `(${telegramChatId})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink/60 dark:bg-zinc-900">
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
                    onClick={onTestTelegram}
                    className="rounded-lg border border-emerald-900/20 bg-white px-3 py-1.5 text-xs text-emerald-900 transition-all hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-zinc-900 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    {telegramLoading ? 'Sending...' : 'Test Delivery'}
                  </button>
                  <button
                    type="button"
                    disabled={telegramLoading}
                    onClick={onDisconnectTelegram}
                    className="rounded-lg border border-rose-500/30 bg-white px-3 py-1.5 text-xs text-rose-700 transition-all hover:bg-rose-50 disabled:opacity-50 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/30"
                  >
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={telegramLoading}
                  onClick={onConnectTelegram}
                  className="rounded-lg border border-[#0088cc]/40 bg-[#0088cc]/10 px-3 py-1.5 text-xs font-medium text-[#0088cc] transition-all hover:bg-[#0088cc]/20 disabled:opacity-50"
                >
                  {telegramLoading ? 'Connecting...' : 'Connect Telegram'}
                </button>
              )}
            </div>
          </div>

          {telegramPairingToken && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-[#0088cc]/25 bg-[#0088cc]/10 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-ink">
                <span>Complete Telegram Pairing:</span>
                <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#0088cc]">
                  <RefreshCw className="h-3 w-3 animate-spin" /> Waiting for bot activation...
                </span>
              </div>
              <p className="text-[11px] text-ink/60">
                Click the link below or send{' '}
                <code className="rounded bg-white px-1 py-0.5 font-mono text-ink dark:bg-zinc-900">
                  /start {telegramPairingToken}
                </code>{' '}
                to @{telegramBotUsername}.
              </p>
              <a
                href={`https://t.me/${telegramBotUsername}?start=${telegramPairingToken}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0088cc] px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Open in Telegram</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>

        {/* Web Push Channel */}
        <div className={`space-y-3 ${cardClass}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg border border-purple-500/20 bg-purple-500/10 p-2 text-purple-600 dark:text-purple-400">
                <Smartphone className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-medium text-ink">Browser Web Push Notifications</div>
                <div className="mt-0.5 text-xs text-ink/60">
                  Receive instant browser push notifications on your desktop or mobile device even when MathVest is closed.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={webPushEnabled}
              onChange={(e) => onWebPushEnabledChange(e.target.checked)}
              className={checkboxClass}
            />
          </div>

          {webPushMessage && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-50 p-2.5 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
              {webPushMessage}
            </div>
          )}
          {webPushError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-50 p-2.5 text-xs text-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
              {webPushError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.08] pt-2">
            <div className="flex items-center gap-2">
              <span className="text-xs text-ink/60">Browser Support:</span>
              {webPushSupported ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
                  Supported ({webPushPermission})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 dark:bg-rose-950/30 dark:text-rose-400">
                  Not supported in this browser
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {webPushEnabled ? (
                <button
                  type="button"
                  disabled={webPushLoading || !webPushSupported}
                  onClick={onDisableWebPush}
                  className="rounded-lg border border-rose-500/30 bg-white px-3 py-1.5 text-xs text-rose-700 transition-all hover:bg-rose-50 disabled:opacity-50 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  {webPushLoading ? 'Updating...' : 'Disable on this device'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={webPushLoading || !webPushSupported}
                  onClick={onEnableWebPush}
                  className="rounded-lg border border-purple-500/30 bg-purple-50 px-3 py-1.5 text-xs font-medium text-purple-800 transition-all hover:bg-purple-100 disabled:opacity-50 dark:bg-purple-500/20 dark:text-purple-300 dark:hover:bg-purple-500/30"
                >
                  {webPushLoading ? 'Enabling...' : 'Enable Web Push'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Email Channel */}
        <div className={`flex items-start justify-between gap-4 ${cardClass}`}>
          <div>
            <div className="text-sm font-medium text-ink">Email Channel</div>
            <div className="mt-0.5 text-xs text-ink/60">
              Receive alert notifications at your verified account email address. Every alert includes a one-click unsubscribe link.
            </div>
          </div>
          <input
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => onEmailEnabledChange(e.target.checked)}
            className={checkboxClass}
          />
        </div>

        {/* Webhook Channel */}
        <div className={`flex items-start justify-between gap-4 ${cardClass}`}>
          <div>
            <div className="text-sm font-medium text-ink">Webhook Channel</div>
            <div className="mt-0.5 text-xs text-ink/60">
              Deliver alerts to your configured webhook endpoints with signed HMAC-SHA256 headers through the SSRF guard.
            </div>
          </div>
          <input
            type="checkbox"
            checked={webhookEnabled}
            onChange={(e) => onWebhookEnabledChange(e.target.checked)}
            className={checkboxClass}
          />
        </div>

        {/* Hourly Digest */}
        <div className={`flex items-start justify-between gap-4 ${cardClass}`}>
          <div>
            <div className="text-sm font-medium text-ink">Hourly Digest (Decision 4)</div>
            <div className="mt-0.5 text-xs text-ink/60">
              Batch finished backtest and paper trading events into an hourly digest email to prevent floods. Risk breaches always deliver at once.
            </div>
          </div>
          <input
            type="checkbox"
            checked={digestEnabled}
            onChange={(e) => onDigestEnabledChange(e.target.checked)}
            className={checkboxClass}
          />
        </div>

        {/* Quiet Hours */}
        <div className={`space-y-3 ${cardClass}`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-ink">Quiet Hours (Decision 7)</div>
              <div className="mt-0.5 text-xs text-ink/60">
                Hold non-urgent emails during your night hours in your local time zone. Risk breaches are never delayed.
              </div>
            </div>
            <input
              type="checkbox"
              checked={quietHoursEnabled}
              onChange={(e) => onQuietHoursEnabledChange(e.target.checked)}
              className={checkboxClass}
            />
          </div>
          {quietHoursEnabled && (
            <div className="grid grid-cols-1 gap-3 border-t border-ink/[0.08] pt-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-ink/50">Start (HH:MM)</label>
                <input
                  type="text"
                  value={quietHoursStart}
                  onChange={(e) => onQuietHoursStartChange(e.target.value)}
                  className="w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none dark:bg-zinc-900 dark:focus:border-emerald-500"
                  placeholder="22:00"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink/50">End (HH:MM)</label>
                <input
                  type="text"
                  value={quietHoursEnd}
                  onChange={(e) => onQuietHoursEndChange(e.target.value)}
                  className="w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none dark:bg-zinc-900 dark:focus:border-emerald-500"
                  placeholder="08:00"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink/50">Timezone</label>
                <input
                  type="text"
                  value={timezone}
                  onChange={(e) => onTimezoneChange(e.target.value)}
                  className="w-full rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none dark:bg-zinc-900 dark:focus:border-emerald-500"
                  placeholder="IST, UTC, EST"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-900 px-5 py-2.5 text-xs font-semibold tracking-wide text-white shadow-xs transition-all hover:opacity-90 active:scale-95 disabled:opacity-50 dark:bg-emerald-700"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
