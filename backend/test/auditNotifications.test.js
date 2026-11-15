import test from "node:test";
import assert from "node:assert/strict";
import { createEventIdempotencyKey } from "../src/services/domainEvents.service.js";
import { getTenantAuditLogs } from "../src/services/auditLog.service.js";
import { getNotificationRecipient } from "../src/controllers/notification.controller.js";

test("notification idempotency key is stable for the same domain event", () => {
  const event = { event: "reservation.created", resourceType: "reservation", resourceId: "reservation-1", after: { guests: 4, date: "2026-11-09" } };
  assert.equal(createEventIdempotencyKey(event), createEventIdempotencyKey(event));
  assert.notEqual(createEventIdempotencyKey(event), createEventIdempotencyKey({ ...event, after: { ...event.after, guests: 5 } }));
});

test("tenant audit service rejects another tenant before querying logs", async () => {
  await assert.rejects(
    getTenantAuditLogs({ tenantId: "tenant-a", user: { tenant_id: "tenant-b" } }),
    { statusCode: 403, code: "TENANT_FORBIDDEN" }
  );
});

test("notification context always uses the authenticated recipient, not request values", () => {
  assert.deepEqual(getNotificationRecipient({ user: { id: "restaurant-user", tenant_id: "tenant-a" }, body: { recipient_user_id: "other-user" } }), {
    recipientType: "restaurant_user",
    recipientId: "restaurant-user",
  });
  assert.deepEqual(getNotificationRecipient({ platformAdmin: { id: "platform-admin" }, body: { recipient_user_id: "other-admin" } }), {
    recipientType: "platform_admin",
    recipientId: "platform-admin",
  });
});
