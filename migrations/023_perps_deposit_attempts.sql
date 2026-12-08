-- A pending wallet prompt or broadcast is recoverable, but never proves payment.
CREATE TABLE IF NOT EXISTS portal_perps_deposit_attempts (
  scope uuid NOT NULL,
  chain_id bigint NOT NULL,
  owner_wallet text NOT NULL,
  transaction_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, chain_id, owner_wallet)
);
CREATE INDEX IF NOT EXISTS portal_perps_attempt_transaction
  ON portal_perps_deposit_attempts (chain_id, owner_wallet, transaction_hash)
  WHERE transaction_hash IS NOT NULL;
