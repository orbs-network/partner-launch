-- Apply only after deploying code that no longer writes portal_request_owners.
-- Keep every associated address in the primary owner or details before dropping.
BEGIN;
LOCK TABLE portal_setup_requests IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE portal_request_owners IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM portal_request_owners o
    JOIN portal_setup_requests r ON r.id = o.request_id
    WHERE lower(o.wallet_address) IS DISTINCT FROM lower(r.owner_wallet)
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(r.details->'ownerWallets') = 'array'
            THEN r.details->'ownerWallets' ELSE '[]'::jsonb END
        ) AS wallet(address)
        WHERE lower(wallet.address) = lower(o.wallet_address)
      )
  ) THEN
    RAISE EXCEPTION 'Owner links contain addresses not preserved in setup details';
  END IF;
END $$;
DROP TABLE portal_request_owners;
COMMIT;
