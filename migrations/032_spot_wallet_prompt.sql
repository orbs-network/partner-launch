-- NULL preserves historical reservations whose wallets may already have been prompted.
-- New two-stage reservations use the nil UUID until a single wallet prompt claims them.
ALTER TABLE spot_deposits ADD COLUMN wallet_prompt_id uuid;
