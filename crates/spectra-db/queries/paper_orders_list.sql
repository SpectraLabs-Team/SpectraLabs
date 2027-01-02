-- params: uuid, uuid, text, bigint
-- List paper orders in a workspace, optionally filtered by strategy and/or status.
-- Money/qty columns NUMERIC -> float8 (D-036).
SELECT
    id, workspace_id, strategy_id, symbol, side, order_type,
    qty::float8 AS qty, limit_price::float8 AS limit_price, stop_price::float8 AS stop_price,
    tif, status, filled_qty::float8 AS filled_qty, filled_avg_price::float8 AS filled_avg_price,
    reject_reason, created_by, created_at, updated_at
  FROM paper_orders
 WHERE workspace_id = $1
   AND ($2::uuid IS NULL OR strategy_id = $2::uuid)
   AND ($3::text IS NULL OR status = $3::text)
 ORDER BY created_at DESC
 LIMIT $4;
