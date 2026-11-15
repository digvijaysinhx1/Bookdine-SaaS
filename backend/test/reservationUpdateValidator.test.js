import test from "node:test";
import assert from "node:assert/strict";
import { validateReservationUpdate } from "../src/validators/reservation.validator.js";

const validBody = (guests) => ({
  guest_name: "Guest Example",
  phone_number: "+14155550123",
  email: "guest@example.com",
  guests,
  date: "2026-11-20",
  slot: "18:00",
  special_notes: "",
  table_id: "2",
});

const runValidator = (body) => new Promise((resolve) => {
  const req = { body };
  validateReservationUpdate(req, {}, (error) => resolve({ req, error }));
});

test("reservation update accepts integer guest counts and normalizes table ids", async () => {
  const { req, error } = await runValidator(validBody("6"));
  assert.equal(error, undefined);
  assert.equal(req.body.guests, 6);
  assert.equal(req.body.table_id, 2);
});

test("reservation update rejects fractional guest counts with a clear validation error", async () => {
  const { error } = await runValidator(validBody("6.5"));
  assert.equal(error.statusCode, 400);
  assert.equal(error.code, "INVALID_GUEST_COUNT");
});
