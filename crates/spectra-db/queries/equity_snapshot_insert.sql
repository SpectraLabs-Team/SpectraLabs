-- params: uuid, uuid, uuid, bigint, bigint, double precision, double precision
-- Record a step equity snapshot. equity/cash NUMERIC (D-036): float8 params cast to numeric;
-- returned cast back to float8.
WITH ins AS (
    INSERT INTO equity_snapshots (workspace_id, strategy_id, run_id, step, ts_ns, equity, cash, created_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, now())
    RETURNING id, workspace_id, strategy_id, run_id, step, ts_ns, equity, cash, created_at
)
SELECT id, workspace_id, strategy_id, run_id, step, ts_ns,
       equity::float8 AS equity, cash::float8 AS cash, created_at
  FROM ins;
