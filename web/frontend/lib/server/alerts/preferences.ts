import { query } from '../db';
import type { Channel, Query } from './delivery';

/**
 * M27 Task 3: Opt-in and unsubscribe management.
 * Decision 3: Alerts are off by default; each user turns on each channel.
 */

export interface UserAlertPreferences {
  user_id: string;
  email_enabled: boolean;
  webhook_enabled: boolean;
  unsubscribe_token: string;
  updated_at: Date;
}

export async function getPreferences(q: Query = query, userId: string): Promise<UserAlertPreferences> {
  const rows = await q<UserAlertPreferences>(
    `INSERT INTO user_alert_preferences (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET updated_at = user_alert_preferences.updated_at
     RETURNING user_id, email_enabled, webhook_enabled, unsubscribe_token, updated_at`,
    [userId],
  );
  return rows[0];
}

export async function setChannelEnabled(
  q: Query = query,
  userId: string,
  channel: Channel,
  enabled: boolean,
): Promise<UserAlertPreferences> {
  const col = channel === 'email' ? 'email_enabled' : 'webhook_enabled';
  const rows = await q<UserAlertPreferences>(
    `INSERT INTO user_alert_preferences (user_id, ${col})
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET ${col} = $2, updated_at = now()
     RETURNING user_id, email_enabled, webhook_enabled, unsubscribe_token, updated_at`,
    [userId, enabled],
  );
  if (!enabled) {
    await q(
      `DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = $2 AND status = 'queued'`,
      [userId, channel],
    );
  }
  return rows[0];
}

export async function unsubscribeByToken(
  q: Query = query,
  token: string,
  channel: Channel = 'email',
): Promise<{ ok: boolean; userId?: string }> {
  const col = channel === 'email' ? 'email_enabled' : 'webhook_enabled';
  const rows = await q<{ user_id: string }>(
    `UPDATE user_alert_preferences
        SET ${col} = false, updated_at = now()
      WHERE unsubscribe_token = $1
      RETURNING user_id`,
    [token],
  );
  if (rows.length === 0) {
    return { ok: false };
  }
  const userId = rows[0].user_id;
  await q(
    `DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = $2 AND status = 'queued'`,
    [userId, channel],
  );
  return { ok: true, userId };
}
