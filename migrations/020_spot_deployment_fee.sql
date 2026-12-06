BEGIN;
CREATE TABLE IF NOT EXISTS portal_partner_payments (
  id uuid PRIMARY KEY,
  product text NOT NULL CHECK (product IN ('spot', 'perps')),
  partner_id text NOT NULL,
  owner_wallet text NOT NULL,
  recipient text NOT NULL,
  chain_id integer NOT NULL CHECK (chain_id = 42161),
  token_address text NOT NULL,
  amount_raw bigint NOT NULL CHECK (amount_raw IN (100000, 100000000)),
  first_block bigint NOT NULL,
  tx_hash text,
  log_index integer,
  verified_at timestamptz,
  request_id uuid UNIQUE REFERENCES portal_setup_requests(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((verified_at IS NULL) = (log_index IS NULL)),
  CHECK (verified_at IS NULL OR tx_hash IS NOT NULL),
  CHECK (request_id IS NULL OR verified_at IS NOT NULL),
  UNIQUE (chain_id, tx_hash, log_index)
);
CREATE UNIQUE INDEX IF NOT EXISTS portal_payment_partner ON portal_partner_payments(product, partner_id);

-- Preserve historical 100 USDC records while allowing new 0.1 USDC fees.
ALTER TABLE portal_partner_payments DROP CONSTRAINT IF EXISTS portal_partner_payments_amount_raw_check;
ALTER TABLE portal_partner_payments ADD CONSTRAINT portal_partner_payments_amount_raw_check CHECK (amount_raw IN (100000, 100000000));
COMMIT;
