-- Tenant-scoped aggregates used by the authenticated analytics endpoint.
-- The API supplies the tenant id from the trusted user record, never from the request.
CREATE OR REPLACE FUNCTION public.get_reservation_analytics(
  p_tenant_id uuid,
  p_start_date date,
  p_end_date date,
  p_timezone text
) RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
WITH scoped AS (
  SELECT r.id, r.status, r.guests, r.source, r.created_at,
         r.reservation_date, r.start_time, r.customer_phone,
         (r.created_at AT TIME ZONE p_timezone)::date AS created_local_date,
         lower(btrim(r.status)) AS status_key
  FROM reservations r
  JOIN tenant_tables tt ON tt.id = r.table_id AND tt.tenant_id = p_tenant_id
  WHERE (r.created_at AT TIME ZONE p_timezone)::date BETWEEN p_start_date AND p_end_date
),
prev AS (
  SELECT count(*)::int AS total
  FROM reservations r
  JOIN tenant_tables tt ON tt.id = r.table_id AND tt.tenant_id = p_tenant_id
  WHERE (r.created_at AT TIME ZONE p_timezone)::date BETWEEN
        (p_start_date - (p_end_date - p_start_date + 1)) AND (p_start_date - 1)
),
daily AS (
  SELECT created_local_date AS day, count(*)::int AS total
  FROM scoped GROUP BY created_local_date
),
statuses AS (
  SELECT status_key AS status, count(*)::int AS total FROM scoped GROUP BY status_key
),
sources AS (
  SELECT source, count(*)::int AS total FROM scoped GROUP BY source
),
hours AS (
  SELECT extract(hour FROM start_time)::int AS hour, count(*)::int AS total
  FROM scoped WHERE reservation_date BETWEEN p_start_date AND p_end_date
  GROUP BY extract(hour FROM start_time)
),
weekdays AS (
  SELECT extract(isodow FROM reservation_date)::int AS weekday, count(*)::int AS total
  FROM scoped WHERE reservation_date BETWEEN p_start_date AND p_end_date
  GROUP BY extract(isodow FROM reservation_date)
),
parties AS (
  SELECT guests AS party_size, count(*)::int AS total FROM scoped GROUP BY guests
),
metrics AS (
  SELECT count(*)::int AS total,
    count(*) FILTER (WHERE status_key = 'confirmed')::int AS confirmed,
    count(*) FILTER (WHERE status_key = 'pending')::int AS pending,
    count(*) FILTER (WHERE status_key = 'completed')::int AS completed,
    count(*) FILTER (WHERE status_key = 'cancelled')::int AS cancelled,
    count(*) FILTER (WHERE status_key = 'no_show')::int AS no_show,
    count(*) FILTER (WHERE status_key = 'seated')::int AS seated,
    coalesce(sum(guests), 0)::int AS guests,
    count(*) FILTER (WHERE status_key IN ('confirmed', 'seated', 'completed', 'cancelled', 'no_show'))::int AS eligible,
    round(
      (sum(guests) FILTER (WHERE status_key IN ('confirmed', 'seated', 'completed', 'cancelled', 'no_show')))::numeric
      / NULLIF(count(*) FILTER (WHERE status_key IN ('confirmed', 'seated', 'completed', 'cancelled', 'no_show')), 0), 2
    ) AS average_party_size
  FROM scoped
),
repeat_customers AS (
  SELECT count(*)::int AS total FROM (
    SELECT customer_phone FROM scoped
    WHERE customer_phone IS NOT NULL AND btrim(customer_phone) <> ''
    GROUP BY customer_phone HAVING count(*) > 1
  ) q
)
SELECT jsonb_build_object(
  'overview', jsonb_build_object(
    'total', m.total, 'confirmed', m.confirmed, 'pending', m.pending,
    'completed', m.completed, 'cancelled', m.cancelled, 'no_show', m.no_show,
    'seated', m.seated, 'total_guests', m.guests,
    'average_party_size', coalesce(m.average_party_size, 0),
    'cancellation_rate', CASE WHEN m.eligible = 0 THEN 0 ELSE round(m.cancelled::numeric * 100 / m.eligible, 1) END,
    'no_show_rate', CASE WHEN m.eligible = 0 THEN 0 ELSE round(m.no_show::numeric * 100 / m.eligible, 1) END,
    'rate_denominator', m.eligible,
    'previous_total', (SELECT total FROM prev),
    'growth_percent', CASE WHEN (SELECT total FROM prev) = 0 THEN NULL
      ELSE round((m.total - (SELECT total FROM prev))::numeric * 100 / (SELECT total FROM prev), 1) END
  ),
  'trends', coalesce((SELECT jsonb_agg(jsonb_build_object('date', d.day, 'total', coalesce(x.total, 0)) ORDER BY d.day)
    FROM generate_series(p_start_date, p_end_date, interval '1 day') d(day)
    LEFT JOIN daily x ON x.day = d.day), '[]'::jsonb),
  'weekly_trends', coalesce((SELECT jsonb_agg(jsonb_build_object('week', date_trunc('week', day)::date, 'total', total) ORDER BY date_trunc('week', day))
    FROM (SELECT date_trunc('week', created_local_date)::date AS day, count(*)::int AS total FROM scoped GROUP BY 1) w), '[]'::jsonb),
  'monthly_trends', coalesce((SELECT jsonb_agg(jsonb_build_object('month', month, 'total', total) ORDER BY month)
    FROM (SELECT date_trunc('month', created_local_date)::date AS month, count(*)::int AS total FROM scoped GROUP BY 1) m), '[]'::jsonb),
  'statuses', coalesce((SELECT jsonb_agg(jsonb_build_object('status', status, 'total', total) ORDER BY status) FROM statuses), '[]'::jsonb),
  'sources', coalesce((SELECT jsonb_agg(jsonb_build_object('source', source, 'total', total) ORDER BY total DESC, source) FROM sources), '[]'::jsonb),
  'hours', coalesce((SELECT jsonb_agg(jsonb_build_object('hour', hour, 'total', total) ORDER BY hour) FROM hours), '[]'::jsonb),
  'weekdays', coalesce((SELECT jsonb_agg(jsonb_build_object('weekday', weekday, 'total', total) ORDER BY weekday) FROM weekdays), '[]'::jsonb),
  'party_sizes', coalesce((SELECT jsonb_agg(jsonb_build_object('party_size', party_size, 'total', total) ORDER BY total DESC, party_size) FROM parties), '[]'::jsonb),
  'repeat_customer_count', (SELECT total FROM repeat_customers)
)
FROM metrics m;
$$;

REVOKE ALL ON FUNCTION public.get_reservation_analytics(uuid, date, date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_reservation_analytics(uuid, date, date, text) TO service_role;

-- Make the RPC visible to PostgREST immediately after this migration commits.
NOTIFY pgrst, 'reload schema';
