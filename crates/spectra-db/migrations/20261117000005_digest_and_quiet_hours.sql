-- M27 tasks 10, 11, 12: digest, quiet hours, and spend cap tracking.
--
-- Task 10 (Hourly digest): non-urgent events (backtests, paper trading) are grouped per user per hour.
-- Task 11 (Quiet hours): non-urgent alerts are held during the user's quiet hours in their time zone.
-- Task 12 (Spend cap): workspace spend caps track email volume and refuse sends when exceeded.

ALTER TABLE user_alert_preferences
  ADD COLUMN IF NOT EXISTS digest_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS quiet_hours_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quiet_hours_start text NOT NULL DEFAULT '22:00',
  ADD COLUMN IF NOT EXISTS quiet_hours_end text NOT NULL DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

CREATE TABLE IF NOT EXISTS workspace_spend_caps (
    workspace_id        uuid        PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
    monthly_cap_cents   bigint      NOT NULL DEFAULT 0,
    current_spend_cents bigint      NOT NULL DEFAULT 0,
    updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workspace_spend_caps_updated_idx ON workspace_spend_caps (updated_at DESC);
