-- Extend the existing plans and subscriptions model. The Supabase CLI is not
-- installed in this workspace, so this uses the repository's numbered migration convention.

-- Keep legacy plan fields for compatibility. New application behavior reads
-- normalized pricing and entitlement records below.
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0;

UPDATE public.plans SET name = 'Starter', slug = 'starter', display_order = 1 WHERE lower(name) = 'basic';
UPDATE public.plans SET name = 'Growth', slug = 'growth', display_order = 2 WHERE lower(name) = 'professional';
UPDATE public.plans SET name = 'Enterprise', slug = 'enterprise', display_order = 3 WHERE lower(name) = 'enterprise';
UPDATE public.plans SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')) WHERE slug IS NULL;
UPDATE public.plans SET is_active = (status = 'active') WHERE is_active IS DISTINCT FROM (status = 'active');
ALTER TABLE public.plans ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS plans_slug_unique_idx ON public.plans (slug);
ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_slug_format_check;
ALTER TABLE public.plans ADD CONSTRAINT plans_slug_format_check CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');

CREATE TABLE IF NOT EXISTS public.plan_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id bigint NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  billing_interval text NOT NULL CHECK (billing_interval IN ('monthly', 'yearly', 'custom')),
  amount_minor bigint CHECK (amount_minor IS NULL OR amount_minor >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  is_custom boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_pricing_amount_type_check CHECK ((is_custom AND amount_minor IS NULL) OR (NOT is_custom AND amount_minor IS NOT NULL)),
  CONSTRAINT plan_pricing_plan_interval_key UNIQUE (plan_id, billing_interval)
);
COMMENT ON COLUMN public.plan_pricing.amount_minor IS 'Price in the minor unit of currency (paise for INR).';

CREATE TABLE IF NOT EXISTS public.entitlement_definitions (
  entitlement_key text PRIMARY KEY,
  value_type text NOT NULL CHECK (value_type IN ('boolean', 'integer', 'string')),
  default_value jsonb NOT NULL,
  description text NOT NULL DEFAULT '',
  is_security_sensitive boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entitlement_default_type_check CHECK (
    (value_type = 'boolean' AND jsonb_typeof(default_value) = 'boolean') OR
    (value_type = 'integer' AND jsonb_typeof(default_value) = 'number' AND default_value::text ~ '^-?[0-9]+$') OR
    (value_type = 'string' AND jsonb_typeof(default_value) = 'string')
  )
);

CREATE TABLE IF NOT EXISTS public.plan_entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id bigint NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  entitlement_key text NOT NULL REFERENCES public.entitlement_definitions(entitlement_key) ON UPDATE CASCADE,
  value jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_entitlements_plan_key UNIQUE (plan_id, entitlement_key)
);

-- Add the broader product state model to the existing subscriptions table.
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS billing_interval text,
  ADD COLUMN IF NOT EXISTS start_at timestamptz,
  ADD COLUMN IF NOT EXISTS current_period_start timestamptz,
  ADD COLUMN IF NOT EXISTS current_period_end timestamptz,
  ADD COLUMN IF NOT EXISTS trial_start timestamptz,
  ADD COLUMN IF NOT EXISTS trial_end timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS provider_customer_reference text,
  ADD COLUMN IF NOT EXISTS agreed_price_amount_minor bigint,
  ADD COLUMN IF NOT EXISTS agreed_price_currency text;
COMMENT ON COLUMN public.subscriptions.agreed_price_amount_minor IS 'Negotiated Enterprise price in the minor unit of its currency.';
ALTER TABLE public.subscriptions ALTER COLUMN start_date SET DEFAULT now();

UPDATE public.subscriptions s SET
  billing_interval = COALESCE(s.billing_interval, p.billing_cycle, 'monthly'),
  start_at = COALESCE(s.start_at, s.start_date, s.created_at, now()),
  current_period_start = COALESCE(s.current_period_start, s.start_date),
  current_period_end = COALESCE(s.current_period_end, s.end_date)
FROM public.plans p WHERE p.id = s.plan_id;
UPDATE public.subscriptions SET billing_interval = 'monthly' WHERE billing_interval IS NULL;
UPDATE public.subscriptions SET start_at = COALESCE(start_at, start_date, created_at, now()) WHERE start_at IS NULL;
ALTER TABLE public.subscriptions ALTER COLUMN billing_interval SET NOT NULL;
ALTER TABLE public.subscriptions ALTER COLUMN start_at SET NOT NULL;
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_status_check CHECK (status IN ('trialing','active','past_due','cancelled','expired','suspended'));
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_billing_interval_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_billing_interval_check CHECK (billing_interval IN ('monthly','yearly','custom'));
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_agreed_price_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_agreed_price_check CHECK (agreed_price_amount_minor IS NULL OR agreed_price_amount_minor >= 0);
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_agreed_currency_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_agreed_currency_check CHECK (agreed_price_currency IS NULL OR agreed_price_currency ~ '^[A-Z]{3}$');
CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_one_current_per_tenant
  ON public.subscriptions (tenant_id) WHERE status IN ('trialing','active','past_due','suspended');
CREATE INDEX IF NOT EXISTS subscriptions_plan_idx ON public.subscriptions (plan_id);
CREATE INDEX IF NOT EXISTS subscriptions_status_period_idx ON public.subscriptions (status, current_period_end);

CREATE TABLE IF NOT EXISTS public.tenant_entitlement_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  entitlement_key text NOT NULL REFERENCES public.entitlement_definitions(entitlement_key) ON UPDATE CASCADE,
  value jsonb NOT NULL,
  created_by_user_id uuid REFERENCES public.platform_admins(id) ON DELETE SET NULL,
  updated_by_user_id uuid REFERENCES public.platform_admins(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_entitlement_overrides_tenant_key UNIQUE (tenant_id, entitlement_key)
);
CREATE INDEX IF NOT EXISTS tenant_entitlement_overrides_lookup_idx ON public.tenant_entitlement_overrides (tenant_id, entitlement_key);

CREATE OR REPLACE FUNCTION public.validate_subscription_entitlement_value()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE expected_type text;
BEGIN
  SELECT value_type INTO expected_type FROM public.entitlement_definitions WHERE entitlement_key = NEW.entitlement_key;
  IF expected_type IS NULL THEN RAISE EXCEPTION 'Unknown entitlement key: %', NEW.entitlement_key USING ERRCODE = '23503'; END IF;
  IF expected_type = 'boolean' AND jsonb_typeof(NEW.value) <> 'boolean' THEN RAISE EXCEPTION 'Entitlement value must be boolean' USING ERRCODE = '23514'; END IF;
  IF expected_type = 'integer' AND (jsonb_typeof(NEW.value) <> 'number' OR NEW.value::text !~ '^[0-9]+$') THEN RAISE EXCEPTION 'Entitlement value must be a non-negative integer' USING ERRCODE = '23514'; END IF;
  IF expected_type = 'string' AND jsonb_typeof(NEW.value) <> 'string' THEN RAISE EXCEPTION 'Entitlement value must be a string' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS plan_entitlements_value_type ON public.plan_entitlements;
CREATE TRIGGER plan_entitlements_value_type BEFORE INSERT OR UPDATE ON public.plan_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.validate_subscription_entitlement_value();
DROP TRIGGER IF EXISTS tenant_entitlement_overrides_value_type ON public.tenant_entitlement_overrides;
CREATE TRIGGER tenant_entitlement_overrides_value_type BEFORE INSERT OR UPDATE ON public.tenant_entitlement_overrides
  FOR EACH ROW EXECUTE FUNCTION public.validate_subscription_entitlement_value();

CREATE OR REPLACE FUNCTION public.set_subscription_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['plans','plan_pricing','entitlement_definitions','plan_entitlements','subscriptions','tenant_entitlement_overrides'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', table_name || '_subscription_updated_at', table_name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_subscription_updated_at()', table_name || '_subscription_updated_at', table_name);
  END LOOP;
END $$;

INSERT INTO public.entitlement_definitions (entitlement_key, value_type, default_value, description, is_security_sensitive) VALUES
  ('max_locations','integer','0','Maximum configured locations',false),('max_tables','integer','0','Maximum restaurant tables',false),('max_staff','integer','0','Maximum staff accounts',false),('max_monthly_reservations','integer','0','Monthly reservation capacity',false),('booking_window_days','integer','30','Customer booking window in days',false),
  ('customer_booking_widget','boolean','false','Customer booking widget access',true),('reservation_management','boolean','false','Reservation management access',true),('table_management','boolean','false','Table management access',true),('availability_engine','boolean','false','Availability engine access',true),('sms_otp','boolean','false','SMS OTP access',true),('email_confirmation','boolean','false','Transactional email confirmations',false),('basic_analytics','boolean','false','Basic analytics access',true),('advanced_analytics','boolean','false','Advanced analytics access',true),('data_export','boolean','false','Data export access',true),('custom_branding','boolean','false','Custom branding access',true),('api_access','boolean','false','API access',true),('multi_location','boolean','false','Multi-location access',true),('dedicated_onboarding','boolean','false','Dedicated onboarding',false),('priority_support','boolean','false','Priority support',false),('custom_integrations','boolean','false','Custom integrations',true),('custom_features','boolean','false','Custom features',true),('support_level','string','"standard"','Support tier label',false)
ON CONFLICT (entitlement_key) DO NOTHING;

-- Retain plan ids so legacy subscriptions continue to reference their plan rows.
INSERT INTO public.plans (name, description, price, billing_cycle, max_tables, max_reservation_per_day, max_staff_users, status, slug, is_active, display_order)
VALUES ('Starter','Self-service plan for small cafés and restaurants.',799,'monthly',15,50,2,'active','starter',true,1)
ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.plans (name, description, price, billing_cycle, max_tables, max_reservation_per_day, max_staff_users, status, slug, is_active, display_order)
VALUES ('Growth','Self-service plan for growing restaurants.',1999,'monthly',50,100,10,'active','growth',true,2)
ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.plans (name, description, price, billing_cycle, max_tables, max_reservation_per_day, max_staff_users, status, slug, is_active, display_order)
VALUES ('Enterprise','Custom capacity and configuration managed by Bookdine.',0,'monthly',1,1,1,'active','enterprise',true,3)
ON CONFLICT (slug) DO NOTHING;

WITH defaults(slug, entitlement_key, value) AS (VALUES
  ('starter','max_locations','1'),('starter','max_tables','15'),('starter','max_staff','2'),('starter','max_monthly_reservations','300'),('starter','booking_window_days','30'),('starter','customer_booking_widget','true'),('starter','reservation_management','true'),('starter','table_management','true'),('starter','availability_engine','true'),('starter','sms_otp','true'),('starter','email_confirmation','true'),('starter','basic_analytics','true'),('starter','advanced_analytics','false'),('starter','data_export','false'),('starter','custom_branding','false'),('starter','api_access','false'),('starter','multi_location','false'),('starter','dedicated_onboarding','false'),('starter','priority_support','false'),('starter','custom_integrations','false'),('starter','custom_features','false'),('starter','support_level','"standard"'),
  ('growth','max_locations','3'),('growth','max_tables','50'),('growth','max_staff','10'),('growth','max_monthly_reservations','1500'),('growth','booking_window_days','30'),('growth','customer_booking_widget','true'),('growth','reservation_management','true'),('growth','table_management','true'),('growth','availability_engine','true'),('growth','sms_otp','true'),('growth','email_confirmation','true'),('growth','basic_analytics','true'),('growth','advanced_analytics','true'),('growth','data_export','true'),('growth','custom_branding','false'),('growth','api_access','false'),('growth','multi_location','true'),('growth','dedicated_onboarding','false'),('growth','priority_support','true'),('growth','custom_integrations','false'),('growth','custom_features','false'),('growth','support_level','"priority"'),
  -- Enterprise capacity is intentionally unconfigured (zero), not unlimited.
  ('enterprise','max_locations','0'),('enterprise','max_tables','0'),('enterprise','max_staff','0'),('enterprise','max_monthly_reservations','0'),('enterprise','booking_window_days','30'),('enterprise','customer_booking_widget','true'),('enterprise','reservation_management','true'),('enterprise','table_management','true'),('enterprise','availability_engine','true'),('enterprise','sms_otp','true'),('enterprise','email_confirmation','true'),('enterprise','basic_analytics','true'),('enterprise','advanced_analytics','true'),('enterprise','data_export','true'),('enterprise','custom_branding','true'),('enterprise','api_access','true'),('enterprise','multi_location','true'),('enterprise','dedicated_onboarding','true'),('enterprise','priority_support','true'),('enterprise','custom_integrations','true'),('enterprise','custom_features','true'),('enterprise','support_level','"dedicated"')
)
INSERT INTO public.plan_entitlements (plan_id, entitlement_key, value)
SELECT p.id, d.entitlement_key, d.value::jsonb FROM defaults d JOIN public.plans p ON p.slug = d.slug
ON CONFLICT (plan_id, entitlement_key) DO NOTHING;

INSERT INTO public.plan_pricing (plan_id, billing_interval, amount_minor, currency, is_custom, is_active)
SELECT p.id, v.billing_interval, v.amount_minor, 'INR', v.is_custom, true
FROM (VALUES ('starter','monthly',79900::bigint,false),('starter','yearly',799000::bigint,false),('growth','monthly',199900::bigint,false),('growth','yearly',1999000::bigint,false),('enterprise','custom',NULL::bigint,true)) v(slug,billing_interval,amount_minor,is_custom)
JOIN public.plans p ON p.slug = v.slug
ON CONFLICT (plan_id, billing_interval) DO NOTHING;

-- Backfill only tenants without a current subscription; retain historical rows.
INSERT INTO public.subscriptions (tenant_id, plan_id, status, billing_interval, start_at, current_period_start)
SELECT t.id, p.id, 'active', 'monthly', COALESCE(t.created_at, now()), COALESCE(t.created_at, now())
FROM public.tenants t CROSS JOIN public.plans p
WHERE p.slug = 'starter' AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.tenant_id = t.id AND s.status IN ('trialing','active','past_due','suspended'));

CREATE OR REPLACE FUNCTION public.assign_default_tenant_subscription()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE starter_plan_id bigint;
BEGIN
  SELECT id INTO starter_plan_id FROM public.plans WHERE slug = 'starter' AND is_active = true;
  IF starter_plan_id IS NULL THEN RAISE EXCEPTION 'Active Starter plan is required for tenant creation'; END IF;
  INSERT INTO public.subscriptions (tenant_id, plan_id, status, billing_interval, start_at, current_period_start)
  VALUES (NEW.id, starter_plan_id, 'active', 'monthly', COALESCE(NEW.created_at, now()), COALESCE(NEW.created_at, now()));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS tenants_default_subscription ON public.tenants;
CREATE TRIGGER tenants_default_subscription AFTER INSERT ON public.tenants FOR EACH ROW EXECUTE FUNCTION public.assign_default_tenant_subscription();

ALTER TABLE public.plan_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entitlement_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_entitlement_overrides ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['plan_pricing','entitlement_definitions','plan_entitlements','subscriptions','tenant_entitlement_overrides'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', table_name || '_deny_client_access', table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)', table_name || '_deny_client_access', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', table_name);
  END LOOP;
END $$;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plans_deny_client_access ON public.plans;
CREATE POLICY plans_deny_client_access ON public.plans FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plans TO service_role;
DO $$
DECLARE plan_sequence text;
BEGIN
  plan_sequence := pg_get_serial_sequence('public.plans', 'id');
  IF plan_sequence IS NOT NULL THEN EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO service_role', plan_sequence); END IF;
END $$;

REVOKE ALL ON FUNCTION public.set_subscription_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_subscription_updated_at() TO service_role;
REVOKE ALL ON FUNCTION public.validate_subscription_entitlement_value() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_subscription_entitlement_value() TO service_role;
REVOKE ALL ON FUNCTION public.assign_default_tenant_subscription() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_default_tenant_subscription() TO service_role;
