BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE workspaces
  ADD COLUMN notification_state text CHECK (notification_state IN ('queued', 'sending', 'delivered')),
  ADD COLUMN notification_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN notification_started_at timestamptz;

-- Install directly on older databases, or preserve every attempt recorded by migration 034.
DO $$
BEGIN
  IF to_regclass('workspace_notifications') IS NOT NULL THEN
    LOCK TABLE workspace_notifications IN ACCESS EXCLUSIVE MODE;
    UPDATE workspaces w
       SET notification_state = n.state, notification_attempts = n.attempts,
           notification_started_at = n.started_at
      FROM workspace_notifications n WHERE n.workspace_id = w.id;
    DROP TABLE workspace_notifications;
  END IF;
END $$;
COMMIT;
