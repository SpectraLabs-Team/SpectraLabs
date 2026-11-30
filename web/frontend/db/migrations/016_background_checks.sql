CREATE TABLE IF NOT EXISTS background_checks (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  payload bytea NOT NULL,
  key_version integer NOT NULL,
  status text NOT NULL DEFAULT 'details_collected' CHECK (status IN ('details_collected', 'submitted', 'reviewing', 'complete')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
