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
  in_app_enabled?: boolean;
  telegram_enabled?: boolean;
  web_push_enabled?: boolean;
  telegram_chat_id?: string | null;
  unsubscribe_token: string;
  digest_enabled: boolean;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  timezone: string;
  updated_at: Date;
}

const CHANNEL_COLUMNS: Record<Channel, string> = {
  email: 'email_enabled',
  webhook: 'webhook_enabled',
  in_app: 'in_app_enabled',
  telegram: 'telegram_enabled',
  web_push: 'web_push_enabled',
};

export async function getPreferences(q: Query = query, userId: string): Promise<UserAlertPreferences> {
  const rows = await q<UserAlertPreferences>(
    `INSERT INTO user_alert_preferences (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET updated_at = user_alert_preferences.updated_at
     RETURNING user_id, email_enabled, webhook_enabled,
               coalesce(in_app_enabled, false) AS in_app_enabled,
               coalesce(telegram_enabled, false) AS telegram_enabled,
               coalesce(web_push_enabled, false) AS web_push_enabled,
               telegram_chat_id,
               unsubscribe_token,
               coalesce(digest_enabled, true) AS digest_enabled,
               coalesce(quiet_hours_enabled, false) AS quiet_hours_enabled,
               coalesce(quiet_hours_start, '22:00') AS quiet_hours_start,
               coalesce(quiet_hours_end, '08:00') AS quiet_hours_end,
               coalesce(timezone, 'UTC') AS timezone,
               updated_at`,
    [userId],
  );
  return rows[0];
}

export async function updatePreferences(
  q: Query = query,
  userId: string,
  updates: Partial<Omit<UserAlertPreferences, 'user_id' | 'unsubscribe_token' | 'updated_at'>>,
): Promise<UserAlertPreferences> {
  const current = await getPreferences(q, userId);
  const emailEnabled = updates.email_enabled ?? current.email_enabled;
  const webhookEnabled = updates.webhook_enabled ?? current.webhook_enabled;
  const inAppEnabled = updates.in_app_enabled ?? current.in_app_enabled ?? false;
  const telegramEnabled = updates.telegram_enabled ?? current.telegram_enabled ?? false;
  const webPushEnabled = updates.web_push_enabled ?? current.web_push_enabled ?? false;
  const digestEnabled = updates.digest_enabled ?? current.digest_enabled;
  const quietEnabled = updates.quiet_hours_enabled ?? current.quiet_hours_enabled;
  const quietStart = updates.quiet_hours_start ?? current.quiet_hours_start;
  const quietEnd = updates.quiet_hours_end ?? current.quiet_hours_end;
  const timezone = updates.timezone ?? current.timezone;

  const rows = await q<UserAlertPreferences>(
    `INSERT INTO user_alert_preferences (
        user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled,
        digest_enabled, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, timezone, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT (user_id) DO UPDATE SET
        email_enabled = $2,
        webhook_enabled = $3,
        in_app_enabled = $4,
        telegram_enabled = $5,
        web_push_enabled = $6,
        digest_enabled = $7,
        quiet_hours_enabled = $8,
        quiet_hours_start = $9,
        quiet_hours_end = $10,
        timezone = $11,
        updated_at = now()
     RETURNING user_id, email_enabled, webhook_enabled, in_app_enabled, telegram_enabled, web_push_enabled,
               telegram_chat_id, unsubscribe_token, digest_enabled, quiet_hours_enabled, quiet_hours_start,
               quiet_hours_end, timezone, updated_at`,
    [userId, emailEnabled, webhookEnabled, inAppEnabled, telegramEnabled, webPushEnabled, digestEnabled, quietEnabled, quietStart, quietEnd, timezone],
  );

  if (!emailEnabled) {
    await q(`DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'email' AND status = 'queued'`, [userId]);
  }
  if (!webhookEnabled) {
    await q(`DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'webhook' AND status = 'queued'`, [userId]);
  }
  if (!inAppEnabled) {
    await q(`DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'in_app' AND status = 'queued'`, [userId]);
  }
  if (!telegramEnabled) {
    await q(`DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'telegram' AND status = 'queued'`, [userId]);
  }
  if (!webPushEnabled) {
    await q(`DELETE FROM alert_deliveries WHERE user_id = $1 AND channel = 'web_push' AND status = 'queued'`, [userId]);
  }

  return rows[0];
}

export async function setChannelEnabled(
  q: Query = query,
  userId: string,
  channel: Channel,
  enabled: boolean,
): Promise<UserAlertPreferences> {
  const col = CHANNEL_COLUMNS[channel] || 'email_enabled';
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
  const col = CHANNEL_COLUMNS[channel] || 'email_enabled';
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
