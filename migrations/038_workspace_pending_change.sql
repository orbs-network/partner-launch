BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE workspaces ADD COLUMN pending_change jsonb;
COMMIT;
