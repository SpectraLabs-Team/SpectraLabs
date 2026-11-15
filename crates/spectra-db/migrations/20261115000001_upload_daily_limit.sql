-- M29: uploads per workspace per day are limited (upload_insert counts the last 24 hours).
CREATE INDEX uploads_workspace_created ON uploads (workspace_id, created_at);
