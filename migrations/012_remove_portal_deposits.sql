-- Apply after deploying the version that no longer stores deposit details.
-- Keep non-empty payment history until the external deposit service can receive it.
BEGIN;
DO $$
BEGIN
  IF to_regclass('portal_partner_payments') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM portal_partner_payments) THEN
      RAISE EXCEPTION 'Payment records exist; migrate them to the deposit server before dropping the table';
    END IF;
    DROP TABLE portal_partner_payments;
  END IF;
END $$;
UPDATE portal_setup_requests SET details = details - 'deposit' WHERE details ? 'deposit';
COMMIT;
