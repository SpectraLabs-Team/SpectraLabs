-- params: uuid, uuid, timestamptz, timestamptz
-- List a strategy's paper fills between `since` and optional `until`, oldest first.
-- qty/price/fee NUMERIC -> float8 (D-036).
SELECT
    id, order_id, workspace_id, strategy_id, symbol, side,
    qty::float8 AS qty, price::float8 AS price, fee::float8 AS fee, cost_config, created_at
  FROM paper_fills
 WHERE workspace_id = $1
   AND strategy_id = $2
   AND created_at >= $3
   AND ($4::timestamptz IS NULL OR created_at < $4)
 ORDER BY created_at ASC, id ASC;
