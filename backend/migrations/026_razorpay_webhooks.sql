CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider = 'razorpay'),
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  processing_status text NOT NULL CHECK (processing_status IN ('processed','ignored','unmatched','rejected')),
  provider_payment_id text,
  provider_order_id text,
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  amount_minor bigint,
  currency varchar(3),
  safe_error_code text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_webhook_events_provider_event_unique UNIQUE(provider, provider_event_id)
);
CREATE INDEX IF NOT EXISTS payment_webhook_events_status_received_idx ON public.payment_webhook_events(processing_status, received_at DESC);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_webhook_events_deny_client_access ON public.payment_webhook_events FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_webhook_events TO service_role;

CREATE OR REPLACE FUNCTION public.record_razorpay_webhook_event(
  p_event_id text, p_event_type text, p_status text, p_payment_id text,
  p_order_id text, p_amount bigint, p_currency text, p_failure_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inserted_id uuid;
BEGIN
  INSERT INTO payment_webhook_events(provider, provider_event_id, event_type, processing_status,
    provider_payment_id, provider_order_id, amount_minor, currency, safe_error_code, processed_at)
  VALUES ('razorpay', p_event_id, p_event_type, p_status, p_payment_id, p_order_id, p_amount,
    p_currency, p_failure_reason, now())
  ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id INTO inserted_id;
  RETURN jsonb_build_object('duplicate', inserted_id IS NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.process_razorpay_webhook_event(
  p_event_id text, p_event_type text, p_status text, p_payment_id text,
  p_order_id text, p_amount bigint, p_currency text, p_failure_reason text,
  p_payment_record_id uuid, p_payment_method text, p_paid_at timestamptz, p_customer_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inserted_id uuid; payment_row public.payments%ROWTYPE; completion jsonb;
BEGIN
  INSERT INTO payment_webhook_events(provider, provider_event_id, event_type, processing_status,
    provider_payment_id, provider_order_id, payment_id, amount_minor, currency, safe_error_code, processed_at)
  VALUES ('razorpay', p_event_id, p_event_type, p_status, p_payment_id, p_order_id,
    p_payment_record_id, p_amount, p_currency, p_failure_reason, now())
  ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id INTO inserted_id;
  IF inserted_id IS NULL THEN RETURN jsonb_build_object('duplicate', true); END IF;

  SELECT * INTO payment_row FROM payments WHERE id = p_payment_record_id FOR UPDATE;
  IF NOT FOUND OR payment_row.provider <> 'razorpay' OR payment_row.provider_order_id <> p_order_id
    OR payment_row.amount_minor <> p_amount OR payment_row.currency <> p_currency THEN
    RAISE EXCEPTION 'Payment does not match webhook';
  END IF;
  IF p_event_type = 'payment.captured' THEN
    IF payment_row.status = 'captured' AND payment_row.provider_payment_id = p_payment_id THEN
      RETURN jsonb_build_object('duplicate', false, 'already_processed', true);
    ELSIF payment_row.status = 'captured' THEN
      UPDATE payment_webhook_events SET processing_status = 'rejected', safe_error_code = 'payment_state_mismatch'
        WHERE id = inserted_id;
      RETURN jsonb_build_object('duplicate', false, 'rejected', true);
    END IF;
    completion := complete_razorpay_subscription_payment(p_payment_record_id, p_payment_id,
      p_payment_method, p_paid_at, p_customer_id);
    UPDATE audit_logs SET actor_type = 'system', user_id = NULL,
      event_action = CASE event_action WHEN 'billing.payment.verified' THEN 'billing.payment.captured_webhook' ELSE event_action END,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('source','razorpay_webhook')
      WHERE entity_type = 'payment' AND entity_id_uuid = p_payment_record_id
        AND event_action IN ('billing.payment.verified','billing.payment.captured_webhook');
    UPDATE audit_logs SET actor_type = 'system', user_id = NULL,
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object('source','razorpay_webhook')
      WHERE entity_type = 'subscription' AND entity_id_uuid = payment_row.subscription_id
        AND metadata->>'payment_id' = p_payment_record_id::text;
  ELSIF p_event_type = 'payment.failed' THEN
    UPDATE payments SET status = 'failed', provider_payment_id = COALESCE(provider_payment_id, p_payment_id),
      failure_reason = left(COALESCE(p_failure_reason, 'Payment failed'), 240), updated_at = now()
      WHERE id = p_payment_record_id AND status IN ('created','pending','authorized');
    IF FOUND THEN
      INSERT INTO audit_logs(tenant_id, actor_type, action, event_action, entity_type, entity_id_uuid,
        resource_type, resource_id, new_values, after_data, metadata)
      VALUES(payment_row.tenant_id, 'system', 'UPDATE', 'billing.payment.failed_webhook', 'payment', payment_row.id,
        'payment', payment_row.id::text, jsonb_build_object('status','failed'),
        jsonb_build_object('status','failed'), jsonb_build_object('source','razorpay_webhook'));
    ELSE RETURN jsonb_build_object('duplicate', false, 'already_processed', true); END IF;
  ELSE RAISE EXCEPTION 'Unsupported webhook event';
  END IF;
  RETURN jsonb_build_object('duplicate', false, 'already_processed', false);
END;
$$;
REVOKE ALL ON FUNCTION public.record_razorpay_webhook_event(text,text,text,text,text,bigint,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.process_razorpay_webhook_event(text,text,text,text,text,bigint,text,text,uuid,text,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_razorpay_webhook_event(text,text,text,text,text,bigint,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_razorpay_webhook_event(text,text,text,text,text,bigint,text,text,uuid,text,timestamptz,text) TO service_role;
