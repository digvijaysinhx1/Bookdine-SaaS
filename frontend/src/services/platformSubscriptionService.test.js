import test from "node:test";
import assert from "node:assert/strict";
import { listPlatformSubscriptions, saveTenantEntitlement, resetTenantEntitlement } from "./platformSubscriptionService.js";

test("subscription list sends searchable filters and pagination to the authenticated admin endpoint", async (t) => {
  const previousFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => { request = { url: String(url), options }; return { ok: true, status: 200, json: async () => ({ success: true, data: { items: [], total: 0, page: 2 } }) }; };
  t.after(() => { globalThis.fetch = previousFetch; });
  const result = await listPlatformSubscriptions("admin-access", { search: "Cafe", plan: "enterprise", status: "active", page: "2", page_size: "25" });
  const parsed = new URL(request.url);
  assert.equal(parsed.pathname.endsWith("/platform-admin/subscriptions"), true);
  assert.equal(parsed.searchParams.get("search"), "Cafe");
  assert.equal(parsed.searchParams.get("plan"), "enterprise");
  assert.equal(parsed.searchParams.get("status"), "active");
  assert.equal(parsed.searchParams.get("page"), "2");
  assert.equal(request.options.headers.Authorization, "Bearer admin-access");
  assert.equal(result.data.page, 2);
});

test("tenant override controls use only the slug-scoped admin API and typed values", async (t) => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url: String(url), options }); return { ok: true, status: 200, json: async () => ({ success: true, data: { entitlement_key: "max_tables", value: 420 } }) }; };
  t.after(() => { globalThis.fetch = previousFetch; });
  await saveTenantEntitlement("admin-access", "abc-cafe", "max_tables", 420);
  await resetTenantEntitlement("admin-access", "abc-cafe", "max_tables");
  assert.equal(new URL(calls[0].url).pathname.endsWith("/subscriptions/slug/abc-cafe/entitlements/max_tables"), true);
  assert.equal(calls[0].options.method, "PUT");
  assert.deepEqual(JSON.parse(calls[0].options.body), { value: 420 });
  assert.equal(new URL(calls[1].url).pathname.endsWith("/subscriptions/slug/abc-cafe/entitlements/max_tables/reset"), true);
  assert.equal(calls[1].options.method, "POST");
});
