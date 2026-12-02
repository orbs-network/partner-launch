-- A deposit may only be used to submit one Perps setup.
CREATE UNIQUE INDEX IF NOT EXISTS portal_perps_deposit_tx_unique
ON portal_setup_requests (lower(details->>'depositTxHash'))
WHERE product = 'perps' AND details ? 'depositTxHash';
