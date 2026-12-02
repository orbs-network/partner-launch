-- Keep active Perps workspace lookups efficient when checking the owner lock.
CREATE INDEX IF NOT EXISTS portal_perps_active_owner_idx
  ON portal_setup_requests (lower(owner_wallet))
  WHERE product = 'perps' AND status <> 'cancelled';
