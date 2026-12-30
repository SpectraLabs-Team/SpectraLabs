-- Production-grade FRED macroeconomic observations & sync tracking.
-- Supports ALFRED point-in-time vintage alignment via realtime_start so historical
-- backtests avoid look-ahead bias from revised macroeconomic releases.

CREATE TABLE IF NOT EXISTS macro_observations (
    series_id                  text             NOT NULL,
    observation_date           date             NOT NULL,
    realtime_start             date             NOT NULL DEFAULT DATE '1900-01-01',
    observation_value          double precision,
    original_unit              text             NOT NULL,
    normalized_value           double precision,
    normalized_unit            text             NOT NULL,
    source                     text             NOT NULL,
    is_third_party_restricted  boolean          NOT NULL DEFAULT false,
    data_status                text             NOT NULL CHECK (data_status IN ('fresh', 'stale', 'missing', 'error')),
    fetched_at                 timestamptz      NOT NULL DEFAULT now(),
    PRIMARY KEY (series_id, observation_date, realtime_start)
);

CREATE INDEX IF NOT EXISTS macro_observations_series_date_idx
    ON macro_observations (series_id, observation_date DESC);

CREATE TABLE IF NOT EXISTS macro_sync_state (
    series_id             text        PRIMARY KEY,
    last_attempted_at     timestamptz,
    last_succeeded_at     timestamptz,
    last_error            text,
    consecutive_failures  integer     NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0)
);
