import test from "node:test";
import assert from "node:assert/strict";
import { toDatabaseReservationStatus } from "../src/utils/reservationStatus.js";

test("database reservation status writes use the supported lowercase values", () => {
  for (const status of ["PENDING", "CONFIRMED", "COMPLETED", "SEATED", "CANCELLED", "NO_SHOW"]) {
    assert.equal(toDatabaseReservationStatus(status), status.toLowerCase());
  }
  assert.throws(() => toDatabaseReservationStatus("canceled"), /Unsupported reservation status/);
});
