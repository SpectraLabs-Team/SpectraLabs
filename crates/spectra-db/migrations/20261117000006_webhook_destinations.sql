-- M27 tasks 7 & 8: Webhook destinations, signing secrets, and rotation.
--
-- Webhook destinations receive alert notifications over HTTPS with HMAC-SHA256 signatures.
-- Each destination has an HTTPS destination URL, an active toggle, a signing secret (whsec_...),
-- and an optional description / name.
--
-- Outbound delivery is routed through the M32 SSRF guard (OutboundClient).

CREATE TABLE IF NOT EXISTS webhook_destinations (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace_id    uuid        REFERENCES workspaces (id) ON DELETE CASCADE,
    url             text        NOT NULL CHECK (url LIKE 'https://%' AND char_length(url) BETWEEN 8 AND 2048),
    signing_secret  text        NOT NULL CHECK (char_length(signing_secret) >= 16),
    description     text        NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
    enabled         boolean     NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_destinations_user_idx ON webhook_destinations (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS webhook_destinations_workspace_idx ON webhook_destinations (workspace_id) WHERE workspace_id IS NOT NULL;
