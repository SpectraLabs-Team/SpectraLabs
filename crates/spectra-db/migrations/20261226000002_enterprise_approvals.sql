-- Audit Fix #9: Durable workspace-scoped maker-checker enterprise approvals.

CREATE TABLE IF NOT EXISTS enterprise_approvals (
    id                 text        PRIMARY KEY,
    workspace_id       uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    category           text        NOT NULL,
    title              text        NOT NULL,
    resource_id        text        NOT NULL,
    summary            text        NOT NULL DEFAULT '',
    maker_email        text        NOT NULL,
    maker_role         text        NOT NULL,
    status             text        NOT NULL CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected', 'executed')),
    checker_email      text,
    checker_role       text,
    decision_note      text,
    attestation_sha256 text        NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    decided_at         timestamptz,
    executed_at        timestamptz
);

CREATE INDEX IF NOT EXISTS enterprise_approvals_ws_created_idx
    ON enterprise_approvals (workspace_id, created_at DESC);
