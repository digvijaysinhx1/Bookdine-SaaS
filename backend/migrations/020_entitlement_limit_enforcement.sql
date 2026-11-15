-- Serialize limit-sensitive inserts per tenant and enforce normalized values
-- at the database boundary so concurrent API requests cannot exceed capacity.
CREATE OR REPLACE FUNCTION public.assert_tenant_subscription_limit(
  p_tenant_id uuid,
  p_entitlement_key text,
  p_current_usage bigint
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_subscription_status text;
  v_plan_id bigint;
  v_plan_slug text;
  v_limit bigint;
  v_configured boolean := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_tenant_id::text || ':' || p_entitlement_key, 0));

  SELECT s.status, s.plan_id, p.slug
    INTO v_subscription_status, v_plan_id, v_plan_slug
  FROM public.subscriptions s
  JOIN public.plans p ON p.id = s.plan_id
  WHERE s.tenant_id = p_tenant_id
    AND s.status IN ('trialing', 'active', 'past_due', 'suspended')
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_subscription_status IS NULL OR v_subscription_status NOT IN ('trialing', 'active') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'SUBSCRIPTION_INACTIVE';
  END IF;

  SELECT (o.value #>> '{}')::bigint INTO v_limit
  FROM public.tenant_entitlement_overrides o
  WHERE o.tenant_id = p_tenant_id AND o.entitlement_key = p_entitlement_key;
  v_configured := FOUND;

  IF NOT v_configured THEN
    SELECT (e.value #>> '{}')::bigint INTO v_limit
    FROM public.plan_entitlements e
    WHERE e.plan_id = v_plan_id AND e.entitlement_key = p_entitlement_key;
    v_configured := FOUND;
  END IF;

  IF NOT v_configured THEN
    SELECT (d.default_value #>> '{}')::bigint INTO v_limit
    FROM public.entitlement_definitions d
    WHERE d.entitlement_key = p_entitlement_key AND d.value_type = 'integer';
  END IF;

  IF v_limit IS NULL OR v_limit < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PLAN_ENTITLEMENT_UNAVAILABLE';
  END IF;

  IF v_limit = 0 AND v_plan_slug = 'enterprise' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'ENTERPRISE_LIMIT_NOT_CONFIGURED';
  END IF;

  IF p_current_usage >= v_limit THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PLAN_LIMIT_REACHED',
      DETAIL = jsonb_build_object('entitlement', p_entitlement_key, 'limit', v_limit, 'current', p_current_usage)::text;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_table_entitlement_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE v_current_usage bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':max_tables', 0));
  SELECT count(*) INTO v_current_usage FROM public.tenant_tables WHERE tenant_id = NEW.tenant_id;
  PERFORM public.assert_tenant_subscription_limit(NEW.tenant_id, 'max_tables', v_current_usage);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS tenant_tables_subscription_limit ON public.tenant_tables;
CREATE TRIGGER tenant_tables_subscription_limit
  BEFORE INSERT ON public.tenant_tables
  FOR EACH ROW EXECUTE FUNCTION public.enforce_table_entitlement_limit();

CREATE OR REPLACE FUNCTION public.enforce_staff_entitlement_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE v_current_usage bigint;
BEGIN
  IF lower(NEW.role) NOT IN ('staff', 'manager') OR lower(NEW.is_active) <> 'active' THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':max_staff', 0));
  SELECT count(*) INTO v_current_usage
  FROM public.users u
  WHERE u.tenant_id = NEW.tenant_id
    AND lower(u.role) IN ('staff', 'manager')
    AND lower(u.is_active) = 'active'
    AND (TG_OP <> 'UPDATE' OR u.id <> NEW.id);
  PERFORM public.assert_tenant_subscription_limit(NEW.tenant_id, 'max_staff', v_current_usage);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS users_subscription_staff_limit ON public.users;
CREATE TRIGGER users_subscription_staff_limit
  BEFORE INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_entitlement_limit();
DROP TRIGGER IF EXISTS users_subscription_staff_limit_update ON public.users;
CREATE TRIGGER users_subscription_staff_limit_update
  BEFORE UPDATE OF tenant_id, role, is_active ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_staff_entitlement_limit();

CREATE OR REPLACE FUNCTION public.enforce_monthly_reservation_entitlement_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_tenant_id uuid;
  v_timezone text;
  v_month_start date;
  v_next_month date;
  v_current_usage bigint;
BEGIN
  IF lower(NEW.status) = 'cancelled' THEN RETURN NEW; END IF;
  SELECT tt.tenant_id, COALESCE(t.timezone, 'Asia/Kolkata')
    INTO v_tenant_id, v_timezone
  FROM public.tenant_tables tt
  JOIN public.tenants t ON t.id = tt.tenant_id
  WHERE tt.id = NEW.table_id;
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'TENANT_REQUIRED';
  END IF;

  v_month_start := date_trunc('month', (now() AT TIME ZONE v_timezone)::date)::date;
  v_next_month := (v_month_start + interval '1 month')::date;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant_id::text || ':max_monthly_reservations', 0));
  SELECT count(*) INTO v_current_usage
  FROM public.reservations r
  JOIN public.tenant_tables tt ON tt.id = r.table_id AND tt.tenant_id = v_tenant_id
  WHERE r.id <> NEW.id
    AND r.reservation_date >= v_month_start
    AND r.reservation_date < v_next_month
    AND lower(r.status) <> 'cancelled';

  PERFORM public.assert_tenant_subscription_limit(v_tenant_id, 'max_monthly_reservations', v_current_usage);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS reservations_subscription_monthly_limit ON public.reservations;
CREATE TRIGGER reservations_subscription_monthly_limit
  BEFORE INSERT OR UPDATE ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_monthly_reservation_entitlement_limit();

REVOKE ALL ON FUNCTION public.assert_tenant_subscription_limit(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_table_entitlement_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_staff_entitlement_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_monthly_reservation_entitlement_limit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_tenant_subscription_limit(uuid, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.enforce_table_entitlement_limit() TO service_role;
GRANT EXECUTE ON FUNCTION public.enforce_staff_entitlement_limit() TO service_role;
GRANT EXECUTE ON FUNCTION public.enforce_monthly_reservation_entitlement_limit() TO service_role;
