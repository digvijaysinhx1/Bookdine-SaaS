import test from "node:test";
import assert from "node:assert/strict";
import { platformAdminRequest, setPlatformAdminAuthFailureHandler, setPlatformAdminRefreshHandler } from "./platformAdminService.js";

const response = (status, payload) => ({ ok: status >= 200 && status < 300, status, json: async () => payload });

test("an expired platform admin API request refreshes once and retries with the rotated app token", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, authorization: options.headers.Authorization });
    return requests.length === 1 ? response(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } }) : response(200, { success: true, data: { items: [] } });
  };
  setPlatformAdminRefreshHandler(async () => "fresh-admin-access");
  setPlatformAdminAuthFailureHandler(() => assert.fail("A successful refresh must not clear the admin session"));
  t.after(() => { globalThis.fetch = originalFetch; setPlatformAdminRefreshHandler(null); setPlatformAdminAuthFailureHandler(null); });

  const result = await platformAdminRequest("/subscriptions", "expired-admin-access");
  assert.deepEqual(result.data, { items: [] });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url.endsWith("/platform-admin/subscriptions"), true);
  assert.equal(requests[1].authorization, "Bearer fresh-admin-access");
});

test("a failed admin refresh does not retry an expired request indefinitely", async (t) => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return response(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } }); };
  setPlatformAdminRefreshHandler(async () => null);
  t.after(() => { globalThis.fetch = originalFetch; setPlatformAdminRefreshHandler(null); setPlatformAdminAuthFailureHandler(null); });

  await assert.rejects(platformAdminRequest("/plans", "expired-admin-access"), { code: "TOKEN_EXPIRED" });
  assert.equal(calls, 1);
});

test("a deactivated-admin response clears the local admin session handler", async (t) => {
  const originalFetch = globalThis.fetch;
  let clearedWith = null;
  globalThis.fetch = async () => response(403, { error: { code: "ACCOUNT_INACTIVE", message: "Account is inactive" } });
  setPlatformAdminAuthFailureHandler((code) => { clearedWith = code; });
  t.after(() => { globalThis.fetch = originalFetch; setPlatformAdminAuthFailureHandler(null); });
  await assert.rejects(platformAdminRequest("/session", "admin-access"), { code: "ACCOUNT_INACTIVE" });
  assert.equal(clearedWith, "ACCOUNT_INACTIVE");
});
