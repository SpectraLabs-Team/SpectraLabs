-- D-021: enterprise_approvals used `id` (e.g. REQ-1001) as a global primary key, so a
-- second workspace's REQ-1001 collided with the first and the insert error was silently
-- discarded, leaving that workspace's approval unpersisted. The request id is only unique
-- per workspace, so make the primary key composite (workspace_id, id). All update/read
-- paths already filter by (workspace_id, id), so this is consistent with existing queries.
ALTER TABLE enterprise_approvals DROP CONSTRAINT enterprise_approvals_pkey;
ALTER TABLE enterprise_approvals ADD CONSTRAINT enterprise_approvals_pkey PRIMARY KEY (workspace_id, id);
