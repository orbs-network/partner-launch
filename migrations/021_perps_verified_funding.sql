-- Actual receipts and portfolio-only evidence remain distinct. A wallet can have
-- multiple deposits on the same network. Legacy payment rows stay intact.
CREATE TABLE IF NOT EXISTS portal_perps_verified_deposits (
  chain_id bigint NOT NULL,
  owner_wallet text NOT NULL,
  transaction_hash text,
  transaction_details jsonb,
  verified_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((transaction_hash IS NULL) = (transaction_details IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS portal_perps_verified_tx
  ON portal_perps_verified_deposits (chain_id, transaction_hash) WHERE transaction_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS portal_perps_verified_history
  ON portal_perps_verified_deposits (chain_id, owner_wallet) WHERE transaction_hash IS NULL;
CREATE INDEX IF NOT EXISTS portal_perps_deposit_wallet
  ON portal_perps_verified_deposits (chain_id, owner_wallet);

ALTER TABLE portal_partner_payments ADD COLUMN IF NOT EXISTS transaction_details jsonb;
ALTER TABLE portal_setup_requests ADD COLUMN IF NOT EXISTS verified_funding text
  CHECK (verified_funding IN ('deposit', 'balance'));
