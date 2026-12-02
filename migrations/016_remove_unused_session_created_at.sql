-- Session authentication and expiry do not use the creation timestamp.
-- DROP without CASCADE so an unexpected database dependency blocks the change.
ALTER TABLE public.portal_sessions DROP COLUMN IF EXISTS created_at;
