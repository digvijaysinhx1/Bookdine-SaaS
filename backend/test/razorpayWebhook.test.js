import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRazorpayWebhookService, verifyRazorpayWebhookSignature } from "../src/services/payment/razorpayWebhook.service.js";

const secret = "webhook_test_secret";
const payment = { id: "7a5de5fb-7a3d-4c77-b52f-7a1b2098bbde", tenant_id: "8d2fff74-1f88-4adf-9669-ff692a792053", subscription_id: "8f1f81fa-4645-4612-a22c-1ce5445b4c47", provider: "razorpay", provider_order_id: "order_12345678", provider_payment_id: null, amount_minor: 199900, currency: "INR", status: "pending", plan_id: 2, billing_interval: "monthly" };
const event = (type = "payment.captured", change = {}) => ({ id: "evt_abc123", event: type, payload: { payment: { entity: { id: "pay_12345678", order_id: "order_12345678", amount: 199900, currency: "INR", status: type === "payment.captured" ? "captured" : "failed", method: "upi", created_at: 1784232000, ...change } } } });
const signed = (body) => ({ raw: Buffer.from(JSON.stringify(body)), signature: createHmac("sha256", secret).update(JSON.stringify(body)).digest("hex") });
const mockDb = () => ({ calls: [], from(table) { assert.equal(table, "payments"); return { select() { return this; }, eq(key, value) { this[key] = value; return this; }, maybeSingle: async () => ({ data: payment, error: null }) }; }, async rpc(name, args) { this.calls.push({ name, args }); return { data: { duplicate: this.calls.length > 1 }, error: null }; } });

test("webhook signature verifies exact raw bytes and rejects missing or invalid signatures", () => {
  const { raw, signature } = signed(event());
  assert.equal(verifyRazorpayWebhookSignature(raw, signature, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(raw, "0".repeat(64), secret), false);
  assert.equal(verifyRazorpayWebhookSignature(raw, undefined, secret), false);
  assert.equal(verifyRazorpayWebhookSignature(Buffer.from("{} "), signature, secret), false);
});

test("invalid payload and unsupported events are handled safely", async () => {
  const db = mockDb(); const service = createRazorpayWebhookService({ db, secret });
  const malformed = signed({ id: "evt_abc123", event: "payment.captured", payload: {} });
  assert.equal((await service.process(malformed.raw, malformed.signature)).status, "invalid_payload");
  const unknown = signed({ id: "evt_unknown", event: "subscription.activated", payload: {} });
  assert.equal((await service.process(unknown.raw, unknown.signature)).status, "ignored");
  assert.equal(db.calls[0].name, "record_razorpay_webhook_event");
});

test("capture and failure events use the atomic webhook processing RPC", async () => {
  const db = mockDb(); const service = createRazorpayWebhookService({ db, secret, logger: { error() {} } });
  const captured = signed(event());
  assert.equal((await service.process(captured.raw, captured.signature)).status, "processed");
  assert.equal(db.calls[0].name, "process_razorpay_webhook_event");
  assert.equal(db.calls[0].args.p_payment_record_id, payment.id);
  const failedBody = event("payment.failed"); failedBody.id = "evt_failed";
  const failed = signed(failedBody);
  await service.process(failed.raw, failed.signature);
  assert.equal(db.calls[1].args.p_event_type, "payment.failed");
});

test("amount and currency mismatches do not enter the payment transaction", async () => {
  const db = mockDb(); const service = createRazorpayWebhookService({ db, secret });
  const mismatch = signed(event("payment.captured", { amount: 1 }));
  assert.equal((await service.process(mismatch.raw, mismatch.signature)).status, "rejected");
  assert.equal(db.calls[0].name, "record_razorpay_webhook_event");
  assert.equal(db.calls[0].args.p_status, "rejected");
});

test("duplicate event processing is acknowledged without repeat side effects", async () => {
  const db = mockDb();
  db.rpc = async function (name, args) { this.calls.push({ name, args }); return { data: { duplicate: true }, error: null }; };
  const service = createRazorpayWebhookService({ db, secret }); const capture = signed(event());
  assert.equal((await service.process(capture.raw, capture.signature)).status, "duplicate");
  assert.equal(db.calls.length, 1);
});
