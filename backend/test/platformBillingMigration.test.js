import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../migrations/024_platform_billing_reporting.sql", import.meta.url), "utf8");

test("financial aggregation counts only captured records as recorded revenue", () => {
  assert.match(migration, /WHERE p\.status = 'captured'[\s\S]*coalesce\(p\.paid_at, p\.created_at\)/);
  assert.match(migration, /payment_status_breakdown/);
  assert.match(migration, /status IN \('created','pending','authorized'\)/);
  assert.doesNotMatch(migration, /\b(mrr|arr|razorpay_secret|webhook_secret)\b/i);
});

test("billing aggregate preserves currencies and uses the latest tenant subscription", () => {
  assert.match(migration, /DISTINCT ON \(s\.tenant_id\)/);
  assert.match(migration, /captured_revenue_by_currency/);
  assert.match(migration, /revenue_by_currency/);
  assert.match(migration, /revenue_trend/);
});

test("billing aggregate RPC is executable only by the backend service role", () => {
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.platform_billing_summary[\s\S]*FROM PUBLIC, anon, authenticated/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.platform_billing_summary[\s\S]*TO service_role/);
});
