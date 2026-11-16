-- M27 task 4: retry and failure with backoff (decision 6).
--
-- A delivery attempt that fails goes back to the queue with exponential backoff (30s, 60s, ...)
-- until 3 attempts have been made. After 3 failed attempts, it is marked 'failed' permanently and
-- stops retrying, avoiding endless retries to dead addresses.

DROP FUNCTION IF EXISTS alert_delivery_finish(uuid, text, text, timestamptz);

CREATE OR REPLACE FUNCTION alert_delivery_finish(
    p_id uuid,
    p_worker text,
    p_error text,
    p_now timestamptz DEFAULT now(),
    p_max_attempts integer DEFAULT 3
)
RETURNS text LANGUAGE sql AS $$
    UPDATE alert_deliveries
       SET status     = CASE 
                          WHEN p_error IS NULL THEN 'sent'
                          WHEN attempts < p_max_attempts THEN 'queued'
                          ELSE 'failed'
                        END,
           next_attempt_at = CASE
                               WHEN p_error IS NOT NULL AND attempts < p_max_attempts
                                 THEN p_now + make_interval(secs => LEAST(900, 30 * power(2, attempts - 1)))
                               ELSE next_attempt_at
                             END,
           sent_at    = CASE WHEN p_error IS NULL THEN p_now END,
           last_error = left(p_error, 500),
           claimed_by = NULL
     WHERE id = p_id AND claimed_by = p_worker AND status = 'sending'
    RETURNING status
$$;
