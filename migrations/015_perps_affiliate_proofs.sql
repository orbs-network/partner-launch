-- An affiliate signature may authorize one setup attempt, including exact retries.
CREATE TABLE IF NOT EXISTS portal_perps_affiliate_proofs (
  proof_hash text PRIMARY KEY,
  scope_hash text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS portal_perps_affiliate_proofs_expiry_idx ON portal_perps_affiliate_proofs (expires_at);
