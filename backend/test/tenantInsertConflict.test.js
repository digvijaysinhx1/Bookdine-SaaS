import test from "node:test";
import assert from "node:assert/strict";
import { classifyTenantUniqueViolation, tenantInsertConflict } from "../src/utils/tenantInsertConflict.js";

test("tenant registration retries slug collisions without confusing phone collisions", () => {
  assert.equal(classifyTenantUniqueViolation({ code: "23505", message: "duplicate key value violates unique constraint \"tenants_slug_key\"" }), "slug");
  assert.equal(classifyTenantUniqueViolation({ code: "23505", message: "duplicate key value violates unique constraint \"tenants_phone_key\"" }), "phone");
  assert.equal(classifyTenantUniqueViolation({ code: "23505", message: "duplicate key value violates unique constraint \"tenants_email_key\"" }), "email");
});

test("duplicate tenant contacts return safe actionable conflicts", () => {
  assert.equal(tenantInsertConflict("phone").code, "DUPLICATE_RESTAURANT_PHONE");
  assert.equal(tenantInsertConflict("email").code, "DUPLICATE_RESTAURANT_EMAIL");
  assert.equal(classifyTenantUniqueViolation({ code: "23505", message: "duplicate key value violates unique constraint \"some_other_constraint\"" }), "duplicate");
  assert.equal(classifyTenantUniqueViolation({ code: "08006", message: "connection failure" }), null);
});
