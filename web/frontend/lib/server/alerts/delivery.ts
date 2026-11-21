import type { QueryResultRow } from 'pg';
import { suppressEmail } from './suppression';

/**
 * Alert delivery worker (M27 task 1). Sources in the engine record an alert and queue one delivery
 * per channel (crates/spectra-db/src/alerts.rs). This claims due deliveries on a channel, hands each
 * to a sender and records the outcome, through the same SQL functions spectra-worker uses
 * (alert_delivery_claim / alert_delivery_finish), so the queue rules live in one place.
 */

export type Channel = 'email' | 'webhook' | 'in_app' | 'telegram' | 'web_push';

/** The `query` from lib/server/db.ts, or a fake in tests. */
export type Query = <T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) => Promise<T[]>;

/** A claimed delivery, with the alert it carries and where it goes. */
export interface ClaimedAlert {
  id: string;
  event_id: string;
  user_id: string;
  workspace_id?: string | null;
  attempts: number;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  fired_at: Date;
  email: string;
  unsubscribe_token?: string | null;
  digest_enabled?: boolean;
}

/** Sends one alert; throws when it could not be sent. */
export type Sender = (alert: ClaimedAlert) => Promise<void>;

export const CLAIM_SQL = `
  SELECT d.id, d.event_id, d.user_id, e.workspace_id, d.attempts, e.kind, e.title, e.body, e.payload,
         e.created_at AS fired_at, u.email, p.unsubscribe_token,
         coalesce(p.digest_enabled, true) AS digest_enabled
    FROM alert_delivery_claim($1, $2, $3) d
    JOIN alert_events e ON e.id = d.event_id
    JOIN users u ON u.id = d.user_id
    LEFT JOIN user_alert_preferences p ON p.user_id = d.user_id
   ORDER BY d.next_attempt_at, d.id`;

export const FINISH_SQL = 'SELECT alert_delivery_finish($1, $2, $3, now(), $4) AS status';

/** Checks whether a workspace has exceeded its monthly spend cap (M27 task 12). */
export async function checkWorkspaceSpendCap(
  query: Query,
  workspaceId: string,
): Promise<{ exceeded: boolean; currentSpendCents: number; capCents: number }> {
  const rows = await query<{ current_spend_cents: string; monthly_cap_cents: string }>(
    'SELECT current_spend_cents, monthly_cap_cents FROM workspace_spend_caps WHERE workspace_id = $1',
    [workspaceId],
  );
  if (!rows || rows.length === 0) return { exceeded: false, currentSpendCents: 0, capCents: 0 };
  const current = Number(rows[0].current_spend_cents || 0);
  const cap = Number(rows[0].monthly_cap_cents || 0);
  return { exceeded: cap > 0 && current >= cap, currentSpendCents: current, capCents: cap };
}

/** Records email spend against a workspace in cents (M27 task 12). */
export async function recordWorkspaceEmailSpend(
  query: Query,
  workspaceId: string,
  cents = 1,
): Promise<void> {
  await query(
    `INSERT INTO workspace_spend_caps (workspace_id, monthly_cap_cents, current_spend_cents, updated_at)
     VALUES ($1, 0, $2, now())
     ON CONFLICT (workspace_id) DO UPDATE
       SET current_spend_cents = workspace_spend_caps.current_spend_cents + $2, updated_at = now()`,
    [workspaceId, cents],
  );
}

/** Raises a risk breach alert when a workspace reaches its monthly spend cap (M27 task 12). */
export async function raiseSpendCapAlert(
  query: Query,
  userId: string,
  workspaceId: string,
  currentCents: number,
  capCents: number,
): Promise<void> {
  const monthStr = new Date().toISOString().slice(0, 7);
  const dedupeKey = `spend_cap:${workspaceId}:${monthStr}`;
  const title = `Monthly spend cap reached: $${(currentCents / 100).toFixed(2)} / $${(capCents / 100).toFixed(2)}`;
  const body = `Workspace monthly spend cap reached ($${(currentCents / 100).toFixed(2)} / $${(capCents / 100).toFixed(2)}). Deliveries and new jobs are suspended until the next billing cycle.`;
  await query(
    `INSERT INTO alert_events (user_id, workspace_id, kind, title, body, payload, dedupe_key)
     VALUES ($1, $2, 'risk_breach', $3, $4, $5, $6)
     ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
    [
      userId,
      workspaceId,
      title,
      body,
      JSON.stringify({ workspace_id: workspaceId, current_spend_cents: currentCents, cap_cents: capCents }),
      dedupeKey,
    ],
  );
}

const MAX_ERROR = 500;
const ADDRESS = /[^\s<>"'@,;:]+@[^\s<>"'@,;:]+/g;

/**
 * Why a send failed, fit to store and log: the error code and SMTP status when there is one, and
 * the message with any email address replaced (an SMTP reply often quotes the recipient; M31).
 */
export function describeError(err: unknown): string {
  const e = (err ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const status = typeof e.responseCode === 'number' ? String(e.responseCode) : '';
  const message = (typeof e.message === 'string' ? e.message : String(err)).replace(ADDRESS, '[address]').replace(/\s+/g, ' ').trim();
  const head = [code, status].filter(Boolean).join(' ');
  return (head ? `${head}: ${message}` : message).slice(0, MAX_ERROR) || 'send failed';
}

/** Detects whether an error represents a permanent hard bounce or spam complaint (M27 task 5). */
export function isHardBounce(err: unknown): boolean {
  if (!err) return false;
  const e = err as { code?: unknown; responseCode?: unknown; message?: unknown; isHardBounce?: unknown };
  if (e.isHardBounce === true) return true;
  if (typeof e.responseCode === 'number' && e.responseCode >= 550 && e.responseCode < 600) return true;
  const code = String(e.code ?? '');
  if (code === 'EENVELOPE') return true;
  const msg = String(e.message ?? err).toLowerCase();
  return (
    msg.includes('user unknown') ||
    msg.includes('mailbox unavailable') ||
    msg.includes('recipient rejected') ||
    msg.includes('does not exist') ||
    msg.includes('no such user') ||
    msg.includes('permanent failure') ||
    msg.includes('hard bounce')
  );
}

/**
 * Claims up to `limit` due deliveries on `channel` as `worker`, sends each with `send`, and records
 * each outcome. A delivery is sent at most once per claim; a worker that dies mid-send leaves it to
 * be claimed again after five minutes.
 */
export async function deliverDue(
  query: Query,
  channel: Channel,
  worker: string,
  send: Sender,
  limit = 20,
): Promise<{ sent: number; failed: number }> {
  const claimed = await query<ClaimedAlert>(CLAIM_SQL, [channel, worker, limit]);
  let sent = 0;
  let failed = 0;
  for (const alert of claimed) {
    let error: string | null = null;
    let hardBounce = false;

    // Check spend cap (M27 task 12)
    if (channel === 'email' && alert.workspace_id) {
      try {
        const { exceeded, currentSpendCents, capCents } = await checkWorkspaceSpendCap(query, alert.workspace_id);
        if (exceeded) {
          error = 'workspace monthly spend cap reached';
          await raiseSpendCapAlert(query, alert.user_id, alert.workspace_id, currentSpendCents, capCents).catch(() => {});
        }
      } catch {
        // continue
      }
    }

    if (!error) {
      try {
        await send(alert);
        if (channel === 'email' && alert.workspace_id) {
          await recordWorkspaceEmailSpend(query, alert.workspace_id, 1).catch(() => {});
        }
      } catch (err) {
        error = describeError(err);
        hardBounce = channel === 'email' && isHardBounce(err);
        if (hardBounce) {
          try {
            await suppressEmail(query, alert.email, 'hard_bounce', error);
          } catch {
            // Non-fatal if recording suppression fails
          }
        }
      }
    }

    // Hard bounce or spend cap immediately fails without retry (pass max_attempts = 1)
    const maxAttempts = hardBounce || error === 'workspace monthly spend cap reached' ? 1 : 3;
    const rows = await query<{ status: string }>(FINISH_SQL, [
      alert.id,
      worker,
      error,
      maxAttempts,
    ]);
    const status = rows[0]?.status;
    if (error === null) sent++;
    else {
      failed++;
      if (status === 'failed') {
        console.error(`[alerts] ${channel} delivery ${alert.id} permanently failed after attempt ${alert.attempts}: ${error}`);
      } else {
        console.warn(`[alerts] ${channel} delivery ${alert.id} attempt ${alert.attempts} failed (will retry): ${error}`);
      }
    }
  }
  return { sent, failed };
}
