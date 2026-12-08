import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations/026_razorpay_webhooks.sql", import.meta.url), "utf8");

test("webhook event migration enforces provider event uniqueness and backend-only access", () => {
  assert.match(migration, /UNIQUE\s*\(provider,\s*provider_event_id\)/i);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration, /FOR ALL TO anon, authenticated USING \(false\)/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.process_razorpay_webhook_event[\s\S]*TO service_role/i);
  assert.doesNotMatch(migration, /payload\s+jsonb|webhook_secret|card_number|api_secret/i);
});

test("capture is performed inside the event processing transaction through the existing payment RPC", () => {
  assert.match(migration, /ON CONFLICT \(provider, provider_event_id\) DO NOTHING/i);
  assert.match(migration, /complete_razorpay_subscription_payment\(p_payment_record_id/i);
  assert.match(migration, /UPDATE payments SET status = 'failed'[\s\S]*WHERE id = p_payment_record_id AND status IN \('created','pending','authorized'\)/i);
});
