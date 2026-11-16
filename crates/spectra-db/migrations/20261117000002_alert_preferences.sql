-- M27 task 3: opt-in and unsubscribe.
--
-- Alerts are off by default (M27 decision 3); each user opts in to each channel. Every user has a
-- permanent unsubscribe token used in email links so they can unsubscribe in one click without
-- logging in. Unsubscribing turns the channel off and cancels any unsent queued deliveries.

CREATE TABLE IF NOT EXISTS user_alert_preferences (
    user_id           uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    email_enabled     boolean     NOT NULL DEFAULT false,
    webhook_enabled   boolean     NOT NULL DEFAULT false,
    unsubscribe_token text        NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_alert_preferences_token_idx
    ON user_alert_preferences (unsubscribe_token);
