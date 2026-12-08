-- Existing tenants keep dashboard access. New registrations explicitly start incomplete.
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

UPDATE public.tenants
SET onboarding_completed = true
WHERE onboarding_completed IS NULL;

CREATE INDEX IF NOT EXISTS tenants_onboarding_incomplete_idx
  ON public.tenants (id) WHERE onboarding_completed = false;
