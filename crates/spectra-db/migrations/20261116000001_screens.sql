-- M37: Watchlists and Stock Screener (Versioned Saved Screens and Runs)

CREATE TABLE IF NOT EXISTS screens (
    id UUID PRIMARY KEY DEFAULT spectra_uuidv7(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(name) <= 200),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_screens_workspace_name
    ON screens(workspace_id, name);

CREATE TABLE IF NOT EXISTS screen_versions (
    id UUID PRIMARY KEY DEFAULT spectra_uuidv7(),
    screen_id UUID NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
    version INT NOT NULL CHECK (version >= 1),
    definition JSONB NOT NULL,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT uq_screen_versions_version UNIQUE(screen_id, version)
);

CREATE INDEX IF NOT EXISTS idx_screen_versions_screen_version
    ON screen_versions(screen_id, version);

CREATE TABLE IF NOT EXISTS screen_runs (
    id UUID PRIMARY KEY DEFAULT spectra_uuidv7(),
    screen_id UUID NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
    screen_version INT NOT NULL,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dataset_version_id TEXT NOT NULL,
    fundamentals_version_id TEXT NOT NULL,
    as_of_ts_ns BIGINT NOT NULL,
    results JSONB NOT NULL,
    csv_export TEXT,
    status TEXT NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_screen_runs_screen
    ON screen_runs(screen_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_screen_runs_workspace
    ON screen_runs(workspace_id, created_at DESC);
