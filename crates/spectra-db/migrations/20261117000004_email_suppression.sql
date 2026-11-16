-- M27 task 5: hard bounce and complaint suppression list.
--
-- Hard bounces (e.g. 550, 551, 554, recipient rejected) and spam complaints put an address on
-- the suppression list. Once an address is suppressed, no further emails are sent to it, and any
-- pending queued deliveries for it are purged / marked failed.

CREATE TABLE IF NOT EXISTS email_suppressions (
    email       text        PRIMARY KEY,
    reason      text        NOT NULL, -- 'hard_bounce' or 'complaint'
    source      text,                 -- diagnostic detail (SMTP error code, feedback loop)
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_suppressions_created_at_idx ON email_suppressions (created_at DESC);

-- Update alert_delivery_claim so that suppressed email addresses are never claimed for delivery.
CREATE OR REPLACE FUNCTION alert_delivery_claim(p_channel text, p_worker text, p_limit integer, p_now timestamptz DEFAULT now())
RETURNS SETOF alert_deliveries LANGUAGE sql AS $$
    UPDATE alert_deliveries d
       SET status = 'sending', attempts = d.attempts + 1, claimed_by = p_worker, claimed_at = p_now
     WHERE d.id IN (
         SELECT d2.id FROM alert_deliveries d2
           JOIN users u ON u.id = d2.user_id
           LEFT JOIN email_suppressions s ON (d2.channel = 'email' AND lower(s.email) = lower(u.email))
          WHERE d2.channel = p_channel
            AND (d2.channel != 'email' OR s.email IS NULL)
            AND ((d2.status = 'queued' AND d2.next_attempt_at <= p_now)
              OR (d2.status = 'sending' AND d2.claimed_at < p_now - interval '5 minutes'))
          ORDER BY d2.next_attempt_at, d2.id
          LIMIT p_limit
            FOR UPDATE OF d2 SKIP LOCKED)
    RETURNING d.*
$$;
