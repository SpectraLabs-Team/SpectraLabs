-- M27 task 1: the alert delivery queue.
--
-- A source (a risk check, a finished backtest, paper trading) records what fired as one
-- alert_events row, and each channel it goes to gets one alert_deliveries row. Workers claim due
-- deliveries with SKIP LOCKED, send them, and record the outcome. Email is sent by the dashboard,
-- which owns the mail settings (M27 decision 1), and webhooks by spectra-worker through the M32
-- outbound client, so the claim and outcome rules live here as functions both of them call.

CREATE TABLE alert_events (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace_id uuid        REFERENCES workspaces (id) ON DELETE CASCADE,
    -- The first release's alerts (M27 decision 2); price and formula alerts come with M41.
    kind         text        NOT NULL CHECK (kind IN ('risk_breach', 'backtest_finished', 'paper_fill',
                                                      'paper_rejection', 'paper_run_finished')),
    title        text        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    body         text        NOT NULL CHECK (char_length(body) <= 4000),
    payload      jsonb       NOT NULL DEFAULT '{}'::jsonb,
    -- One source event is one alert, however many times its source reports it (a retried job).
    dedupe_key   text        NOT NULL CHECK (char_length(dedupe_key) BETWEEN 1 AND 200),
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, dedupe_key)
);

CREATE INDEX alert_events_user_idx ON alert_events (user_id, created_at DESC);

CREATE TABLE alert_deliveries (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        uuid        NOT NULL REFERENCES alert_events (id) ON DELETE CASCADE,
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    channel         text        NOT NULL CHECK (channel IN ('email', 'webhook')),
    status          text        NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
    attempts        integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    claimed_by      text,
    claimed_at      timestamptz,
    sent_at         timestamptz,
    -- Why the last attempt failed. Never an address, token or message body (M31).
    last_error      text        CHECK (last_error IS NULL OR char_length(last_error) <= 500),
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (event_id, channel)
);

CREATE INDEX alert_deliveries_due_idx ON alert_deliveries (channel, next_attempt_at) WHERE status = 'queued';
CREATE INDEX alert_deliveries_sending_idx ON alert_deliveries (channel, claimed_at) WHERE status = 'sending';
CREATE INDEX alert_deliveries_user_idx ON alert_deliveries (user_id, created_at DESC);

-- Claims up to p_limit due deliveries on p_channel for worker p_worker, oldest first. Rows another
-- worker is claiming are skipped, not waited on. A delivery left in 'sending' for five minutes (its
-- worker died mid-send) is due again; the attempt it used still counts.
CREATE FUNCTION alert_delivery_claim(p_channel text, p_worker text, p_limit integer, p_now timestamptz DEFAULT now())
RETURNS SETOF alert_deliveries LANGUAGE sql AS $$
    UPDATE alert_deliveries d
       SET status = 'sending', attempts = d.attempts + 1, claimed_by = p_worker, claimed_at = p_now
     WHERE d.id IN (
         SELECT id FROM alert_deliveries
          WHERE channel = p_channel
            AND ((status = 'queued' AND next_attempt_at <= p_now)
              OR (status = 'sending' AND claimed_at < p_now - interval '5 minutes'))
          ORDER BY next_attempt_at, id
          LIMIT p_limit
            FOR UPDATE SKIP LOCKED)
    RETURNING d.*
$$;

-- Records how a claimed delivery went: p_error NULL means it was sent. Returns the new status, or
-- NULL when p_worker no longer holds the claim (it was taken over as stale) and nothing changed.
CREATE FUNCTION alert_delivery_finish(p_id uuid, p_worker text, p_error text, p_now timestamptz DEFAULT now())
RETURNS text LANGUAGE sql AS $$
    UPDATE alert_deliveries
       SET status     = CASE WHEN p_error IS NULL THEN 'sent' ELSE 'failed' END,
           sent_at    = CASE WHEN p_error IS NULL THEN p_now END,
           last_error = left(p_error, 500),
           claimed_by = NULL
     WHERE id = p_id AND claimed_by = p_worker AND status = 'sending'
    RETURNING status
$$;
