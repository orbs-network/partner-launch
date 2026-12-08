CREATE TABLE IF NOT EXISTS portal_google_admin_sessions (
  token_hash text PRIMARY KEY,
  google_subject text NOT NULL,
  email text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS portal_google_admin_sessions_expiry ON portal_google_admin_sessions (expires_at);
