import type { QueryResultRow } from 'pg';

/**
 * Alert delivery worker (M27 task 1). Sources in the engine record an alert and queue one delivery
 * per channel (crates/spectra-db/src/alerts.rs). This claims due deliveries on a channel, hands each
 * to a sender and records the outcome, through the same SQL functions spectra-worker uses
 * (alert_delivery_claim / alert_delivery_finish), so the queue rules live in one place.
 */

export type Channel = 'email' | 'webhook';

/** The `query` from lib/server/db.ts, or a fake in tests. */
export type Query = <T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) => Promise<T[]>;

/** A claimed delivery, with the alert it carries and where it goes. */
export interface ClaimedAlert {
  id: string;
  event_id: string;
  user_id: string;
  attempts: number;
  kind: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  fired_at: Date;
  email: string;
  unsubscribe_token?: string | null;
}

/** Sends one alert; throws when it could not be sent. */
export type Sender = (alert: ClaimedAlert) => Promise<void>;

export const CLAIM_SQL = `
  SELECT d.id, d.event_id, d.user_id, d.attempts, e.kind, e.title, e.body, e.payload, e.created_at AS fired_at, u.email, p.unsubscribe_token
    FROM alert_delivery_claim($1, $2, $3) d
    JOIN alert_events e ON e.id = d.event_id
    JOIN users u ON u.id = d.user_id
    LEFT JOIN user_alert_preferences p ON p.user_id = d.user_id
   ORDER BY d.next_attempt_at, d.id`;

export const FINISH_SQL = 'SELECT alert_delivery_finish($1, $2, $3) AS status';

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
    try {
      await send(alert);
    } catch (err) {
      error = describeError(err);
    }
    const rows = await query<{ status: string }>(FINISH_SQL, [alert.id, worker, error]);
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
