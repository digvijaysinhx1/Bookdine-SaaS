import test from "node:test";
import assert from "node:assert/strict";
import { validateRegisterRequest } from "../src/validators/auth.validator.js";

const input = (overrides = {}) => ({ body: { owner_name: "Owner", owner_email: "owner@example.com", owner_phone: "+919876543210", password: "password123", restaurant_name: "Cafe", restaurant_phone: "+919876543210", restaurant_address: "Main road", ...overrides } });

test("registration preserves a valid selected plan and billing interval", () => {
  const req = input({ plan_slug: "growth", billing_interval: "yearly" });
  validateRegisterRequest(req, {}, (error) => { assert.equal(error, undefined); });
  assert.equal(req.body.plan_slug, "growth");
  assert.equal(req.body.billing_interval, "yearly");
});

test("registration defaults to Starter monthly and rejects Enterprise self-service signup", () => {
  const req = input();
  validateRegisterRequest(req, {}, (error) => { assert.equal(error, undefined); });
  assert.equal(req.body.plan_slug, "starter");
  assert.equal(req.body.billing_interval, "monthly");
  validateRegisterRequest(input({ plan_slug: "enterprise" }), {}, (error) => { assert.equal(error.code, "INVALID_SIGNUP_PLAN"); });
});
