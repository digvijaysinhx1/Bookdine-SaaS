CREATE INDEX IF NOT EXISTS payments_status_created_at_idx
  ON public.payments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_plan_created_at_idx
  ON public.payments (plan_id, created_at DESC)
  WHERE plan_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS audit_logs_resource_created_at_idx
  ON public.audit_logs (resource_type, created_at DESC);

CREATE OR REPLACE FUNCTION public.platform_billing_summary(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
WITH current_subscriptions AS (
  SELECT DISTINCT ON (s.tenant_id) s.tenant_id, s.plan_id, s.status
  FROM public.subscriptions s
  ORDER BY s.tenant_id, s.created_at DESC, s.id DESC
),
payment_status AS (
  SELECT p.status, count(*)::bigint AS count
  FROM public.payments p
  WHERE p.created_at >= p_from AND p.created_at < p_to
  GROUP BY p.status
),
revenue AS (
  SELECT p.currency, sum(p.amount_minor)::bigint AS amount_minor, count(*)::bigint AS count
  FROM public.payments p
  WHERE p.status = 'captured' AND coalesce(p.paid_at, p.created_at) >= p_from AND coalesce(p.paid_at, p.created_at) < p_to
  GROUP BY p.currency
),
current_month AS (
  SELECT p.currency, sum(p.amount_minor)::bigint AS amount_minor, count(*)::bigint AS count
  FROM public.payments p
  WHERE p.status = 'captured'
    AND coalesce(p.paid_at, p.created_at) >= date_trunc('month', now())
    AND coalesce(p.paid_at, p.created_at) < date_trunc('month', now()) + interval '1 month'
  GROUP BY p.currency
),
previous_month AS (
  SELECT p.currency, sum(p.amount_minor)::bigint AS amount_minor, count(*)::bigint AS count
  FROM public.payments p
  WHERE p.status = 'captured'
    AND coalesce(p.paid_at, p.created_at) >= date_trunc('month', now()) - interval '1 month'
    AND coalesce(p.paid_at, p.created_at) < date_trunc('month', now())
  GROUP BY p.currency
),
subscription_status AS (
  SELECT cs.status, count(*)::bigint AS count FROM current_subscriptions cs GROUP BY cs.status
),
plans AS (
  SELECT pl.id, pl.name, pl.slug, coalesce(sc.tenant_count, 0) AS tenant_count,
    coalesce(sc.active_count, 0) AS active_count, coalesce(pr.revenue_by_currency, '[]'::jsonb) AS revenue_by_currency
  FROM public.plans pl
  LEFT JOIN LATERAL (
    SELECT count(*)::bigint AS tenant_count, count(*) FILTER (WHERE cs.status = 'active')::bigint AS active_count
    FROM current_subscriptions cs WHERE cs.plan_id = pl.id
  ) sc ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object('currency', grouped.currency, 'amount_minor', grouped.amount_minor) ORDER BY grouped.currency) AS revenue_by_currency
    FROM (
      SELECT pay.currency, sum(pay.amount_minor)::bigint AS amount_minor
      FROM public.payments pay WHERE pay.plan_id = pl.id AND pay.status = 'captured'
        AND coalesce(pay.paid_at, pay.created_at) >= p_from AND coalesce(pay.paid_at, pay.created_at) < p_to
      GROUP BY pay.currency
    ) grouped
  ) pr ON true
),
trend AS (
  SELECT d.day::date AS day, p.currency, coalesce(sum(p.amount_minor), 0)::bigint AS amount_minor
  FROM generate_series(p_from::date, (p_to - interval '1 microsecond')::date, interval '1 day') d(day)
  LEFT JOIN public.payments p ON coalesce(p.paid_at, p.created_at) >= d.day AND coalesce(p.paid_at, p.created_at) < d.day + interval '1 day' AND p.status = 'captured'
  GROUP BY d.day, p.currency
)
SELECT jsonb_build_object(
  'payment_status_breakdown', coalesce((SELECT jsonb_agg(jsonb_build_object('status', status, 'count', count) ORDER BY status) FROM payment_status), '[]'::jsonb),
  'successful_payment_count', coalesce((SELECT count FROM payment_status WHERE status = 'captured'), 0),
  'failed_payment_count', coalesce((SELECT count FROM payment_status WHERE status = 'failed'), 0),
  'pending_payment_count', coalesce((SELECT sum(count) FROM payment_status WHERE status IN ('created','pending','authorized')), 0),
  'captured_revenue_by_currency', coalesce((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'amount_minor', amount_minor, 'payment_count', count) ORDER BY currency) FROM revenue), '[]'::jsonb),
  'current_month_revenue_by_currency', coalesce((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'amount_minor', amount_minor, 'payment_count', count) ORDER BY currency) FROM current_month), '[]'::jsonb),
  'previous_month_revenue_by_currency', coalesce((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'amount_minor', amount_minor, 'payment_count', count) ORDER BY currency) FROM previous_month), '[]'::jsonb),
  'subscription_status_breakdown', coalesce((SELECT jsonb_agg(jsonb_build_object('status', status, 'count', count) ORDER BY status) FROM subscription_status), '[]'::jsonb),
  'plan_breakdown', coalesce((SELECT jsonb_agg(jsonb_build_object('plan', name, 'slug', slug, 'tenant_count', tenant_count, 'active_subscription_count', active_count, 'revenue_by_currency', revenue_by_currency) ORDER BY name) FROM plans WHERE tenant_count > 0 OR jsonb_array_length(revenue_by_currency) > 0), '[]'::jsonb),
  'revenue_trend', coalesce((SELECT jsonb_agg(jsonb_build_object('date', day, 'currency', currency, 'amount_minor', amount_minor) ORDER BY day, currency) FROM trend), '[]'::jsonb)
);
$$;

REVOKE ALL ON FUNCTION public.platform_billing_summary(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_billing_summary(timestamptz, timestamptz) TO service_role;
