-- Security audit log retention & archival (preserves append-only hash chain on audit_events).

CREATE TABLE IF NOT EXISTS audit_events_archive (
  id           bigint      PRIMARY KEY,
  seq          bigint      NOT NULL UNIQUE,
  occurred_at  timestamptz NOT NULL,
  actor_id     uuid,
  actor_email  text,
  workspace_id uuid,
  action       text        NOT NULL,
  outcome      text        NOT NULL,
  target_type  text,
  target_id    text,
  ip           text,
  user_agent   text,
  request_id   text,
  details      jsonb       NOT NULL,
  prev_hash    bytea       NOT NULL,
  hash         bytea       NOT NULL,
  archived_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_events_archive_occurred_at_idx
  ON audit_events_archive (occurred_at DESC);

CREATE TABLE IF NOT EXISTS audit_retention_policies (
  id                  integer     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  retention_days      integer     NOT NULL DEFAULT 2555 CHECK (retention_days >= 30 AND retention_days <= 3650),
  archived_through_id bigint      NOT NULL DEFAULT 0,
  last_archived_at    timestamptz,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

INSERT INTO audit_retention_policies (id, retention_days)
VALUES (1, 2555)
ON CONFLICT (id) DO NOTHING;

-- Copy expired audit_events into audit_events_archive without modifying or deleting
-- rows in audit_events (keeping the hash chain intact).
CREATE OR REPLACE FUNCTION archive_audit_events_older_than(p_days integer DEFAULT 2555)
RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  v_cutoff timestamptz := now() - make_interval(days => GREATEST(p_days, 30));
  v_copied bigint := 0;
  v_max_id bigint := 0;
BEGIN
  WITH moved AS (
    INSERT INTO audit_events_archive (
      id, seq, occurred_at, actor_id, actor_email, workspace_id,
      action, outcome, target_type, target_id, ip, user_agent,
      request_id, details, prev_hash, hash
    )
    SELECT
      id, seq, occurred_at, actor_id, actor_email, workspace_id,
      action, outcome, target_type, target_id, ip, user_agent,
      request_id, details, prev_hash, hash
    FROM audit_events
    WHERE occurred_at < v_cutoff
    ON CONFLICT (id) DO NOTHING
    RETURNING id
  )
  SELECT count(*), COALESCE(max(id), 0) INTO v_copied, v_max_id FROM moved;

  UPDATE audit_retention_policies
     SET archived_through_id = GREATEST(archived_through_id, v_max_id),
         last_archived_at = now(),
         updated_at = now()
   WHERE id = 1;

  RETURN v_copied;
END;
$$;
