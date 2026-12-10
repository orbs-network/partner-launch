BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE manual_payment_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product text NOT NULL CHECK (product IN ('perps', 'spot')),
  owner_wallet text NOT NULL CHECK (owner_wallet ~ '^0x[0-9a-f]{40}$' AND owner_wallet <> '0x0000000000000000000000000000000000000000'),
  chain_id integer NOT NULL,
  amount_usdc numeric NOT NULL CHECK (amount_usdc > 0),
  granted_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid UNIQUE REFERENCES workspaces(id),
  UNIQUE (product, owner_wallet, chain_id)
);

ALTER TABLE workspaces DROP CONSTRAINT portal_setup_requests_verified_funding_check,
  ADD CONSTRAINT workspaces_verified_funding_check CHECK (verified_funding IN ('deposit', 'balance', 'manual_credit'));

COMMIT;
