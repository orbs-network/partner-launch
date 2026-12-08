ALTER TABLE portal_perps_verified_deposits
  ADD COLUMN IF NOT EXISTS id uuid PRIMARY KEY DEFAULT gen_random_uuid();
