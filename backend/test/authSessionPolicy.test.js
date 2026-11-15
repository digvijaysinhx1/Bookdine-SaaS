import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  assertRememberMeSessionAge,
  createAuthSessionClaims,
  readRefreshSessionClaims,
  REMEMBER_ME_MAX_AGE_SECONDS,
} from "../src/utils/authSession.js";

const secret = "session-policy-test-secret";
const now = Date.UTC(2026, 10, 14, 12) ;
const issuedAt = Math.floor((now - 7 * 24 * 60 * 60 * 1000) / 1000);
const signed = (claims) => {
  const { exp, ...payload } = claims;
  return jwt.sign(payload, secret, { issuer: "bookdine-api", audience: "bookdine-restaurant", expiresIn: "1s" });
};

test("new login claims carry Remember Me intent without changing the access-token expiry policy", () => {
  const claims = createAuthSessionClaims({ userId: "user-1", role: "STAFF", rememberMe: true, sessionStartedAt: issuedAt });
  const token = jwt.sign(claims, secret, { issuer: "bookdine-api", audience: "bookdine-restaurant", expiresIn: "15m" });
  const decoded = jwt.decode(token);
  assert.equal(decoded.remember_me, true);
  assert.equal(decoded.session_started_at, issuedAt);
  assert.ok(decoded.exp - decoded.iat <= 15 * 60);
});

test("a valid persistent session can refresh after its short access token expires", () => {
  const claims = { ...createAuthSessionClaims({ userId: "user-1", role: "STAFF", rememberMe: true, sessionStartedAt: issuedAt }), iat: issuedAt, exp: issuedAt + 1 };
  const token = signed(claims);
  assert.deepEqual(readRefreshSessionClaims({ accessToken: token, secret, now }), { rememberMe: true, sessionStartedAt: issuedAt, userId: "user-1" });
});

test("persistent sessions are rejected at the 30-day maximum", () => {
  const startedAt = Math.floor(now / 1000) - REMEMBER_ME_MAX_AGE_SECONDS;
  assert.throws(() => assertRememberMeSessionAge({ remember_me: true, session_started_at: startedAt }, now), { code: "SESSION_MAX_AGE_EXCEEDED", statusCode: 401 });
});

test("Remember Me off sessions are not subject to the persistent-session age limit", () => {
  const startedAt = Math.floor(now / 1000) - REMEMBER_ME_MAX_AGE_SECONDS - 1;
  assert.deepEqual(assertRememberMeSessionAge({ remember_me: false, session_started_at: startedAt }, now), { rememberMe: false, sessionStartedAt: startedAt });
});

test("refresh rejects tampered, missing, or legacy unsigned session-age policy claims", () => {
  const missingPolicy = signed({ sub: "user-1", token_type: "access", role: "STAFF", iat: issuedAt, exp: issuedAt + 1 });
  assert.throws(() => readRefreshSessionClaims({ accessToken: missingPolicy, secret, now }), { code: "INVALID_REFRESH_SESSION" });
  assert.throws(() => readRefreshSessionClaims({ accessToken: "bad.token.value", secret, now }), { code: "INVALID_REFRESH_SESSION" });
});
