BEGIN;
SET LOCAL lock_timeout = '5s';

-- Some installations renamed the workspace table before applying migration 025.
ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS dex_registration_proof jsonb
  CHECK (dex_registration_proof IS NULL OR
         (product = 'perps' AND jsonb_typeof(dex_registration_proof) = 'object'));

COMMIT;
