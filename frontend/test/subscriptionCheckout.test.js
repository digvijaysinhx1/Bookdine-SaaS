import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionCheckout, verifySubscriptionPayment } from "../src/services/subscriptionService.js";
import { acquireSubscriptionCheckoutLock, initialSubscriptionCheckoutState, isSubscriptionCheckoutBusy, subscriptionCheckoutReducer } from "../src/utils/subscriptionCheckout.js";

test("checkout UI stays processing until the backend reports a captured payment", () => {
  let state = subscriptionCheckoutReducer(initialSubscriptionCheckoutState, { type: "checkout_started" });
  assert.equal(state.status, "creating");
  assert.equal(isSubscriptionCheckoutBusy(state.status), true);
  state = subscriptionCheckoutReducer(state, { type: "checkout_opened" });
  assert.equal(state.status, "open");
  state = subscriptionCheckoutReducer(state, { type: "verification_started" });
  assert.equal(state.status, "verifying");
  state = subscriptionCheckoutReducer(state, { type: "verification_result", status: "authorized" });
  assert.equal(state.status, "pending");
  assert.match(state.message, /still being confirmed/i);
  state = subscriptionCheckoutReducer(state, { type: "verification_result", status: "captured" });
  assert.equal(state.status, "succeeded");
  assert.match(state.message, /subscription is active/i);
});

test("checkout failure and dismissal preserve safe UI states", () => {
  let state = subscriptionCheckoutReducer(initialSubscriptionCheckoutState, { type: "checkout_failed", message: "Checkout unavailable" });
  assert.equal(state.status, "failed");
  assert.equal(state.message, "Checkout unavailable");
  state = subscriptionCheckoutReducer(state, { type: "checkout_started" });
  state = subscriptionCheckoutReducer(state, { type: "checkout_dismissed" });
  assert.equal(state.status, "idle");
});

test("checkout lock prevents a second create call while checkout is starting or open", () => {
  const lock = { current: false };
  assert.equal(acquireSubscriptionCheckoutLock(lock), true);
  assert.equal(acquireSubscriptionCheckoutLock(lock), false);
  assert.equal(lock.current, true);
  lock.current = false;
  assert.equal(acquireSubscriptionCheckoutLock(lock), true);
});

test("checkout and verification API calls send only trusted request fields", async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ success: true, data: { key_id: "rzp_test_public", status: "captured" } }) };
  };
  try {
    await createSubscriptionCheckout("restaurant-token", { plan_slug: "growth", billing_interval: "monthly", checkout_request_id: "request-id" });
    await verifySubscriptionPayment("restaurant-token", { razorpay_order_id: "order-id", razorpay_payment_id: "payment-id", razorpay_signature: "signature" });
    assert.equal(calls[0].url.endsWith("/subscription/checkout"), true);
    assert.deepEqual(JSON.parse(calls[0].options.body), { plan_slug: "growth", billing_interval: "monthly", checkout_request_id: "request-id" });
    assert.equal(calls[0].options.headers.Authorization, "Bearer restaurant-token");
    assert.equal(calls[1].url.endsWith("/subscription/payments/verify"), true);
    assert.deepEqual(JSON.parse(calls[1].options.body), { razorpay_order_id: "order-id", razorpay_payment_id: "payment-id", razorpay_signature: "signature" });
  } finally { globalThis.fetch = previousFetch; }
});
