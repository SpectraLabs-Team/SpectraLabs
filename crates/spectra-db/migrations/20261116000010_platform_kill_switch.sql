-- The platform kill switch (M32 task 4), shared by every API and worker process. Each process
-- keeps an in-memory copy for its checks and refreshes it from this one row, so an admin's toggle
-- reaches the workers that run user code, not just the API instance that took the request.
CREATE TABLE platform_kill_switch (
    singleton          boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    webhooks_disabled  boolean NOT NULL DEFAULT false,
    user_code_disabled boolean NOT NULL DEFAULT false,
    reason             text CHECK (reason IS NULL OR char_length(reason) <= 2000),
    updated_by         text,
    updated_at         timestamptz
);

INSERT INTO platform_kill_switch DEFAULT VALUES;
