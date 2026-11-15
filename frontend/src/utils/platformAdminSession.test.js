import test from "node:test";
import assert from "node:assert/strict";
import { clearPlatformAdminSession, getStoredPlatformAdminSession, PLATFORM_ADMIN_SESSION_KEYS, savePlatformAdminSession } from "./platformAdminSession.js";

const storage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
};

test("platform admin session survives page reload with a short access token and Supabase refresh token", (t) => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = storage();
  t.after(() => { if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous; });
  const session = { access_token: "short-lived-access", refresh_token: "supabase-refresh", user: { role: "PLATFORM_ADMIN", email: "admin@example.com" } };
  savePlatformAdminSession(session);
  assert.deepEqual(getStoredPlatformAdminSession(), session);
  assert.equal(localStorage.getItem(PLATFORM_ADMIN_SESSION_KEYS.accessToken), "short-lived-access");
});

test("platform admin logout clears the persisted access, refresh, and user state", (t) => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = storage();
  t.after(() => { if (previous === undefined) delete globalThis.localStorage; else globalThis.localStorage = previous; });
  savePlatformAdminSession({ access_token: "access", refresh_token: "refresh", user: { role: "PLATFORM_ADMIN" } });
  clearPlatformAdminSession();
  assert.deepEqual(getStoredPlatformAdminSession(), { access_token: null, refresh_token: null, user: null });
});
