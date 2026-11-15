CREATE INDEX IF NOT EXISTS audit_logs_actor_type_created_at_idx
  ON public.audit_logs (actor_type, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_platform_admin_created_at_idx
  ON public.audit_logs (actor_platform_admin_id, created_at DESC)
  WHERE actor_platform_admin_id IS NOT NULL;
