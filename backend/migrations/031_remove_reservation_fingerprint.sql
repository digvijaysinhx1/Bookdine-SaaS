-- Remove the obsolete duplicate-payload fingerprint feature.
-- Both statements are safe when migration 025 was never applied.
DROP INDEX IF EXISTS public.reservations_unique_active_payload;

ALTER TABLE public.reservations
  DROP COLUMN IF EXISTS request_fingerprint;
