import test from "node:test";
import assert from "node:assert/strict";
import { createRateLimit } from "../src/middlewares/rateLimit.middleware.js";

const invoke = async (middleware, req) => {
  let error;
  let continued = false;
  const headers = {};
  await middleware(req, { setHeader: (name, value) => { headers[name] = value; } }, (value) => {
    error = value;
    continued = !value;
  });
  return { error, continued, headers };
};

test("sensitive endpoint limiter returns 429 after the configured local development limit", async () => {
  const limiter = createRateLimit({ name: "test-auth-throttle", limit: 1, window: "30 s", key: (req) => req.ip });
  assert.equal((await invoke(limiter, { ip: "198.51.100.20" })).continued, true);
  const limited = await invoke(limiter, { ip: "198.51.100.20" });
  assert.equal(limited.error.statusCode, 429);
  assert.equal(limited.error.code, "RATE_LIMITED");
  assert.equal(limited.headers["Retry-After"], "30");
});

test("sensitive endpoint limiter fails closed in production when Redis is not configured", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const limiter = createRateLimit({ name: "test-production-throttle", limit: 10, window: "1 m", key: (req) => req.ip });
    const result = await invoke(limiter, { ip: "198.51.100.21" });
    assert.equal(result.error.statusCode, 503);
    assert.equal(result.error.code, "RATE_LIMIT_UNAVAILABLE");
  } finally {
    if (previous == null) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test("reservation creation and management use independent rate-limit namespaces", async () => {
  const create = createRateLimit({ name: "reservation-create-isolation-test", limit: 1, window: "1 m", key: (req) => req.ip });
  const manage = createRateLimit({ name: "reservation-manage-isolation-test", limit: 1, window: "1 m", key: (req) => req.ip });
  const req = { ip: "198.51.100.22" };
  assert.equal((await invoke(create, req)).continued, true);
  assert.equal((await invoke(create, req)).error.code, "RATE_LIMITED");
  assert.equal((await invoke(manage, req)).continued, true);
});
