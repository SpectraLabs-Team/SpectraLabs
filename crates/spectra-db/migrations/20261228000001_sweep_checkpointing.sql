-- Adds incremental checkpoint tracking columns to optimization_sweeps so
-- long-running parameter sweeps can resume after worker restarts.

ALTER TABLE optimization_sweeps
    ADD COLUMN IF NOT EXISTS last_completed_trial_index integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS checkpoint_updated_at timestamptz;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'optimization_sweeps_checkpoint_non_negative'
    ) THEN
        ALTER TABLE optimization_sweeps
            ADD CONSTRAINT optimization_sweeps_checkpoint_non_negative
            CHECK (last_completed_trial_index >= 0);
    END IF;
END $$;
