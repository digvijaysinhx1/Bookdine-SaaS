CREATE INDEX IF NOT EXISTS payments_plan_id_idx
  ON public.payments(plan_id) WHERE plan_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_initiated_by_user_id_idx
  ON public.payments(initiated_by_user_id) WHERE initiated_by_user_id IS NOT NULL;
