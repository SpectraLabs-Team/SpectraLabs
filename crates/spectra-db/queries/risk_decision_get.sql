-- params: uuid, uuid
-- Fetch a single pre-trade risk decision for replay/audit. qty/price NUMERIC -> float8 (D-036).
SELECT id, workspace_id, strategy_id, symbol, side,
       requested_qty::float8 AS requested_qty, price::float8 AS price,
       approved_qty::float8 AS approved_qty, verdict, breaches, reasons, metrics, actor_id, created_at
  FROM risk_decisions
 WHERE workspace_id = $1 AND id = $2;
