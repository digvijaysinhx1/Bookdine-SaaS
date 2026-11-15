import test from "node:test";
import assert from "node:assert/strict";
import { createEmailDeliveryService } from "../src/services/emailDelivery.service.js";
import { createResendProvider, getEmailProviderConfigurationStatus } from "../src/services/emailProvider.service.js";
import { createReservationEmailData, renderReservationEmail } from "../src/services/emailTemplates/reservationEmails.js";
import { createDomainEventService } from "../src/services/domainEvents.service.js";

const reservation = {
  customer_name: "<Guest>", customer_email: "guest@example.com", guests: 3,
  reservation_date: "2026-11-15", start_time: "19:30:00", status: "confirmed",
  customer_reference: "public-reference", tenant_tables: { table_number: "T4" },
};
const restaurant = { id: 42, name: "Cafe North", slug: "cafe-north", email: "owner@example.com", address: "12 Main St", phone: "+911234567890" };

test("customer email includes public booking data and no internal tenant identifier", () => {
  const data = createReservationEmailData({ reservation, restaurant, publicAppUrl: "https://bookdine.example" });
  const email = renderReservationEmail({ template: "reservation.confirmed", data });
  assert.match(email.subject, /Cafe North/);
  assert.match(email.text, /November 15, 2026/);
  assert.match(email.text, /7:30 PM/);
  assert.match(email.text, /public-reference/);
  assert.match(email.text, /manage\/cafe-north/);
  assert.match(email.text, /reference=public-reference/);
  assert.doesNotMatch(email.html, /<Guest>/);
  assert.doesNotMatch(JSON.stringify(email), /tenant_id|42/);
});

test("Resend adapter sends backend key and idempotency header, and reports provider failure without secrets", async () => {
  let request;
  const provider = createResendProvider({
    environment: { EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test-secret", EMAIL_FROM_ADDRESS: "mail@example.com", EMAIL_FROM_NAME: "Bookdine" },
    fetchImpl: async (url, options) => { request = { url, options }; return { ok: true, json: async () => ({ id: "provider-id" }) }; },
  });
  assert.deepEqual(await provider.send({ to: "guest@example.com", subject: "Confirmed", html: "<p>ok</p>", text: "ok", idempotencyKey: "delivery-key" }), { id: "provider-id" });
  assert.equal(request.options.headers.Authorization, "Bearer test-secret");
  assert.equal(request.options.headers["Idempotency-Key"], "delivery-key");
  assert.equal(request.url, "https://api.resend.com/emails");
  const failedProvider = createResendProvider({ environment: { EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test-secret", EMAIL_FROM_ADDRESS: "mail@example.com" }, fetchImpl: async () => ({ ok: false, status: 429, clone: () => ({ json: async () => ({ name: "rate_limit_exceeded" }) }) }) });
  await assert.rejects(failedProvider.send({ to: "guest@example.com", subject: "x", html: "x", text: "x", idempotencyKey: "key" }), (error) => error.retryable === true && !error.message.includes("test-secret"));
});

test("existing EMAIL_FROM backend setting is accepted as the sender address without weakening required configuration", async () => {
  const config = { EMAIL_PROVIDER: " Resend ", RESEND_API_KEY: "test-secret", EMAIL_FROM: "Bookdine<mail@example.com>" };
  assert.deepEqual(getEmailProviderConfigurationStatus(config), { provider: "resend", resendApiKeyConfigured: true, fromAddressConfigured: true });
  let body;
  const provider = createResendProvider({ environment: config, fetchImpl: async (_url, options) => { body = JSON.parse(options.body); return { ok: true, json: async () => ({ id: "provider-id" }) }; } });
  await provider.send({ to: "guest@example.com", subject: "Confirmed", html: "ok", text: "ok", idempotencyKey: "email-key" });
  assert.equal(body.from, "Bookdine <mail@example.com>");
  assert.deepEqual(getEmailProviderConfigurationStatus({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "", EMAIL_FROM: "Bookdine<mail@example.com>" }), { provider: "resend", resendApiKeyConfigured: false, fromAddressConfigured: true });
  const unconfigured = createResendProvider({ environment: { EMAIL_PROVIDER: "resend", EMAIL_FROM: "Bookdine<mail@example.com>" } });
  await assert.rejects(unconfigured.send({ to: "guest@example.com", subject: "x", html: "x", text: "x", idempotencyKey: "key" }), (error) => error.code === "EMAIL_PROVIDER_NOT_CONFIGURED" && error.retryable === false);
});

test("Resend sender verification errors stay distinct from missing provider configuration", async () => {
  const provider = createResendProvider({
    environment: { EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test-secret", EMAIL_FROM_ADDRESS: "mail@example.com" },
    fetchImpl: async () => ({ ok: false, status: 422, clone: () => ({ json: async () => ({ name: "validation_error", message: "The sender domain is not verified" }) }) }),
  });
  await assert.rejects(provider.send({ to: "guest@example.com", subject: "x", html: "x", text: "x", idempotencyKey: "key" }), (error) => error.code === "EMAIL_SENDER_NOT_VERIFIED" && error.retryable === false && !error.message.includes("example.com"));
});

test("outbox uses a deterministic per-event, template, recipient idempotency key", async () => {
  const rows = [];
  const db = { from: () => ({ upsert: async (row) => { rows.push(row); return { error: null }; } }) };
  const service = createEmailDeliveryService({ db, send: async () => ({}), logger: { error() {} } });
  await service.enqueue({ tenantId: 42, eventKey: "event-key", template: "reservation.confirmed", recipient: "Guest@Example.com", data: { restaurantName: "Cafe North" } });
  await service.enqueue({ tenantId: 42, eventKey: "event-key", template: "reservation.confirmed", recipient: "guest@example.com", data: { restaurantName: "Cafe North" } });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].idempotency_key, rows[1].idempotency_key);
  assert.equal(rows[0].recipient, "guest@example.com");
});

test("provider failure leaves reservation-independent delivery retry state", async () => {
  let update;
  const db = {
    rpc: async () => ({ data: [{ id: 7, idempotency_key: "key", template: "reservation.confirmed", recipient: "guest@example.com", payload: { restaurantName: "Cafe North" }, attempts: 1 }], error: null }),
    from: () => ({ update: (values) => { update = values; return { eq: async () => ({ error: null }) }; } }),
  };
  const service = createEmailDeliveryService({ db, send: async () => { throw Object.assign(new Error("temporary"), { retryable: true, code: "ECONNRESET" }); }, logger: { error() {} } });
  await service.processBatch();
  assert.equal(update.status, "pending");
  assert.equal(update.last_error_code, "ECONNRESET");
  assert.ok(update.next_attempt_at);
  assert.equal(update.leased_until, null);
});

test("non-retryable provider errors are marked failed without violating outbox constraints", async () => {
  let update;
  const db = {
    rpc: async () => ({ data: [{ id: 8, idempotency_key: "key", template: "reservation.confirmed", recipient: "guest@example.com", payload: { restaurantName: "Cafe North" }, attempts: 1 }], error: null }),
    from: () => ({ update: (values) => { update = values; return { eq: async () => ({ error: null }) }; } }),
  };
  const service = createEmailDeliveryService({ db, send: async () => { throw Object.assign(new Error("provider validation failed"), { retryable: false, code: "EMAIL_SENDER_NOT_VERIFIED" }); }, logger: { error() {} } });
  await service.processBatch();
  assert.equal(update.status, "failed");
  assert.ok(update.next_attempt_at);
  assert.equal(update.last_error_code, "EMAIL_SENDER_NOT_VERIFIED");
  assert.equal(update.leased_until, null);
});

test("successful reservation domain events enqueue the right customer and owner email types", async () => {
  const queued = [];
  const db = { from: (table) => table === "audit_logs"
    ? { insert: async () => ({ error: null }) }
    : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...restaurant, email_confirmation: true }, error: null }) }) }) } };
  const events = createDomainEventService({ db, enqueueEmail: async (message) => queued.push(message), });
  const cases = [
    ["reservation.created", "reservation.confirmed", "restaurant.reservation.created"],
    ["reservation.updated", "reservation.updated", "restaurant.reservation.updated"],
    ["reservation.cancelled", "reservation.cancelled", "restaurant.reservation.cancelled"],
  ];
  for (const [action, customerTemplate, restaurantTemplate] of cases) {
    await events.emit({ tenantId: 42, action, resourceType: "reservation", resourceId: 8, after: { status: "confirmed" }, reservationEmail: reservation });
    assert.deepEqual(queued.slice(-2).map((item) => item.template), [customerTemplate, restaurantTemplate]);
    assert.equal(queued.at(-2).recipient, reservation.customer_email);
    assert.equal(queued.at(-1).recipient, restaurant.email);
  }
});

test("guest confirmation preference does not disable transactional updates or restaurant email", async () => {
  const queued = [];
  const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...restaurant, email_confirmation: false }, error: null }) }) }) }) };
  const events = createDomainEventService({ db, enqueueEmail: async (message) => queued.push(message), logger: { error() {} } });
  await events.emit({ tenantId: 42, action: "reservation.created", resourceType: "reservation", resourceId: 8, after: {}, reservationEmail: reservation });
  assert.deepEqual(queued.map((item) => item.template), ["restaurant.reservation.created"]);
  queued.length = 0;
  await events.emit({ tenantId: 42, action: "reservation.cancelled", resourceType: "reservation", resourceId: 8, before: {}, after: {}, reservationEmail: reservation });
  assert.deepEqual(queued.map((item) => item.template), ["reservation.cancelled", "restaurant.reservation.cancelled"]);
});

test("disabled email_confirmation entitlement suppresses customer email but preserves restaurant email", async () => {
  const queued = [];
  const db = { from: (table) => table === "audit_logs"
    ? { insert: async () => ({ error: null }) }
    : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...restaurant, email_confirmation: true }, error: null }) }) }) } };
  const events = createDomainEventService({ db, emailConfirmationEnabled: async () => false, enqueueEmail: async (message) => queued.push(message), logger: { error() {} } });
  await events.emit({ tenantId: 42, action: "reservation.created", resourceType: "reservation", resourceId: 8, after: {}, reservationEmail: reservation });
  assert.deepEqual(queued.map((item) => item.template), ["restaurant.reservation.created"]);
});

test("email enqueue failure is logged safely and does not fail the completed business event", async () => {
  const logs = [];
  const db = { from: (table) => table === "audit_logs"
    ? { insert: async () => ({ error: null }) }
    : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...restaurant, email_confirmation: true }, error: null }) }) }) } };
  const events = createDomainEventService({
    db,
    enqueueEmail: async () => { throw Object.assign(new Error("do not log provider secrets"), { code: "OUTBOX_UNAVAILABLE" }); },
    logger: { error: (...args) => logs.push(args) },
  });
  await assert.doesNotReject(events.emit({ tenantId: "tenant-1", action: "reservation.created", resourceType: "reservation", resourceId: "reservation-1", after: {}, reservationEmail: reservation }));
  assert.equal(logs.length, 1);
  assert.equal(logs[0][1].code, "OUTBOX_UNAVAILABLE");
  assert.doesNotMatch(JSON.stringify(logs), /do not log provider secrets/);
});
