-- Extend the existing payment ledger for provider backed checkout. Keep the legacy
-- amount column and references available for records written by earlier releases.
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount >= 0),
  currency varchar(3) NOT NULL DEFAULT 'INR',
  provider varchar(40) NOT NULL,
  provider_payment_id text,
  status varchar(20) NOT NULL,
  payment_type varchar(30) NOT NULL CHECK (payment_type IN ('subscription','upgrade','renewal')),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS amount_minor bigint,
  ADD COLUMN IF NOT EXISTS provider_order_id text,
  ADD COLUMN IF NOT EXISTS provider_subscription_id text,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS billing_interval text,
  ADD COLUMN IF NOT EXISTS plan_id bigint REFERENCES public.plans(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS checkout_request_id uuid,
  ADD COLUMN IF NOT EXISTS initiated_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
UPDATE public.payments SET amount_minor = round(amount * 100)::bigint WHERE amount_minor IS NULL;
UPDATE public.payments SET status = 'captured' WHERE status = 'paid';
ALTER TABLE public.payments ALTER COLUMN amount_minor SET NOT NULL;
ALTER TABLE public.payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('created','pending','authorized','captured','failed','refunded'));
ALTER TABLE public.payments ADD CONSTRAINT payments_amount_minor_check CHECK (amount_minor >= 0);
ALTER TABLE public.payments ADD CONSTRAINT payments_billing_interval_check
  CHECK (billing_interval IS NULL OR billing_interval IN ('monthly','yearly','custom'));
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_order_unique
  ON public.payments(provider, provider_order_id) WHERE provider_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_payment_unique
  ON public.payments(provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_checkout_request_unique
  ON public.payments(tenant_id, checkout_request_id) WHERE checkout_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_tenant_created_at_idx ON public.payments(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_subscription_created_at_idx ON public.payments(subscription_id, created_at DESC);

-- Provider references are configuration, not hardcoded plan identities.
ALTER TABLE public.plan_pricing ADD COLUMN IF NOT EXISTS provider_price_reference text;

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payments_deny_client_access ON public.payments;
CREATE POLICY payments_deny_client_access ON public.payments
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payments TO service_role;

-- This RPC is called only by the backend service-role client. It atomically records
-- a verified capture, updates the Bookdine subscription and appends audit records.
CREATE OR REPLACE FUNCTION public.complete_razorpay_subscription_payment(p_payment_id uuid, p_provider_payment_id text, p_payment_method text, p_paid_at timestamptz, p_customer_id text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  payment_row public.payments%ROWTYPE;
  subscription_row public.subscriptions%ROWTYPE;
  current_plan_slug text;
  target_plan_slug text;
  now_at timestamptz := COALESCE(p_paid_at, now());
BEGIN
  SELECT * INTO payment_row FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
  IF payment_row.provider <> 'razorpay' OR payment_row.provider_order_id IS NULL THEN
    RAISE EXCEPTION 'Payment provider record is invalid' USING ERRCODE = '23514';
  END IF;
  IF payment_row.status = 'captured' AND payment_row.provider_payment_id = p_provider_payment_id THEN
    SELECT * INTO subscription_row FROM public.subscriptions WHERE id = payment_row.subscription_id;
    RETURN jsonb_build_object('already_processed', true, 'payment', to_jsonb(payment_row), 'subscription', to_jsonb(subscription_row));
  END IF;
  IF payment_row.status NOT IN ('created','pending','authorized') THEN
    RAISE EXCEPTION 'Payment is not eligible for capture' USING ERRCODE = '23514';
  END IF;
  IF payment_row.plan_id IS NULL OR payment_row.billing_interval NOT IN ('monthly','yearly') THEN
    RAISE EXCEPTION 'Checkout plan selection is invalid' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO subscription_row FROM public.subscriptions
    WHERE id = payment_row.subscription_id AND tenant_id = payment_row.tenant_id FOR UPDATE;
  IF NOT FOUND OR subscription_row.status NOT IN ('trialing','active','past_due','suspended') THEN
    RAISE EXCEPTION 'Subscription is no longer eligible for checkout' USING ERRCODE = '23514';
  END IF;
  SELECT slug INTO target_plan_slug FROM public.plans WHERE id = payment_row.plan_id AND is_active = true;
  IF target_plan_slug IS NULL OR target_plan_slug = 'enterprise' THEN
    RAISE EXCEPTION 'Selected plan is not available for self-service checkout' USING ERRCODE = '23514';
  END IF;
  SELECT slug INTO current_plan_slug FROM public.plans WHERE id = subscription_row.plan_id;
  UPDATE public.payments SET
    provider_payment_id = p_provider_payment_id,
    status = 'captured',
    payment_method = p_payment_method,
    paid_at = now_at,
    updated_at = now_at
  WHERE id = payment_row.id RETURNING * INTO payment_row;
  UPDATE public.subscriptions SET
    plan_id = payment_row.plan_id,
    status = 'active',
    billing_interval = payment_row.billing_interval,
    provider = 'razorpay',
    provider_customer_reference = COALESCE(NULLIF(p_customer_id, ''), provider_customer_reference),
    start_date = now_at,
    start_at = now_at,
    current_period_start = now_at,
    current_period_end = CASE payment_row.billing_interval
      WHEN 'monthly' THEN now_at + interval '1 month'
      WHEN 'yearly' THEN now_at + interval '1 year'
    END,
    cancel_at_period_end = false,
    cancelled_at = NULL,
    agreed_price_amount_minor = payment_row.amount_minor,
    agreed_price_currency = payment_row.currency,
    updated_at = now_at
  WHERE id = subscription_row.id RETURNING * INTO subscription_row;

  INSERT INTO public.audit_logs (tenant_id, user_id, actor_type, action, event_action, entity_type,
    entity_id_uuid, resource_type, resource_id, old_values, new_values, before_data, after_data, metadata)
  VALUES
    (payment_row.tenant_id, payment_row.initiated_by_user_id, 'restaurant_user', 'UPDATE',
      'billing.payment.verified', 'payment', payment_row.id, 'payment', payment_row.id::text,
      NULL, jsonb_build_object('status', payment_row.status, 'provider', payment_row.provider,
        'provider_order_id', payment_row.provider_order_id, 'provider_payment_id', p_provider_payment_id,
        'amount_minor', payment_row.amount_minor, 'currency', payment_row.currency),
      NULL, jsonb_build_object('status', payment_row.status, 'provider_order_id', payment_row.provider_order_id,
        'provider_payment_id', p_provider_payment_id), jsonb_build_object('subscription_id', subscription_row.id)),
    (payment_row.tenant_id, payment_row.initiated_by_user_id, 'restaurant_user', 'UPDATE',
      'subscription.activated_after_payment', 'subscription', subscription_row.id, 'tenant_subscription', subscription_row.id::text,
      jsonb_build_object('plan_slug', current_plan_slug, 'status', 'active'),
      jsonb_build_object('plan_slug', target_plan_slug, 'status', subscription_row.status,
        'billing_interval', subscription_row.billing_interval),
      jsonb_build_object('plan_slug', current_plan_slug),
      jsonb_build_object('plan_slug', target_plan_slug, 'status', subscription_row.status),
      jsonb_build_object('payment_id', payment_row.id, 'provider_order_id', payment_row.provider_order_id));

  RETURN jsonb_build_object('already_processed', false, 'payment', to_jsonb(payment_row), 'subscription', to_jsonb(subscription_row));
END;
$$;
REVOKE ALL ON FUNCTION public.complete_razorpay_subscription_payment(uuid, text, text, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_razorpay_subscription_payment(uuid, text, text, timestamptz, text) TO service_role;
