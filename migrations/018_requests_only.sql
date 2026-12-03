-- Run once the application verifies browser-held signatures on protected routes.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS public.portal_perps_affiliate_proofs;
DROP TABLE IF EXISTS public.portal_used_proofs;
DROP TABLE IF EXISTS public.portal_sessions;
COMMIT;
