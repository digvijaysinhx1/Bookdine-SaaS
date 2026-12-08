import test from "node:test";
import assert from "node:assert/strict";
import { createPasswordResetDestinationResolver } from "../src/services/auth.service.js";

const profileClient = (tableRows = {}) => ({
  from(table) {
    return {
      select() { return this; },
      eq() { return this; },
      maybeSingle: async () => ({ data: tableRows[table] || null, error: null }),
    };
  },
});

test("password reset destination is selected from the trusted Supabase profile", async () => {
  const authClient = { auth: { getUser: async (token) => ({ data: { user: { id: token } }, error: null }) } };
  const resolveRestaurant = createPasswordResetDestinationResolver({ authClient, profileClient: profileClient({ users: { id: "restaurant-user" } }) });
  const resolveAdmin = createPasswordResetDestinationResolver({ authClient, profileClient: profileClient({ platform_admins: { id: "admin-user" } }) });
  assert.deepEqual(await resolveRestaurant("restaurant-user"), { login_path: "/login" });
  assert.deepEqual(await resolveAdmin("admin-user"), { login_path: "/platform-admin/login" });
});

test("password reset destination rejects invalid recovery sessions", async () => {
  const resolve = createPasswordResetDestinationResolver({
    authClient: { auth: { getUser: async () => ({ data: { user: null }, error: new Error("expired") }) } },
    profileClient: profileClient(),
  });
  await assert.rejects(resolve("expired-token"), { code: "INVALID_RECOVERY_SESSION" });
});
