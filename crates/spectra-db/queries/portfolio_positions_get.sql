-- params: uuid, uuid
-- Fetch all current portfolio positions. qty/price NUMERIC -> float8 (D-036).
SELECT symbol, qty::float8 AS qty, price::float8 AS price, updated_at
  FROM portfolio_positions
 WHERE workspace_id = $1
   AND (($2::uuid IS NULL AND strategy_id IS NULL) OR strategy_id = $2::uuid);
