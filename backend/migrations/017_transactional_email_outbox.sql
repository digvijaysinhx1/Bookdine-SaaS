ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS email_confirmation boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.email_deliveries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL UNIQUE,
  recipient text NOT NULL,
  template text NOT NULL CHECK (template IN (
    'reservation.confirmed', 'reservation.updated', 'reservation.cancelled',
    'restaurant.reservation.created', 'restaurant.reservation.updated', 'restaurant.reservation.cancelled'
  )),
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  leased_until timestamptz,
  provider_message_id text,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS email_deliveries_pending_idx
  ON public.email_deliveries (next_attempt_at, created_at)
  WHERE status IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS email_deliveries_tenant_created_idx
  ON public.email_deliveries (tenant_id, created_at DESC);

ALTER TABLE public.email_deliveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_deliveries_deny_client_access ON public.email_deliveries;
CREATE POLICY email_deliveries_deny_client_access ON public.email_deliveries
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.email_deliveries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.email_deliveries TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.email_deliveries_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.claim_email_deliveries(p_batch_size integer DEFAULT 10, p_max_attempts integer DEFAULT 8)
RETURNS SETOF public.email_deliveries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.email_deliveries
  SET status = 'failed', leased_until = NULL, last_error_code = 'EMAIL_RETRY_EXHAUSTED'
  WHERE status = 'processing' AND leased_until <= now() AND attempts >= p_max_attempts;

  RETURN QUERY
  WITH candidates AS (
    SELECT id
    FROM public.email_deliveries
    WHERE attempts < p_max_attempts
      AND ((status = 'pending' AND next_attempt_at <= now())
        OR (status = 'processing' AND leased_until <= now()))
    ORDER BY next_attempt_at, created_at
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(p_batch_size, 1), 50)
  )
  UPDATE public.email_deliveries AS delivery
  SET status = 'processing', attempts = delivery.attempts + 1,
      leased_until = now() + interval '2 minutes'
  FROM candidates
  WHERE delivery.id = candidates.id
  RETURNING delivery.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_email_deliveries(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_deliveries(integer, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
