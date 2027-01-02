-- params: uuid, uuid, text, text, double precision, double precision, double precision, text, jsonb, text[], jsonb, uuid
-- Record a pre-trade risk decision. qty/price columns NUMERIC (D-036): float8 params cast to
-- numeric on write; returned columns cast back to float8.
WITH ins AS (
    INSERT INTO risk_decisions (
        workspace_id, strategy_id, symbol, side, requested_qty, price,
        approved_qty, verdict, breaches, reasons, metrics, actor_id
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING id, workspace_id, strategy_id, symbol, side, requested_qty, price,
              approved_qty, verdict, breaches, reasons, metrics, actor_id, created_at
)
SELECT id, workspace_id, strategy_id, symbol, side,
       requested_qty::float8 AS requested_qty, price::float8 AS price,
       approved_qty::float8 AS approved_qty, verdict, breaches, reasons, metrics, actor_id, created_at
  FROM ins;
