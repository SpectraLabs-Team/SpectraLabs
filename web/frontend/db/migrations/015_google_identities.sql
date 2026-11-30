-- Google OAuth identities are linked by Google's stable subject identifier,
-- never by an email address alone. This allows an existing account to be
-- linked deliberately while keeping Google-only accounts passwordless.
ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS auth_identities (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider        text NOT NULL CHECK (provider IN ('google')),
  provider_subject text NOT NULL,
  provider_email  text NOT NULL CHECK (provider_email = lower(btrim(provider_email)) AND provider_email <> ''),
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_login_at   timestamptz,
  UNIQUE (provider, provider_subject),
  UNIQUE (user_id, provider)
);

CREATE INDEX IF NOT EXISTS auth_identities_email_idx
  ON auth_identities (provider, provider_email);
