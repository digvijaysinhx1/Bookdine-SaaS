import test from "node:test";
import assert from "node:assert/strict";
import { requestManagementOtp, verifyManagementOtp, getManagedReservation, updateManagedReservation, cancelManagedReservation, revokeManagementSession } from "./widgetService.js";

test("reservation management uses phone OTP then reservation-scoped session routes", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ success: true, data: { token: "session-token" } }) };
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  await requestManagementOtp("cafe", { reference: "reservation-reference", contact_phone: "+14155552671" });
  await verifyManagementOtp("cafe", { reference: "reservation-reference", contact_phone: "+14155552671", request_id: "request-id", otp: "123456" });
  await getManagedReservation("cafe", "session-token");
  await updateManagedReservation("cafe", "session-token", { guests: 3 });
  await cancelManagedReservation("cafe", "session-token");
  await revokeManagementSession("cafe", "session-token");

  assert.equal(requests[0].options.method, "POST");
  assert.deepEqual(JSON.parse(requests[0].options.body), { reference: "reservation-reference", contact_phone: "+14155552671" });
  assert.equal(requests[1].url.endsWith("/manage/verify"), true);
  assert.equal(requests[2].options.headers.Authorization, "Bearer session-token");
  assert.equal(requests[3].options.method, "PATCH");
  assert.equal(requests[4].options.method, "DELETE");
  assert.equal(requests[5].url.endsWith("/manage/revoke"), true);
});
