-- params: uuid, uuid
-- Fetch current portfolio balance and equity metrics for a workspace and optional strategy.
-- Money columns are NUMERIC (D-036); cast to float8 at the read boundary so the f64
-- row type decodes (sqlx has no decimal feature here). Storage/aggregation stay exact.
SELECT cash::float8        AS cash,
       equity::float8      AS equity,
       peak_equity::float8 AS peak_equity,
       daily_start_equity::float8 AS daily_start_equity,
       updated_at
  FROM portfolio_balances
 WHERE workspace_id = $1
   AND (($2::uuid IS NULL AND strategy_id IS NULL) OR strategy_id = $2::uuid);
