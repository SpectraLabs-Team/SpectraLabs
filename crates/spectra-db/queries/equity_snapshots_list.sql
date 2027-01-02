-- params: uuid, uuid, integer
-- List historical equity snapshots for charting. equity/cash NUMERIC -> float8 (D-036).
SELECT step, ts_ns, equity::float8 AS equity, cash::float8 AS cash, created_at
  FROM equity_snapshots
 WHERE workspace_id = $1
   AND (($2::uuid IS NULL AND strategy_id IS NULL) OR strategy_id = $2::uuid)
 ORDER BY ts_ns ASC
 LIMIT $3;
