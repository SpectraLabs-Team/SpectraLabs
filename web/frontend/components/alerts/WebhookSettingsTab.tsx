'use client';

import type { FormEvent } from 'react';

export interface WebhookItem {
  id: string;
  url: string;
  description: string | null;
  masked_secret: string;
  enabled: boolean;
  created_at: string;
}

interface WebhookSettingsTabProps {
  webhooks: WebhookItem[];
  newUrl: string;
  onNewUrlChange: (url: string) => void;
  newDesc: string;
  onNewDescChange: (desc: string) => void;
  addingWebhook: boolean;
  webhookMessage: string | null;
  webhookError: string | null;
  newlyCreatedSecret: string | null;
  testingId: string | null;
  testResults: Record<string, { ok: boolean; message: string }>;
  onCreateWebhook: (e: FormEvent) => void;
  onTestWebhook: (id: string) => void;
  onRotateSecret: (id: string) => void;
  onDeleteWebhook: (id: string) => void;
}

export function WebhookSettingsTab({
  webhooks,
  newUrl,
  onNewUrlChange,
  newDesc,
  onNewDescChange,
  addingWebhook,
  webhookMessage,
  webhookError,
  newlyCreatedSecret,
  testingId,
  testResults,
  onCreateWebhook,
  onTestWebhook,
  onRotateSecret,
  onDeleteWebhook,
}: WebhookSettingsTabProps) {
  return (
    <div className="space-y-6">
      {webhookMessage && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50 p-4 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          {webhookMessage}
        </div>
      )}
      {webhookError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-50 p-4 text-xs text-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {webhookError}
        </div>
      )}
      {newlyCreatedSecret && (
        <div className="space-y-2 rounded-xl border border-emerald-900/20 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-950/30">
          <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-400">New Webhook Signing Secret:</div>
          <div className="flex items-center gap-2">
            <code className="select-all break-all rounded-lg border border-ink/10 bg-white px-3 py-1.5 font-mono text-xs text-ink dark:bg-zinc-900">
              {newlyCreatedSecret}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(newlyCreatedSecret);
                alert('Secret copied to clipboard.');
              }}
              className="shrink-0 rounded-lg border border-ink/10 bg-white px-3 py-1.5 text-xs font-medium text-ink transition-all hover:bg-zinc-50 dark:bg-zinc-900 dark:hover:bg-zinc-800"
            >
              Copy
            </button>
          </div>
          <div className="text-[11px] text-ink/60">
            Save this secret now. It is used to verify the <code className="text-ink">X-Spectra-Signature</code> header on incoming payloads.
          </div>
        </div>
      )}

      <div className="space-y-4 rounded-2xl border border-ink/[0.08] bg-white p-6 shadow-xs dark:bg-zinc-900">
        <h2 className="text-base font-semibold text-ink">Add Webhook Endpoint</h2>
        <p className="text-xs text-ink/60">
          Endpoints receive signed POST payloads for risk breaches, backtest completions, and paper fills. All requests route through the secure SSRF guard (HTTPS required; private and internal IPs are refused).
        </p>
        <form onSubmit={onCreateWebhook} className="space-y-3">
          <div>
            <label className="mb-1 block text-[11px] text-ink/50">Destination URL (HTTPS only)</label>
            <input
              type="url"
              required
              value={newUrl}
              onChange={(e) => onNewUrlChange(e.target.value)}
              placeholder="https://api.example.com/webhooks/spectra"
              className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2 font-mono text-xs text-ink focus:border-emerald-900 focus:outline-none dark:bg-zinc-900 dark:focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-ink/50">Description (Optional)</label>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => onNewDescChange(e.target.value)}
              placeholder="Production alert handler, Slack integration, etc."
              className="w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-xs text-ink focus:border-emerald-900 focus:outline-none dark:bg-zinc-900 dark:focus:border-emerald-500"
            />
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={addingWebhook}
              className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
            >
              {addingWebhook ? 'Validating...' : 'Add Webhook'}
            </button>
          </div>
        </form>
      </div>

      <div className="space-y-4 rounded-2xl border border-ink/[0.08] bg-white p-6 shadow-xs dark:bg-zinc-900">
        <h2 className="text-base font-semibold text-ink">Configured Endpoints</h2>
        {webhooks.length === 0 ? (
          <div className="py-4 text-center text-xs text-ink/50">No webhook endpoints configured yet.</div>
        ) : (
          <div className="space-y-3">
            {webhooks.map((wh) => (
              <div
                key={wh.id}
                className="space-y-3 rounded-xl border border-ink/[0.08] bg-zinc-50 p-4 dark:bg-zinc-800/50"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="break-all font-mono text-xs text-ink">{wh.url}</div>
                    {wh.description && (
                      <div className="mt-0.5 text-xs text-ink/60">{wh.description}</div>
                    )}
                    <div className="mt-1 font-mono text-[11px] text-ink/50">
                      Signing Secret: <span className="text-ink/70">{wh.masked_secret}</span>
                    </div>
                  </div>
                  <span className="rounded-full border border-emerald-500/25 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] uppercase text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400">
                    Active
                  </span>
                </div>

                {testResults[wh.id] && (
                  <div
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                      testResults[wh.id].ok
                        ? 'border-emerald-500/25 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-400'
                        : 'border-rose-500/25 bg-rose-50 text-rose-900 dark:bg-rose-950/30 dark:text-rose-300'
                    }`}
                  >
                    {testResults[wh.id].message}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-ink/[0.08] pt-2">
                  <button
                    type="button"
                    disabled={testingId === wh.id}
                    onClick={() => onTestWebhook(wh.id)}
                    className="rounded-lg border border-emerald-900/20 bg-white px-3 py-1 text-xs text-emerald-900 transition-all hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-zinc-900 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    {testingId === wh.id ? 'Testing...' : 'Test Delivery'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotateSecret(wh.id)}
                    className="rounded-lg border border-amber-500/30 bg-white px-3 py-1 text-xs text-amber-800 transition-all hover:bg-amber-50 dark:bg-zinc-900 dark:text-amber-400 dark:hover:bg-amber-950/30"
                  >
                    Rotate Secret
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteWebhook(wh.id)}
                    className="rounded-lg border border-rose-500/30 bg-white px-3 py-1 text-xs text-rose-700 transition-all hover:bg-rose-50 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/30"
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
  );
}
