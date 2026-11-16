import { deliverMail } from '../email';
import type { ClaimedAlert, Query } from './delivery';
import { deliverDue } from './delivery';

/**
 * Formats and delivers an alert notification email (M27 Task 2).
 *
 * M27 Decisions:
 * 1. Email sender: Reuse the existing sender with alerts@ address.
 * 2. Alerts: Risk breaches, finished backtests, paper events.
 * 3. Opt-in: Every email has an unsubscribe link.
 */

export function formatAlertEmail(alert: ClaimedAlert): {
  subject: string;
  text: string;
  html: string;
} {
  const isBreach = alert.kind === 'risk_breach';
  const isRejection = alert.kind === 'paper_rejection';
  const badgeColor = isBreach ? '#F43F5E' : isRejection ? '#F59E0B' : '#00F2FE';
  const badgeText = isBreach
    ? 'Risk Breach'
    : alert.kind === 'backtest_finished'
      ? 'Backtest Finished'
      : alert.kind === 'paper_fill'
        ? 'Paper Fill'
        : alert.kind === 'paper_rejection'
          ? 'Paper Rejection'
          : alert.kind === 'paper_run_finished'
            ? 'Paper Run Finished'
            : 'Paper Alert';
  const subject = `[Spectra Labs Alert] ${alert.title}`;
  const baseUrl = process.env.NEXTAUTH_URL || 'https://spectralabs.io';
  const token = alert.unsubscribe_token;
  const unsubscribeUrl = token
    ? `${baseUrl}/settings/notifications?token=${encodeURIComponent(token)}&unsubscribe=1`
    : `${baseUrl}/settings/notifications?unsubscribe=1`;

  const text = `${alert.title}\n\n${alert.body}\n\nFired at: ${alert.fired_at.toISOString()}\n\n---\nTo manage your alert preferences or unsubscribe: ${unsubscribeUrl}`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${escapeHtml(alert.title)}</title></head>
<body style="margin:0;padding:0;background-color:#040711;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#F1F5F9;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#040711;padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#0B0F19;border:1px solid ${isBreach ? 'rgba(244,63,94,0.35)' : 'rgba(0,242,254,0.25)'};border-radius:16px;padding:32px;">
        <tr><td style="padding-bottom:16px;">
          <span style="font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;letter-spacing:0.18em;color:${badgeColor};text-transform:uppercase;">
            Spectra Labs · ${badgeText}
          </span>
        </td></tr>
        <tr><td style="padding-bottom:12px;">
          <h1 style="margin:0;font-size:19px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">${escapeHtml(alert.title)}</h1>
        </td></tr>
        <tr><td style="padding-bottom:20px;">
          <p style="margin:0;font-size:14px;line-height:22px;color:#94A3B8;white-space:pre-wrap;">${escapeHtml(alert.body)}</p>
        </td></tr>
        <tr><td style="border-top:1px solid rgba(255,255,255,0.06);padding-top:16px;">
          <p style="margin:0;font-size:11px;color:#64748B;">
            Fired at ${alert.fired_at.toISOString()} · <a href="${unsubscribeUrl}" style="color:#94A3B8;text-decoration:underline;">Notification Settings / Unsubscribe</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function sendAlertEmail(alert: ClaimedAlert): Promise<void> {
  const fromUser = process.env.GMAIL_USER || 'alerts@spectralabs.dev';
  const { subject, text, html } = formatAlertEmail(alert);
  await deliverMail({
    from: `"Spectra Labs Alerts" <${fromUser}>`,
    to: alert.email,
    subject,
    text,
    html,
  });
}

/**
 * Claims and delivers due email alerts in batches (M27 Task 2).
 */
export async function deliverEmailAlerts(
  query: Query,
  worker = 'dashboard-email-worker',
  limit = 20,
): Promise<{ sent: number; failed: number }> {
  return deliverDue(query, 'email', worker, sendAlertEmail, limit);
}
