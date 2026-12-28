-- Partial index to keep scoped holdout DSR trial Sharpe queries fast as `runs` grows.
CREATE INDEX IF NOT EXISTS idx_runs_ws_strat_trial_sharpe
    ON runs (workspace_id, strategy_version_id)
    WHERE counts_as_trial = true AND sharpe_per_period IS NOT NULL;
