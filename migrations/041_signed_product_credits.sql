BEGIN;
SET LOCAL lock_timeout = '5s';

-- Keep the original ledger as a snapshot and prevent old servers from granting unsigned credits.
ALTER TABLE manual_payment_credits RENAME TO legacy_manual_payment_credits;

CREATE TABLE admin_credit_grants (
  id uuid PRIMARY KEY,
  product text NOT NULL CHECK (product IN ('spot','perps')),
  amount_usdc numeric NOT NULL CHECK (amount_usdc > 0),
  granted_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  signer text,
  signed_message text,
  signature text,
  CHECK (num_nonnulls(signer, signed_message, signature) IN (0,3))
);

ALTER TABLE spot_deposits
  ADD COLUMN credit_grant_id uuid REFERENCES admin_credit_grants(id),
  ALTER COLUMN recipient DROP NOT NULL,
  ALTER COLUMN first_block DROP NOT NULL,
  DROP CONSTRAINT spot_deposits_check,
  DROP CONSTRAINT portal_partner_payments_check2,
  ADD CHECK (request_id IS NULL OR verified_at IS NOT NULL OR credit_grant_id IS NOT NULL),
  ADD CHECK (CASE WHEN credit_grant_id IS NOT NULL THEN
    partner_id IS NULL AND requested_partner_id IS NULL AND tx_hash IS NULL AND log_index IS NULL
    AND verified_at IS NULL AND transaction_details IS NULL AND recipient IS NULL AND first_block IS NULL
    AND attempt_tag IS NULL AND wallet_prompt_id IS NULL
  ELSE recipient IS NOT NULL AND first_block IS NOT NULL AND
    (partner_id IS NOT NULL OR (requested_partner_id IS NOT NULL AND attempt_tag IS NOT NULL AND verified_at IS NULL)) END);
CREATE UNIQUE INDEX spot_credit_per_wallet ON spot_deposits(owner_wallet, chain_id) WHERE credit_grant_id IS NOT NULL;

ALTER TABLE perps_deposits
  ADD COLUMN credit_grant_id uuid REFERENCES admin_credit_grants(id),
  ADD COLUMN request_id uuid UNIQUE REFERENCES workspaces(id),
  ALTER COLUMN verified_at DROP NOT NULL,
  ADD CHECK (CASE WHEN credit_grant_id IS NOT NULL THEN
    transaction_hash IS NULL AND transaction_details IS NULL AND verified_at IS NULL
  ELSE verified_at IS NOT NULL AND request_id IS NULL END);
DROP INDEX portal_perps_verified_history;
CREATE UNIQUE INDEX portal_perps_verified_history ON perps_deposits(chain_id, owner_wallet)
  WHERE transaction_hash IS NULL AND credit_grant_id IS NULL;
CREATE UNIQUE INDEX perps_credit_per_wallet ON perps_deposits(owner_wallet, chain_id) WHERE credit_grant_id IS NOT NULL;

-- Preserve the IDs used by in-flight signed setups and the claims of already submitted setups.
INSERT INTO admin_credit_grants (id, product, amount_usdc, granted_by, created_at)
  SELECT id, product, amount_usdc, granted_by, created_at FROM legacy_manual_payment_credits;
INSERT INTO spot_deposits (id, credit_grant_id, owner_wallet, chain_id, token_address, amount_raw, created_at, request_id)
  SELECT id, id, owner_wallet, chain_id, '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    (amount_usdc * 1000000)::bigint, created_at, request_id FROM legacy_manual_payment_credits WHERE product='spot';
INSERT INTO perps_deposits (id, credit_grant_id, owner_wallet, chain_id, verified_at, request_id)
  SELECT id, id, owner_wallet, chain_id, NULL, request_id FROM legacy_manual_payment_credits WHERE product='perps';
COMMIT;
