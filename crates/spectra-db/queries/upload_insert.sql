-- params: uuid, text, bigint, text, uuid, bigint, integer, bigint
-- Record an uploaded file whose bytes are already in the artifact store, re-checking the quota
-- and the daily upload limit under a lock on the workspace row (as artifact_record does), so
-- concurrent uploads cannot both slip under either limit.
-- One row: the new upload's id and expiry, or NULLs and the limit that refused it
-- ('daily_uploads': $8 uploads in the last 24 hours already; 'storage_bytes': over the quota
-- and the workspace does not already hold these bytes). No row when the workspace is gone.
-- $1 workspace, $2 sha256, $3 size, $4 file name, $5 created by (nullable), $6 default quota,
-- $7 seconds until an un-ingested upload expires, $8 uploads allowed per 24 hours.
WITH ws AS (
    SELECT COALESCE(q.artifact_quota_bytes, $6)::bigint AS quota
      FROM workspaces w LEFT JOIN workspace_quotas q ON q.workspace_id = w.id
     WHERE w.id = $1 FOR NO KEY UPDATE OF w
), used AS (
    SELECT COALESCE(sum(size_bytes), 0)::bigint AS bytes FROM workspace_storage WHERE workspace_id = $1
), dup AS (
    SELECT EXISTS (SELECT 1 FROM workspace_storage WHERE workspace_id = $1 AND sha256 = $2) AS present
), recent AS (
    SELECT count(*) AS n FROM uploads WHERE workspace_id = $1 AND created_at > now() - interval '24 hours'
), verdict AS (
    SELECT CASE
             WHEN recent.n >= $8 THEN 'daily_uploads'
             WHEN NOT dup.present AND used.bytes + $3 > ws.quota THEN 'storage_bytes'
           END AS refused
      FROM ws, used, dup, recent
), ins AS (
    INSERT INTO uploads (workspace_id, sha256, size_bytes, filename, created_by, expires_at)
    SELECT $1, $2, $3, left($4, 255), $5, now() + make_interval(secs => $7)
      FROM verdict
     WHERE verdict.refused IS NULL
    RETURNING id, expires_at
)
SELECT ins.id, ins.expires_at, verdict.refused FROM verdict LEFT JOIN ins ON true
