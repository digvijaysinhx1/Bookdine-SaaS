import test from "node:test";
import assert from "node:assert/strict";
import { createManagementSession, getManagementSession, revokeManagementSession, MANAGEMENT_SESSION_TTL_SECONDS } from "../src/services/reservationManagementSession.service.js";

test("management session is opaque, scoped to one reservation and expires within 30 minutes", async () => {
  const session = await createManagementSession({ tenantId: "tenant-a", reservationId: "reservation-a", phoneNumber: "+14155552671" });
  assert.equal(session.expires_in, MANAGEMENT_SESSION_TTL_SECONDS);
  assert.ok(session.token.length >= 40);
  const stored = await getManagementSession(session.token);
  assert.equal(stored.tenantId, "tenant-a");
  assert.equal(stored.reservationId, "reservation-a");
  assert.notEqual(stored.phoneHash, "+14155552671");
  await assert.rejects(getManagementSession("invalid"), (error) => error.code === "MANAGEMENT_SESSION_EXPIRED");
  await revokeManagementSession(session.token);
  await assert.rejects(getManagementSession(session.token), (error) => error.code === "MANAGEMENT_SESSION_EXPIRED");
});
