import test from "node:test";
import assert from "node:assert/strict";
import { validateEmail, validateNewPassword } from "../src/utils/validation.js";

test("password recovery email validation accepts a valid address and rejects malformed input", () => {
  assert.equal(validateEmail("owner@example.com"), "");
  assert.equal(validateEmail("not-an-email"), "Please enter a valid email address.");
  assert.equal(validateEmail("  "), "Email is required.");
});

test("password recovery applies the existing eight character minimum", () => {
  assert.equal(validateNewPassword(""), "Password is required.");
  assert.equal(validateNewPassword("short7!"), "Password must be at least 8 characters.");
  assert.equal(validateNewPassword("long-enough-password"), "");
});
