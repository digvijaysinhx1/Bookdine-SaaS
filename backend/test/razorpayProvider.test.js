import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRazorpayProvider, razorpayConfigurationStatus } from "../src/services/payment/razorpayProvider.js";

test("Razorpay provider requires matching test-mode credentials and validates signatures", () => {
  const keySecret = "test-secret";
  const client = {
    orders: { create: async () => ({}), fetch: async () => ({}), fetchPayments: async () => ({}), all: async () => ({ items: [] }) },
    payments: { fetch: async () => ({}) },
  };
  const provider = createRazorpayProvider({ environment: { RAZORPAY_MODE: "test", RAZORPAY_KEY_ID: "rzp_test_example", RAZORPAY_KEY_SECRET: keySecret }, client });
  assert.equal(Object.hasOwn(provider, "keySecret"), false);
  const signature = createHmac("sha256", keySecret).update("order_test_123|pay_test_123").digest("hex");
  assert.equal(provider.verifyPayment("order_test_123", "pay_test_123", signature), true);
  assert.equal(provider.verifyPayment("order_test_123", "pay_test_123", "0".repeat(64)), false);
  assert.throws(() => createRazorpayProvider({ environment: { RAZORPAY_MODE: "test", RAZORPAY_KEY_ID: "rzp_live_example", RAZORPAY_KEY_SECRET: keySecret }, client }), { code: "PAYMENT_PROVIDER_NOT_CONFIGURED" });
  assert.throws(() => createRazorpayProvider({ environment: {}, client }), { code: "PAYMENT_PROVIDER_NOT_CONFIGURED" });
  assert.deepEqual(razorpayConfigurationStatus({ RAZORPAY_MODE: "test", RAZORPAY_KEY_ID: "rzp_live_example", RAZORPAY_KEY_SECRET: keySecret }), { configured: false, mode: "test", hasKeyId: true, hasKeySecret: true, keyModeMatches: false });
  assert.deepEqual(razorpayConfigurationStatus({ RAZORPAY_MODE: "test", RAZORPAY_KEY_ID: "rzp_test_example", RAZORPAY_KEY_SECRET: keySecret }), { configured: true, mode: "test", hasKeyId: true, hasKeySecret: true, keyModeMatches: true });
  assert.deepEqual(razorpayConfigurationStatus({ RAZORPAY_MODE: "test" }), { configured: false, mode: "test", hasKeyId: false, hasKeySecret: false, keyModeMatches: false });
});
