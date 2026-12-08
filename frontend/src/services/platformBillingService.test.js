import test from "node:test";
import assert from "node:assert/strict";
import { getPlatformBillingActivity, getPlatformBillingPayments, getPlatformBillingSummary } from "./platformAdminService.js";

test("platform billing clients call authenticated admin reporting endpoints with server filters", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: new URL(url), authorization: options.headers.Authorization });
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  await getPlatformBillingSummary("admin-token", { from: "2026-11-01", to: "2026-11-30" });
  await getPlatformBillingPayments("admin-token", { status: "failed", page: "2", plan: "growth" });
  await getPlatformBillingActivity("admin-token", { page: "1" });
  assert.match(requests[0].url.pathname, /\/platform-admin\/billing\/summary$/);
  assert.equal(requests[0].url.searchParams.get("from"), "2026-11-01");
  assert.match(requests[1].url.pathname, /\/platform-admin\/billing\/payments$/);
  assert.equal(requests[1].url.searchParams.get("status"), "failed");
  assert.equal(requests[1].url.searchParams.get("plan"), "growth");
  assert.equal(requests[1].authorization, "Bearer admin-token");
  assert.match(requests[2].url.pathname, /\/platform-admin\/billing\/activity$/);
});
