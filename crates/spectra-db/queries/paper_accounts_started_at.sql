-- params: uuid
-- Every paper strategy account in the workspace, with when its current account started.
-- Workspace-level balance rows (e.g. a Risk Center balance) have a NULL strategy_id and
-- are not paper strategy accounts, so they are excluded (D-023).
SELECT strategy_id, started_at
  FROM portfolio_balances
 WHERE workspace_id = $1
   AND strategy_id IS NOT NULL
 ORDER BY strategy_id;
