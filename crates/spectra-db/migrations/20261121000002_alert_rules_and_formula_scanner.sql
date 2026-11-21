-- M41: Market & Formula Alert Rules and Scheduled EOD Scanner Daemon.
--
-- Adds support for 'formula_alert', 'screen_alert', and 'price_alert' kinds to alert_events,
-- and creates the alert_rules table for persistent formula and screen alerts evaluated by
-- the scheduled EOD scanner daemon.

ALTER TABLE alert_events DROP CONSTRAINT IF EXISTS alert_events_kind_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_kind_check
    CHECK (kind IN ('risk_breach', 'backtest_finished', 'paper_fill', 'paper_rejection',
                    'paper_run_finished', 'risk_limit_warning', 'gap_breach', 'gap_digest',
                    'formula_alert', 'screen_alert', 'price_alert'));

CREATE TABLE IF NOT EXISTS alert_rules (
    id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id              uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workspace_id         uuid        REFERENCES workspaces (id) ON DELETE CASCADE,
    name                 text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    condition_type       text        NOT NULL CHECK (condition_type IN ('formula', 'screen', 'price_above', 'price_below', 'percent_move')),
    symbol               text        CHECK (symbol IS NULL OR char_length(symbol) <= 30),
    formula              text        CHECK (formula IS NULL OR char_length(formula) <= 4000),
    screen_id            uuid        REFERENCES screens (id) ON DELETE SET NULL,
    target_price         double precision,
    baseline_price       double precision,
    pct_threshold        double precision,
    frequency            text        NOT NULL DEFAULT 'repeating' CHECK (frequency IN ('once_only', 'repeating')),
    min_interval_seconds bigint      NOT NULL DEFAULT 86400,
    active               boolean     NOT NULL DEFAULT true,
    last_triggered_at    timestamptz,
    trigger_count        integer     NOT NULL DEFAULT 0,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS alert_rules_active_idx ON alert_rules (active, condition_type);
CREATE INDEX IF NOT EXISTS alert_rules_user_idx ON alert_rules (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS alert_rules_workspace_idx ON alert_rules (workspace_id);
