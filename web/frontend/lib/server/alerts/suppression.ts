import { query } from '../db';
import type { Query } from './delivery';

/**
 * M27 Task 5: Hard bounce and complaint suppression list.
 * Any suppressed email address is blocked from further email deliveries.
 */

export interface EmailSuppression {
  email: string;
  reason: 'hard_bounce' | 'complaint';
  source?: string | null;
  created_at: Date;
}

export async function isSuppressed(q: Query = query, email: string): Promise<boolean> {
  const rows = await q<{ exists: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM email_suppressions WHERE lower(email) = lower($1)) AS exists`,
    [email.trim()],
  );
  return Boolean(rows[0]?.exists);
}

export async function suppressEmail(
  q: Query = query,
  email: string,
  reason: 'hard_bounce' | 'complaint' = 'hard_bounce',
  source?: string | null,
): Promise<void> {
  const lower = email.trim().toLowerCase();
  await q(
    `INSERT INTO email_suppressions (email, reason, source, created_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (email) DO UPDATE
       SET reason = EXCLUDED.reason, source = EXCLUDED.source, created_at = now()`,
    [lower, reason, source ?? null],
  );

  await q(
    `UPDATE alert_deliveries
        SET status = 'failed', last_error = 'suppressed (' || $2 || ')', claimed_by = NULL
      WHERE channel = 'email'
        AND status = 'queued'
        AND user_id IN (SELECT id FROM users WHERE lower(email) = $1)`,
    [lower, reason],
  );
}

export async function unsuppressEmail(q: Query = query, email: string): Promise<boolean> {
  const rows = await q(
    `DELETE FROM email_suppressions WHERE lower(email) = lower($1) RETURNING email`,
    [email.trim()],
  );
  return rows.length > 0;
}
