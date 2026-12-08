-- A new restaurant's Starter row is a pre-payment subscription context. Keep it
-- non-active until the existing Razorpay verification RPC confirms payment.
CREATE OR REPLACE FUNCTION public.assign_default_tenant_subscription()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  starter_plan_id bigint;
  initial_status text;
BEGIN
  SELECT id INTO starter_plan_id FROM public.plans WHERE slug = 'starter' AND is_active = true;
  IF starter_plan_id IS NULL THEN RAISE EXCEPTION 'Active Starter plan is required for tenant creation'; END IF;
  initial_status := CASE WHEN NEW.onboarding_completed = false THEN 'trialing' ELSE 'active' END;
  INSERT INTO public.subscriptions (tenant_id, plan_id, status, billing_interval, start_at, current_period_start)
  VALUES (NEW.id, starter_plan_id, initial_status, 'monthly', COALESCE(NEW.created_at, now()), COALESCE(NEW.created_at, now()));
  RETURN NEW;
END;
$$;
