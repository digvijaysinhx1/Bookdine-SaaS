import test from "node:test";
import assert from "node:assert/strict";
import { isRememberMeSessionExpired, REMEMBER_ME_MAX_AGE_MS } from "./sessionPolicy.js";

const token = (claims) => `header.${btoa(JSON.stringify(claims)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")}.signature`;

test("Remember Me sessions remain valid before the 30-day boundary", () => {
  const now = Date.UTC(2026, 10, 14);
  const startedAt = Math.floor((now - REMEMBER_ME_MAX_AGE_MS + 1000) / 1000);
  assert.equal(isRememberMeSessionExpired(token({ remember_me: true, session_started_at: startedAt }), true, now), false);
});

test("Remember Me sessions require login at or beyond the 30-day boundary", () => {
  const now = Date.UTC(2026, 10, 14);
  const startedAt = Math.floor((now - REMEMBER_ME_MAX_AGE_MS) / 1000);
  assert.equal(isRememberMeSessionExpired(token({ remember_me: true, session_started_at: startedAt }), true, now), true);
});

test("Remember Me off does not create a custom maximum-age session", () => {
  assert.equal(isRememberMeSessionExpired("invalid", false, Date.now()), false);
});

test("a persistent session without signed age claims requires fresh authentication", () => {
  assert.equal(isRememberMeSessionExpired(token({ remember_me: false }), true, Date.now()), true);
});
