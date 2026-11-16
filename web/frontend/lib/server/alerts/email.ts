import { deliverMail } from '../email';
import type { ClaimedAlert, Query } from './delivery';
import {
  checkWorkspaceSpendCap,
  CLAIM_SQL,
  describeError,
  FINISH_SQL,
  isHardBounce,
  raiseSpendCapAlert,
  recordWorkspaceEmailSpend,
} from './delivery';
import { suppressEmail } from './suppression';

/**
 * Formats and delivers an alert notification email (M27 Task 2, Tasks 9 & 10).
 *
 * M27 Decisions:
 * 1. Email sender: Reuse the existing sender with alerts@ address.
 * 2. Alerts: Risk breaches, finished backtests, paper events.
 * 3. Opt-in: Every email has an unsubscribe link.
 * 4. Digest: Risk breaches send at once; backtest and paper events go in an hourly digest.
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

/** Formats multiple backtest and paper events into a single hourly digest email (M27 Task 10). */
export function formatDigestEmail(alerts: ClaimedAlert[]): {
  subject: string;
  text: string;
  html: string;
} {
  if (alerts.length === 0) {
    throw new Error('formatDigestEmail requires at least one alert');
  }
  if (alerts.length === 1) {
    return formatAlertEmail(alerts[0]);
  }

  const count = alerts.length;
  const subject = `[Spectra Labs Alert] Hourly Digest: ${count} updates`;
  const baseUrl = process.env.NEXTAUTH_URL || 'https://spectralabs.io';
  const token = alerts[0].unsubscribe_token;
  const unsubscribeUrl = token
    ? `${baseUrl}/settings/notifications?token=${encodeURIComponent(token)}&unsubscribe=1`
    : `${baseUrl}/settings/notifications?unsubscribe=1`;

  const oldest = alerts[alerts.length - 1].fired_at;
  const newest = alerts[0].fired_at;

  const textLines = [
    `Spectra Labs · Hourly Digest (${count} updates)`,
    `Events between ${oldest.toISOString()} and ${newest.toISOString()}:`,
    '',
  ];

  for (const a of alerts) {
    textLines.push(`• [${a.kind}] ${a.title}`);
    textLines.push(`  ${a.body}`);
    textLines.push(`  Fired at: ${a.fired_at.toISOString()}`);
    textLines.push('');
  }
  textLines.push('---');
  textLines.push(`To manage your alert preferences or unsubscribe: ${unsubscribeUrl}`);
  const text = textLines.join('\n');

  const rowsHtml = alerts
    .map((a) => {
      const isRejection = a.kind === 'paper_rejection';
      const badgeColor = isRejection ? '#F59E0B' : '#00F2FE';
      const badgeText =
        a.kind === 'backtest_finished'
          ? 'Backtest Finished'
          : a.kind === 'paper_fill'
            ? 'Paper Fill'
            : a.kind === 'paper_rejection'
              ? 'Paper Rejection'
              : a.kind === 'paper_run_finished'
                ? 'Paper Run Finished'
                : 'Paper Alert';
      return `
        <div style="border-bottom:1px solid rgba(255,255,255,0.06);padding:14px 0;">
          <div style="padding-bottom:6px;">
            <span style="font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;letter-spacing:0.12em;color:${badgeColor};text-transform:uppercase;">
              ${badgeText}
            </span>
            <span style="font-size:11px;color:#64748B;margin-left:8px;">${a.fired_at.toISOString().slice(11, 19)} UTC</span>
          </div>
          <div style="font-size:14px;font-weight:600;color:#FFFFFF;margin-bottom:4px;">${escapeHtml(a.title)}</div>
          <div style="font-size:12.5px;color:#94A3B8;line-height:18px;white-space:pre-wrap;">${escapeHtml(a.body)}</div>
        </div>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Spectra Labs Hourly Digest</title></head>
<body style="margin:0;padding:0;background-color:#040711;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#F1F5F9;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#040711;padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background-color:#0B0F19;border:1px solid rgba(0,242,254,0.25);border-radius:16px;padding:32px;">
        <tr><td style="padding-bottom:16px;">
          <span style="font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;letter-spacing:0.18em;color:#00F2FE;text-transform:uppercase;">
            Spectra Labs · Hourly Digest
          </span>
        </td></tr>
        <tr><td style="padding-bottom:8px;">
          <h1 style="margin:0;font-size:19px;font-weight:700;color:#FFFFFF;letter-spacing:-0.01em;">${count} updates in the last hour</h1>
        </td></tr>
        <tr><td style="padding-bottom:16px;">
          <p style="margin:0;font-size:12px;color:#64748B;">Backtest and paper trading summary for your account.</p>
        </td></tr>
        <tr><td>
          ${rowsHtml}
        </td></tr>
        <tr><td style="padding-top:20px;">
          <p style="margin:0;font-size:11px;color:#64748B;">
            <a href="${unsubscribeUrl}" style="color:#94A3B8;text-decoration:underline;">Notification Settings / Unsubscribe</a>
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

export async function sendAlertDigestEmail(alerts: ClaimedAlert[]): Promise<void> {
  if (alerts.length === 0) return;
  const fromUser = process.env.GMAIL_USER || 'alerts@spectralabs.dev';
  const { subject, text, html } = formatDigestEmail(alerts);
  await deliverMail({
    from: `"Spectra Labs Alerts" <${fromUser}>`,
    to: alerts[0].email,
    subject,
    text,
    html,
  });
}

/**
 * Claims and delivers due email alerts in batches (M27 Task 2, Tasks 10 & 12).
 * Risk breaches are delivered immediately. Non-urgent alerts are grouped into an hourly digest.
 */
export async function deliverEmailAlerts(
  query: Query,
  worker = 'dashboard-email-worker',
  limit = 50,
): Promise<{ sent: number; failed: number }> {
  const claimed = await query<ClaimedAlert>(CLAIM_SQL, ['email', worker, limit]);
  if (claimed.length === 0) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;

  const urgentAlerts: ClaimedAlert[] = [];
  const nonUrgentByRecipient = new Map<string, ClaimedAlert[]>();

  for (const alert of claimed) {
    // Check spend cap (M27 task 12)
    if (alert.workspace_id) {
      try {
        const { exceeded, currentSpendCents, capCents } = await checkWorkspaceSpendCap(query, alert.workspace_id);
        if (exceeded) {
          const spendError = 'workspace monthly spend cap reached';
          await raiseSpendCapAlert(query, alert.user_id, alert.workspace_id, currentSpendCents, capCents).catch(() => {});
          await query(FINISH_SQL, [alert.id, worker, spendError, 1]);
          failed++;
          continue;
        }
      } catch {
        // continue
      }
    }

    if (alert.kind === 'risk_breach') {
      urgentAlerts.push(alert);
    } else {
      const recipient = alert.email.toLowerCase();
      const list = nonUrgentByRecipient.get(recipient) || [];
      list.push(alert);
      nonUrgentByRecipient.set(recipient, list);
    }
  }

  // 1. Deliver urgent risk breaches immediately (one email per breach)
  for (const alert of urgentAlerts) {
    let error: string | null = null;
    let hardBounce = false;
    try {
      await sendAlertEmail(alert);
      if (alert.workspace_id) {
        await recordWorkspaceEmailSpend(query, alert.workspace_id, 1).catch(() => {});
      }
    } catch (err) {
      error = describeError(err);
      hardBounce = isHardBounce(err);
      if (hardBounce) {
        await suppressEmail(query, alert.email, 'hard_bounce', error).catch(() => {});
      }
    }
    const maxAttempts = hardBounce ? 1 : 3;
    await query(FINISH_SQL, [alert.id, worker, error, maxAttempts]);
    if (error === null) sent++;
    else failed++;
  }

  // 2. Deliver non-urgent events grouped per recipient as hourly digest (M27 task 10)
  for (const [, group] of nonUrgentByRecipient) {
    if (group.length === 0) continue;
    let error: string | null = null;
    let hardBounce = false;
    try {
      if (group.length > 1) {
        await sendAlertDigestEmail(group);
      } else {
        await sendAlertEmail(group[0]);
      }
      if (group[0].workspace_id) {
        await recordWorkspaceEmailSpend(query, group[0].workspace_id, 1).catch(() => {});
      }
    } catch (err) {
      error = describeError(err);
      hardBounce = isHardBounce(err);
      if (hardBounce) {
        await suppressEmail(query, group[0].email, 'hard_bounce', error).catch(() => {});
      }
    }

    const maxAttempts = hardBounce ? 1 : 3;
    for (const alert of group) {
      await query(FINISH_SQL, [alert.id, worker, error, maxAttempts]);
      if (error === null) sent++;
      else failed++;
    }
  }

  return { sent, failed };
}
