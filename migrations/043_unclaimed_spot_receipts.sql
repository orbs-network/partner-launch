BEGIN;
SET LOCAL lock_timeout = '5s';

-- A verified transfer can be recorded before a signed setup claims its Dex ID.
ALTER TABLE spot_deposits DROP CONSTRAINT spot_deposits_check1,
  ADD CONSTRAINT spot_deposit_payment_fields CHECK (CASE WHEN credit_grant_id IS NOT NULL THEN
    partner_id IS NULL AND requested_partner_id IS NULL AND tx_hash IS NULL AND log_index IS NULL
    AND verified_at IS NULL AND transaction_details IS NULL AND recipient IS NULL AND first_block IS NULL
    AND attempt_tag IS NULL AND wallet_prompt_id IS NULL
  ELSE recipient IS NOT NULL AND first_block IS NOT NULL AND
    (partner_id IS NOT NULL OR (requested_partner_id IS NOT NULL AND attempt_tag IS NOT NULL AND request_id IS NULL)) END);
COMMIT;
