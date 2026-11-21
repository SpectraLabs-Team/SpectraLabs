-- M27: in-app notifications, Telegram bot, and Web Push channels.
--
-- Extends alert_deliveries to support 'in_app', 'telegram', and 'web_push' channels,
-- tracks unread/read state for in-app inbox items, adds preferences for the new channels,
-- and stores Telegram pairing tokens and Web Push browser subscriptions.

ALTER TABLE alert_deliveries DROP CONSTRAINT IF EXISTS alert_deliveries_channel_check;
ALTER TABLE alert_deliveries ADD CONSTRAINT alert_deliveries_channel_check
    CHECK (channel IN ('email', 'webhook', 'in_app', 'telegram', 'web_push'));

ALTER TABLE alert_deliveries ADD COLUMN IF NOT EXISTS read_at timestamptz;

CREATE INDEX IF NOT EXISTS alert_deliveries_inbox_unread_idx
    ON alert_deliveries (user_id, created_at DESC)
    WHERE channel = 'in_app' AND read_at IS NULL;

CREATE INDEX IF NOT EXISTS alert_deliveries_inbox_idx
    ON alert_deliveries (user_id, created_at DESC)
    WHERE channel = 'in_app';

ALTER TABLE user_alert_preferences
  ADD COLUMN IF NOT EXISTS in_app_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS telegram_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS web_push_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS telegram_chat_id text;

CREATE TABLE IF NOT EXISTS user_telegram_pairings (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    pairing_token     text        NOT NULL UNIQUE,
    telegram_chat_id  text,
    telegram_username text,
    confirmed_at      timestamptz,
    expires_at        timestamptz NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_telegram_pairings_token_idx ON user_telegram_pairings (pairing_token);
CREATE INDEX IF NOT EXISTS user_telegram_pairings_user_idx ON user_telegram_pairings (user_id);

CREATE TABLE IF NOT EXISTS user_webpush_subscriptions (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint    text        NOT NULL UNIQUE,
    p256dh      text        NOT NULL,
    auth        text        NOT NULL,
    user_agent  text,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_webpush_subscriptions_user_idx ON user_webpush_subscriptions (user_id);
