BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE admin_credit_grants, spot_deposits, perps_deposits IN ACCESS EXCLUSIVE MODE;

-- Keep the credit ID, wallet, and any existing workspace claim in place.
DO $$
DECLARE
  ledger text;
BEGIN
  FOREACH ledger IN ARRAY ARRAY['spot_deposits', 'perps_deposits'] LOOP
    EXECUTE format('ALTER TABLE %I
      ADD COLUMN credit_amount_usdc numeric,
      ADD COLUMN credit_granted_at timestamptz,
      ADD COLUMN credit_granted_by text,
      ADD COLUMN credit_signer text,
      ADD COLUMN credit_signed_message text,
      ADD COLUMN credit_signature text', ledger);

    EXECUTE format('UPDATE %I d SET
      credit_amount_usdc = g.amount_usdc, credit_granted_at = g.created_at, credit_granted_by = g.granted_by,
      credit_signer = g.signer, credit_signed_message = g.signed_message, credit_signature = g.signature
      FROM admin_credit_grants g WHERE d.credit_grant_id = g.id AND g.product = $1', ledger)
      USING split_part(ledger, '_', 1);

    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I,
      ADD CHECK (CASE WHEN credit_grant_id IS NULL THEN
        num_nonnulls(credit_amount_usdc, credit_granted_at, credit_granted_by,
                     credit_signer, credit_signed_message, credit_signature) = 0
      ELSE credit_amount_usdc IS NOT NULL AND credit_amount_usdc > 0
        AND credit_granted_at IS NOT NULL AND credit_granted_by IS NOT NULL
        AND num_nonnulls(credit_signer, credit_signed_message, credit_signature) IN (0, 3) END)',
      ledger, ledger || '_credit_grant_id_fkey');
    EXECUTE format('CREATE INDEX ON %I (credit_grant_id) WHERE credit_grant_id IS NOT NULL', ledger);
  END LOOP;
END $$;

-- Older servers accepted signed batches even when every wallet already had a credit.
-- Preserve those historical proofs separately because they have no matching deposit.
DELETE FROM admin_credit_grants g
WHERE EXISTS (SELECT 1 FROM spot_deposits WHERE credit_grant_id = g.id)
   OR EXISTS (SELECT 1 FROM perps_deposits WHERE credit_grant_id = g.id);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM admin_credit_grants) THEN
    ALTER TABLE admin_credit_grants RENAME TO legacy_grants_without_deposits;
  ELSE
    DROP TABLE admin_credit_grants;
  END IF;
END $$;
COMMIT;
