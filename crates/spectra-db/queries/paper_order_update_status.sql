-- params: uuid, uuid, text, double precision, double precision, text
-- Update status, filled qty, filled avg price and reject reason of a paper order.
-- Money/qty columns NUMERIC (D-036): float8 params cast to numeric; returned cast to float8.
UPDATE paper_orders
   SET status = $3,
       filled_qty = $4,
       filled_avg_price = $5,
       reject_reason = $6,
       updated_at = now()
 WHERE workspace_id = $1
   AND id = $2
RETURNING
    id, workspace_id, strategy_id, symbol, side, order_type,
    qty::float8 AS qty, limit_price::float8 AS limit_price, stop_price::float8 AS stop_price,
    tif, status, filled_qty::float8 AS filled_qty, filled_avg_price::float8 AS filled_avg_price,
    reject_reason, created_by, created_at, updated_at;
