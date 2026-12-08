BEGIN;
ALTER TABLE portal_partner_payments RENAME TO portal_spot_deposits;

-- Preserve any historical Perps fee rows with their original semantics and request links.
-- They are not evidence of a Perps collateral deposit.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM portal_spot_deposits WHERE product = 'perps') THEN
    CREATE TABLE portal_perps_legacy_payments (LIKE portal_spot_deposits INCLUDING ALL);
    ALTER TABLE portal_perps_legacy_payments
      ADD FOREIGN KEY (request_id) REFERENCES portal_setup_requests(id),
      ADD CHECK (product = 'perps');
    WITH moved AS (DELETE FROM portal_spot_deposits WHERE product = 'perps' RETURNING *)
      INSERT INTO portal_perps_legacy_payments SELECT * FROM moved;
  END IF;
END $$;

ALTER TABLE portal_spot_deposits
  ALTER COLUMN product SET DEFAULT 'spot',
  ADD CHECK (product = 'spot'),
  ADD COLUMN attempt_tag text CHECK (attempt_tag ~ '^0x[0-9a-f]{64}$');
CREATE UNIQUE INDEX portal_spot_deposit_partner ON portal_spot_deposits(partner_id);
DROP INDEX portal_payment_partner;

-- Older Spot servers can finish in-flight requests during a rolling deployment.
CREATE VIEW portal_partner_payments AS SELECT * FROM portal_spot_deposits;
COMMIT;
