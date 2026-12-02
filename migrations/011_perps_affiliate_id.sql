-- Perps is moving to the shared global lane. Remove legacy Perps requests before applying.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM portal_setup_requests WHERE product = 'perps') THEN
    RAISE EXCEPTION 'Remove existing Perps workspaces before enabling affiliate IDs';
  END IF;
END $$;
ALTER TABLE portal_setup_requests ADD COLUMN IF NOT EXISTS affiliate_id text;
ALTER TABLE portal_setup_requests ALTER COLUMN partner_id DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS portal_perps_affiliate_id_unique
  ON portal_setup_requests (lower(affiliate_id)) WHERE product = 'perps' AND affiliate_id IS NOT NULL;
COMMIT;
