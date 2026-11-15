ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS booking_enabled boolean NOT NULL DEFAULT true;
