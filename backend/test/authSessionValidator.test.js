import test from "node:test";
import assert from "node:assert/strict";
import { validateLoginRequest, validateRefreshRequest } from "../src/validators/auth.validator.js";
import { createSupabasePasswordVerifier } from "../src/services/supabaseAuth.service.js";

const call = (validator, body) => new Promise((resolve) => {
  const req = { body };
  validator(req, {}, (error) => resolve({ req, error }));
});

test("login validator carries Remember Me preference to the existing Supabase-backed login flow", async () => {
  const remembered = await call(validateLoginRequest, { email: "Owner@Example.com", password: "secure password", remember_me: true });
  assert.equal(remembered.error, undefined);
  assert.deepEqual(remembered.req.body, { email: "owner@example.com", password: "secure password", remember_me: true });
  const normal = await call(validateLoginRequest, { email: "Owner@Example.com", password: "secure password" });
  assert.equal(normal.req.body.remember_me, false);
});

test("login rejects an invalid Remember Me value instead of coercing it", async () => {
  const result = await call(validateLoginRequest, { email: "owner@example.com", password: "secure password", remember_me: "true" });
  assert.equal(result.error?.code, "INVALID_REMEMBER_ME");
});

test("Supabase rejects invalid credentials before loading a restaurant profile", async () => {
  const verify = createSupabasePasswordVerifier({
    authClient: { auth: { signInWithPassword: async () => ({ data: null, error: { message: "invalid credentials" } }) } },
    profileClient: { from: () => assert.fail("Profile lookup must not run after failed Supabase sign-in") },
  });
  await assert.rejects(verify({ email: "owner@example.com", password: "incorrect password" }), { code: "INVALID_CREDENTIALS" });
});

test("refresh requires both the Supabase refresh credential and the signed application session claims", async () => {
  const missingAccessToken = await call(validateRefreshRequest, { refresh_token: "x".repeat(30) });
  assert.equal(missingAccessToken.error?.code, "INVALID_REFRESH_SESSION");
  const validShape = await call(validateRefreshRequest, { refresh_token: "x".repeat(30), access_token: "a.b.c" });
  assert.equal(validShape.error, undefined);
  assert.deepEqual(validShape.req.body, { refresh_token: "x".repeat(30), access_token: "a.b.c" });
});
