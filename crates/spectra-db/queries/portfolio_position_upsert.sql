-- params: uuid, uuid, text, double precision, double precision
-- Upsert a portfolio position. qty/price NUMERIC (D-036): float8 params cast to numeric;
-- returned cast back to float8.
WITH upsert AS (
    INSERT INTO portfolio_positions (workspace_id, strategy_id, symbol, qty, price, updated_at)
    VALUES ($1, $2, btrim($3), $4, $5, now())
    ON CONFLICT (workspace_id, strategy_id, symbol) DO UPDATE SET
        qty = EXCLUDED.qty,
        price = EXCLUDED.price,
        updated_at = now()
    RETURNING id, workspace_id, strategy_id, symbol, qty, price, updated_at
)
SELECT id, workspace_id, strategy_id, symbol,
       qty::float8 AS qty, price::float8 AS price, updated_at
  FROM upsert;
