BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE portal_setup_requests RENAME TO setup_requests;
ALTER TABLE portal_perps_verified_deposits RENAME TO perps_verified_deposits;
ALTER TABLE portal_spot_deposits RENAME TO spot_deposits;

-- These relations exist only on installations that used the corresponding migrations.
ALTER TABLE IF EXISTS portal_dex_changes RENAME TO dex_changes;
ALTER TABLE IF EXISTS portal_perps_legacy_payments RENAME TO perps_legacy_payments;
ALTER VIEW IF EXISTS portal_partner_payments RENAME TO partner_payments;

DROP TABLE IF EXISTS portal_google_admin_sessions;
COMMIT;
