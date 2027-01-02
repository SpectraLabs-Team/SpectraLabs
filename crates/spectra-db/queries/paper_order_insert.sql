-- params: uuid, uuid, text, text, text, double precision, double precision, double precision, text, text, text, uuid
-- Insert a new paper order. Money/qty columns are NUMERIC (D-036): float8 params cast to
-- numeric on write; returned columns cast back to float8 so the f64 row type decodes.
INSERT INTO paper_orders (
    workspace_id, strategy_id, symbol, side, order_type,
    qty, limit_price, stop_price, tif, status, reject_reason, created_by
)
VALUES ($1, $2, btrim($3), $4, $5, $6, $7, $8, $9, $10, $11, $12)
RETURNING
    id, workspace_id, strategy_id, symbol, side, order_type,
    qty::float8 AS qty, limit_price::float8 AS limit_price, stop_price::float8 AS stop_price,
    tif, status, filled_qty::float8 AS filled_qty, filled_avg_price::float8 AS filled_avg_price,
    reject_reason, created_by, created_at, updated_at;
