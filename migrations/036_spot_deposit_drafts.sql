BEGIN;
SET LOCAL lock_timeout = '5s';

-- A draft commits to its requested ID through the on-chain tag. Only a paid
-- draft takes a public partner_id. Existing reservations retain their IDs.
ALTER TABLE spot_deposits
  ADD COLUMN requested_partner_id text,
  ALTER COLUMN partner_id DROP NOT NULL,
  ADD CHECK (partner_id IS NOT NULL OR
    (requested_partner_id IS NOT NULL AND attempt_tag IS NOT NULL AND verified_at IS NULL));
CREATE UNIQUE INDEX spot_deposit_draft_tag ON spot_deposits (attempt_tag)
  WHERE requested_partner_id IS NOT NULL;
COMMIT;
