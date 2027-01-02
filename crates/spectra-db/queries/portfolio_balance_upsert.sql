-- params: uuid, uuid, double precision, double precision, double precision, double precision
-- Upsert portfolio cash, equity, peak equity, and daily start equity.
-- Money columns are NUMERIC (D-036): float8 bind params cast to numeric on write, and the
-- returned columns are cast back to float8 so the f64 row type decodes.
WITH upsert AS (
    INSERT INTO portfolio_balances (workspace_id, strategy_id, cash, equity, peak_equity, daily_start_equity, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, now())
    ON CONFLICT (workspace_id, strategy_id) DO UPDATE SET
        cash = EXCLUDED.cash,
        equity = EXCLUDED.equity,
        peak_equity = EXCLUDED.peak_equity,
        daily_start_equity = EXCLUDED.daily_start_equity,
        updated_at = now()
    RETURNING id, workspace_id, strategy_id, cash, equity, peak_equity, daily_start_equity, updated_at
)
SELECT id, workspace_id, strategy_id,
       cash::float8               AS cash,
       equity::float8             AS equity,
       peak_equity::float8        AS peak_equity,
       daily_start_equity::float8 AS daily_start_equity,
       updated_at
  FROM upsert;
