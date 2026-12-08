-- Recover incomplete pre-revision signups whose old default Starter row was
-- active despite there being no verified subscription payment.
UPDATE public.subscriptions s
SET status = 'trialing', updated_at = now()
FROM public.tenants t
WHERE s.tenant_id = t.id
  AND t.onboarding_completed = false
  AND s.status IN ('active', 'past_due')
  AND NOT EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.tenant_id = s.tenant_id
      AND p.subscription_id = s.id
      AND p.status = 'captured'
  );
