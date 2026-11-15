import test from "node:test";
import assert from "node:assert/strict";
import { ROLES, RESTAURANT_ROLES } from "../src/config/roles.js";
import roleMiddleware from "../src/middlewares/role.middleware.js";
import { createTenantMiddleware } from "../src/middlewares/tenant.middleware.js";
import {
  assertCustomerManagementWindow,
  assertTableAssignmentAvailable,
} from "../src/services/reservation.service.js";

const reservation = { reservation_date: "2026-11-15", start_time: "20:00:00" };
const localTime = (hour, minute) => new Date(2026, 10, 15, hour, minute);

test("customer reservation update before the one-hour cutoff remains allowed", () => {
  assert.doesNotThrow(() => assertCustomerManagementWindow({ actorType: "customer", reservation, now: localTime(18, 59) }));
});

test("customer reservation update inside the one-hour cutoff remains blocked", () => {
  assert.throws(() => assertCustomerManagementWindow({ actorType: "customer", reservation, now: localTime(19, 30) }), { code: "UPDATE_WINDOW_CLOSED" });
});

test("restaurant dashboard update inside the one-hour cutoff is not blocked by customer policy", () => {
  assert.doesNotThrow(() => assertCustomerManagementWindow({ actorType: "restaurant_user", reservation, now: localTime(19, 30) }));
});

test("owner and staff roles are authorized by the reservation route role policy", async () => {
  const authorize = roleMiddleware(RESTAURANT_ROLES);
  for (const role of [ROLES.RESTAURANT_ADMIN, ROLES.STAFF]) {
    let error;
    authorize({ user: { role } }, {}, (nextError) => { error = nextError; });
    assert.equal(error, undefined);
  }
});

test("a user without a restaurant role is rejected", () => {
  let error;
  roleMiddleware(RESTAURANT_ROLES)({ user: { role: "CUSTOMER" } }, {}, (nextError) => { error = nextError; });
  assert.equal(error?.code, "ROLE_FORBIDDEN");
});

test("cross-tenant reservation requests remain rejected by tenant middleware", async () => {
  const middleware = createTenantMiddleware({ from: () => { throw new Error("DB should not be queried for a cross-tenant request"); } });
  let error;
  await middleware({ user: { tenant_id: 12 }, body: { tenant_id: 13 }, headers: {} }, {}, (nextError) => { error = nextError; });
  assert.equal(error?.code, "TENANT_FORBIDDEN");
});

test("dashboard table assignment still rejects a conflicting reservation", () => {
  assert.throws(() => assertTableAssignmentAvailable({ table: { id: 7, capacity: 4, status: "available" }, guests: 4, overlaps: [{ table_id: 7 }] }), { code: "TABLE_UNAVAILABLE" });
});

test("dashboard table assignment still rejects insufficient table capacity", () => {
  assert.throws(() => assertTableAssignmentAvailable({ table: { id: 7, capacity: 2, status: "available" }, guests: 4, overlaps: [] }), { code: "INVALID_TABLE_ASSIGNMENT" });
});
