-- params: uuid, integer
-- List recent risk decisions in a workspace. qty/price NUMERIC -> float8 (D-036).
SELECT id, workspace_id, strategy_id, symbol, side,
       requested_qty::float8 AS requested_qty, price::float8 AS price,
       approved_qty::float8 AS approved_qty, verdict, breaches, reasons, metrics, actor_id, created_at
  FROM risk_decisions
 WHERE workspace_id = $1
 ORDER BY created_at DESC
 LIMIT $2;
