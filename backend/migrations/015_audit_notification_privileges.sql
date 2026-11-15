-- Harden legacy grants and allow non-user/system audit actors.
ALTER TABLE public.audit_logs ALTER COLUMN user_id DROP NOT NULL;
REVOKE ALL ON TABLE public.audit_logs FROM service_role;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO service_role;
REVOKE ALL ON TABLE public.notifications FROM service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notifications TO service_role;
