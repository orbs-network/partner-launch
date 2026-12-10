BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE spot_deposits
  DROP CONSTRAINT portal_partner_payments_amount_raw_check,
  ADD CONSTRAINT spot_deposits_amount_raw_check
    CHECK (amount_raw IN (100000, 1000000, 100000000));
COMMIT;
