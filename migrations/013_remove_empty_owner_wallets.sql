-- Keep actual additional owners; omit only empty arrays from setup details.
UPDATE portal_setup_requests
SET details = details - 'ownerWallets'
WHERE details->'ownerWallets' = '[]'::jsonb;
