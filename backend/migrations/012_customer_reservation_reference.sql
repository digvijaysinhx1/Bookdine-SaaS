ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS customer_reference uuid;

UPDATE public.reservations
SET customer_reference = gen_random_uuid()
WHERE customer_reference IS NULL;

ALTER TABLE public.reservations
  ALTER COLUMN customer_reference SET DEFAULT gen_random_uuid(),
  ALTER COLUMN customer_reference SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS reservations_customer_reference_uidx
  ON public.reservations (customer_reference);
