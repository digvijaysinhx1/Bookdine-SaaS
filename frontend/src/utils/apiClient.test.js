import test from "node:test";
import assert from "node:assert/strict";
import { apiClient, setAuthFailureHandler, setAuthTokenProvider } from "./apiClient.js";

test("an access-token expiry race retries once with the refreshed token", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let tokenProviderCalls = 0;
  globalThis.fetch = async (_url, options) => {
    requests.push({ ...options, headers: { ...options.headers } });
    return requests.length === 1
      ? { ok: false, status: 401, json: async () => ({ error: { code: "TOKEN_EXPIRED", message: "Expired" } }) }
      : { ok: true, status: 200, json: async () => ({ success: true }) };
  };
  setAuthTokenProvider(async (token) => { tokenProviderCalls += 1; return tokenProviderCalls === 1 ? token : "fresh-access-token"; });
  setAuthFailureHandler(() => assert.fail("A successful token retry must not clear auth state"));
  t.after(() => {
    globalThis.fetch = originalFetch;
    setAuthTokenProvider(null);
    setAuthFailureHandler(null);
  });

  const result = await apiClient("/protected", { token: "expired-access-token" });
  assert.deepEqual(result, { success: true });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].headers.Authorization, "Bearer expired-access-token");
  assert.equal(requests[1].headers.Authorization, "Bearer fresh-access-token");
});
