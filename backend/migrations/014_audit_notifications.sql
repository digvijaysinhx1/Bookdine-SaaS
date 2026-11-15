-- Extend the existing audit log without discarding its legacy columns.
ALTER TABLE public.audit_logs
  ALTER COLUMN tenant_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS actor_platform_admin_id uuid,
  ADD COLUMN IF NOT EXISTS actor_type text NOT NULL DEFAULT 'restaurant_user',
  ADD COLUMN IF NOT EXISTS event_action text,
  ADD COLUMN IF NOT EXISTS resource_type text,
  ADD COLUMN IF NOT EXISTS resource_id text,
  ADD COLUMN IF NOT EXISTS before_data jsonb,
  ADD COLUMN IF NOT EXISTS after_data jsonb,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_action_check;
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS chk_audit_entity_id;
ALTER TABLE public.audit_logs ADD CONSTRAINT chk_audit_entity_id CHECK (
  ((entity_id_uuid IS NOT NULL AND entity_id_bigint IS NULL)
    OR (entity_id_uuid IS NULL AND entity_id_bigint IS NOT NULL)
    OR (entity_id_uuid IS NULL AND entity_id_bigint IS NULL AND resource_id IS NOT NULL))
);
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_action_check
  CHECK (action IN ('CREATE', 'UPDATE', 'DELETE', 'READ', 'SYSTEM'));
ALTER TABLE public.audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_type_check;
ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_actor_type_check
  CHECK (actor_type IN ('restaurant_user', 'platform_admin', 'system', 'customer'));

UPDATE public.audit_logs
SET event_action = COALESCE(event_action, lower(action) || '.' || lower(entity_type)),
    resource_type = COALESCE(resource_type, entity_type),
    resource_id = COALESCE(resource_id, entity_id_uuid::text, entity_id_bigint::text),
    before_data = COALESCE(before_data, old_values),
    after_data = COALESCE(after_data, new_values)
WHERE event_action IS NULL OR resource_type IS NULL OR resource_id IS NULL
   OR before_data IS NULL OR after_data IS NULL;

CREATE INDEX IF NOT EXISTS audit_logs_tenant_created_at_idx
  ON public.audit_logs (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_user_created_at_idx
  ON public.audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_event_action_idx
  ON public.audit_logs (event_action, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_resource_idx
  ON public.audit_logs (resource_type, resource_id);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_deny_client_access ON public.audit_logs;
CREATE POLICY audit_logs_deny_client_access ON public.audit_logs
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.audit_logs FROM service_role;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO service_role;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'audit logs are append-only' USING ERRCODE = '55000';
END;
$$;
DROP TRIGGER IF EXISTS audit_logs_append_only ON public.audit_logs;
CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();
DROP TRIGGER IF EXISTS audit_logs_no_truncate ON public.audit_logs;
CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_audit_log_mutation();
REVOKE ALL ON FUNCTION public.prevent_audit_log_mutation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_audit_log_mutation() TO service_role;

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_type text NOT NULL CHECK (recipient_type IN ('restaurant_user', 'platform_admin')),
  recipient_user_id uuid NOT NULL,
  notification_type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  related_resource_type text,
  related_resource_id text,
  action_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT notifications_idempotency_recipient_key UNIQUE (recipient_type, recipient_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS notifications_recipient_created_at_idx
  ON public.notifications (recipient_type, recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_recipient_idx
  ON public.notifications (recipient_type, recipient_user_id, created_at DESC)
  WHERE is_read = false;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notifications_deny_client_access ON public.notifications;
CREATE POLICY notifications_deny_client_access ON public.notifications
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.notifications FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notifications TO service_role;
