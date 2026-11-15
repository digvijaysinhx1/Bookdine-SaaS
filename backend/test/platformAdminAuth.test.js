import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { createPlatformAdminMiddleware } from "../src/middlewares/platformAdmin.middleware.js";
import { createPlatformAdminLogin, createPlatformAdminSessionService } from "../src/services/platformAdmin.service.js";
import restaurantAuthMiddleware from "../src/middlewares/auth.middleware.js";

const secret = "platform-admin-test-secret";
const token = (id, claims = {}, audience = "bookdine-platform-admin") => jwt.sign({ sub: id, token_type: "platform_admin_access", ...claims }, secret, { issuer: "bookdine-api", audience });
const makeDb = (admin) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: admin, error: null }) }) }) }) });
const call = async (middleware, auth) => {
  let result;
  await middleware({ headers: auth ? { authorization: `Bearer ${auth}` } : {}, params: {}, query: {}, body: {} }, {}, error => { result = error || "next"; });
  return result;
};

test("platform admin middleware admits database provisioned active admin", async () => {
  process.env.JWT_SECRET = secret;
  let requestUser;
  const middleware = createPlatformAdminMiddleware(makeDb({ id: "a1", name: "Admin", email: "admin@example.com", is_active: true }));
  await middleware({ headers: { authorization: `Bearer ${token("a1")}` } }, {}, error => { requestUser = error || "next"; });
  assert.equal(requestUser, "next");
});

test("restaurant owner and staff without platform membership are forbidden", async () => {
  process.env.JWT_SECRET = secret;
  const middleware = createPlatformAdminMiddleware(makeDb(null));
  for (const [id, role] of [["owner1", "owner"], ["staff1", "staff"]]) {
    const tenantToken = token(id, { token_type: "access", role, tenant_id: "tenant-1" }, "bookdine-restaurant");
    const error = await call(middleware, tenantToken);
    assert.equal(error.statusCode, 403);
    assert.equal(error.code, "PLATFORM_ADMIN_REQUIRED");
  }
});

test("inactive platform admin is rejected on every protected request", async () => {
  process.env.JWT_SECRET = secret;
  const error = await call(createPlatformAdminMiddleware(makeDb({ id: "a1", is_active: false })), token("a1"));
  assert.equal(error.statusCode, 403);
  assert.equal(error.code, "ACCOUNT_INACTIVE");
});

test("platform login authenticates with Supabase Auth and does not require a restaurant profile", async () => {
  process.env.JWT_SECRET = secret;
  let lookedUpId;
  const login = createPlatformAdminLogin({
    authClient: { auth: { signInWithPassword: async () => ({ data: { user: { id: "auth-uuid" }, session: { refresh_token: "refresh-token-from-supabase" } }, error: null }) } },
    profileClient: { from: () => ({ select: () => ({ eq: (_column, id) => { lookedUpId = id; return { maybeSingle: async () => ({ data: { id, name: "Platform Admin", email: "admin@example.com", is_active: true }, error: null }) }; } }) }) },
    issueToken: id => `issued:${id}`,
  });
  const result = await login({ email: "admin@example.com", password: "password" });
  assert.equal(lookedUpId, "auth-uuid");
  assert.equal(result.access_token, "issued:auth-uuid");
  assert.equal(result.user.role, "PLATFORM_ADMIN");
  assert.equal(result.refresh_token, "refresh-token-from-supabase");
});

test("platform admin refresh exchanges the Supabase refresh token and verifies the active admin profile", async () => {
  process.env.JWT_SECRET = secret;
  let refreshedWith;
  const session = createPlatformAdminSessionService({
    authClient: { auth: { refreshSession: async ({ refresh_token }) => { refreshedWith = refresh_token; return { data: { user: { id: "admin-1" }, session: { access_token: "supabase-access", refresh_token: "rotated-refresh" } }, error: null }; } } },
    profileClient: makeDb({ id: "admin-1", name: "Admin", email: "admin@example.com", is_active: true }),
    issueToken: (id) => `new-access:${id}`,
  });
  const oldToken = jwt.sign({ sub: "admin-1", token_type: "platform_admin_access" }, secret, { issuer: "bookdine-api", audience: "bookdine-platform-admin", expiresIn: "-1s" });
  const result = await session.refresh({ refresh_token: "old-refresh-token-value", access_token: oldToken });
  assert.equal(refreshedWith, "old-refresh-token-value");
  assert.equal(result.access_token, "new-access:admin-1");
  assert.equal(result.refresh_token, "rotated-refresh");
});

test("platform admin refresh rejects a deactivated admin even with a valid Supabase refresh session", async () => {
  process.env.JWT_SECRET = secret;
  const session = createPlatformAdminSessionService({
    authClient: { auth: { refreshSession: async () => ({ data: { user: { id: "admin-1" }, session: { refresh_token: "rotated" } }, error: null }) } },
    profileClient: makeDb({ id: "admin-1", is_active: false }),
    issueToken: () => "must-not-be-issued",
  });
  const oldToken = jwt.sign({ sub: "admin-1", token_type: "platform_admin_access" }, secret, { issuer: "bookdine-api", audience: "bookdine-platform-admin", expiresIn: "-1s" });
  await assert.rejects(session.refresh({ refresh_token: "valid-refresh-token-value", access_token: oldToken }), { code: "ACCOUNT_INACTIVE" });
});

test("platform login rejects an Auth user without an active platform admin record", async () => {
  const login = createPlatformAdminLogin({
    authClient: { auth: { signInWithPassword: async () => ({ data: { user: { id: "restaurant-user" } }, error: null }) } },
    profileClient: makeDb(null),
    issueToken: id => `issued:${id}`,
  });
  await assert.rejects(login({ email: "owner@example.com", password: "password" }), { code: "PLATFORM_ADMIN_REQUIRED" });
});

test("restaurant auth rejects a platform admin audience token", async () => {
  process.env.JWT_SECRET = secret;
  const error = await call((req, res, next) => restaurantAuthMiddleware(req, res, next), token("a1"));
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, "INVALID_TOKEN");
});

test("missing admin bearer token is rejected", async () => {
  process.env.JWT_SECRET = secret;
  const error = await call(createPlatformAdminMiddleware(makeDb()), null);
  assert.equal(error.statusCode, 401);
  assert.equal(error.code, "TOKEN_REQUIRED");
});
