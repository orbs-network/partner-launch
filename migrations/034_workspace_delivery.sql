CREATE TABLE workspace_notifications (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'sending', 'delivered')),
  attempts integer NOT NULL DEFAULT 0,
  started_at timestamptz
);
