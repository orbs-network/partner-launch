ALTER TABLE portal_setup_requests
  ADD COLUMN IF NOT EXISTS dex_registration_proof jsonb
  CHECK (dex_registration_proof IS NULL OR
         (product = 'perps' AND jsonb_typeof(dex_registration_proof) = 'object'));
