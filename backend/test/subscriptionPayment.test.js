import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionPaymentService } from "../src/services/payment/subscriptionPayment.service.js";
import roleMiddleware from "../src/middlewares/role.middleware.js";
import { ROLES } from "../src/config/roles.js";

const tenantId = "f3b370ef-7c46-4453-9045-8abf38ac1001";
const ownerId = "2eec9bd3-fc1a-48c9-ac76-cc0f6523f100";
const subscriptionId = "522425bc-44a6-4a20-93ef-c1279ef1db83";
const checkoutId = "a59ee67f-a6cb-4232-9d93-5404206ef7cf";
const plans = [
  { id: 1, name: "Starter", slug: "starter", is_active: true },
  { id: 2, name: "Growth", slug: "growth", is_active: true },
  { id: 3, name: "Enterprise", slug: "enterprise", is_active: true },
];
const baseTables = {
  subscriptions: [{ id: subscriptionId, tenant_id: tenantId, plan_id: 1, status: "active", billing_interval: "monthly", provider_customer_reference: null, plans: plans[0] }],
  plans,
  plan_pricing: [
    { plan_id: 1, billing_interval: "monthly", amount_minor: 79900, currency: "INR", is_custom: false, is_active: true },
    { plan_id: 2, billing_interval: "monthly", amount_minor: 199900, currency: "INR", is_custom: false, is_active: true },
    { plan_id: 2, billing_interval: "yearly", amount_minor: 1999000, currency: "INR", is_custom: false, is_active: true },
    { plan_id: 3, billing_interval: "custom", amount_minor: null, currency: "INR", is_custom: true, is_active: true },
  ],
  plan_entitlements: [
    ...["max_tables", "max_staff", "max_locations", "max_monthly_reservations"].map((entitlement_key) => ({ plan_id: 1, entitlement_key, value: 20 })),
    ...["max_tables", "max_staff", "max_locations", "max_monthly_reservations"].map((entitlement_key) => ({ plan_id: 2, entitlement_key, value: 50 })),
  ],
  entitlement_definitions: ["max_tables", "max_staff", "max_locations", "max_monthly_reservations"].map((entitlement_key) => ({ entitlement_key, value_type: "integer", default_value: 0, is_security_sensitive: false })),
  tenant_entitlement_overrides: [],
  tenants: [{ id: tenantId, timezone: "Asia/Kolkata" }],
  tenant_tables: [], users: [], reservations: [], payments: [], notifications: [],
};

class Query {
  constructor(db, table) { this.db = db; this.table = table; this.filters = []; this.operation = "select"; this.payload = null; this.head = false; this.max = null; }
  select(_fields, options) { this.head = Boolean(options?.head); return this; }
  eq(key, value) { this.filters.push((row) => String(key.split(".").reduce((item, part) => item?.[part], row)) === String(value)); return this; }
  neq(key, value) { this.filters.push((row) => String(key.split(".").reduce((item, part) => item?.[part], row)) !== String(value)); return this; }
  in(key, values) { this.filters.push((row) => values.map(String).includes(String(key.split(".").reduce((item, part) => item?.[part], row)))); return this; }
  gte() { return this; }
  lt() { return this; }
  order() { return this; }
  limit(value) { this.max = value; return this; }
  insert(payload) { this.operation = "insert"; this.payload = payload; return this; }
  update(payload) { this.operation = "update"; this.payload = payload; return this; }
  upsert(payload) { this.operation = "upsert"; this.payload = payload; return this; }
  maybeSingle() { return Promise.resolve(this.run(true)); }
  single() { return Promise.resolve(this.run(true)); }
  then(resolve, reject) { return Promise.resolve(this.run()).then(resolve, reject); }
  run(single = false) {
    const table = this.db.tables[this.table] || (this.db.tables[this.table] = []);
    let rows = table.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.max != null) rows = rows.slice(0, this.max);
    if (this.operation === "insert") { const added = Array.isArray(this.payload) ? this.payload : [this.payload]; table.push(...added); rows = added; }
    if (this.operation === "update") rows.forEach((row) => Object.assign(row, this.payload));
    if (this.operation === "upsert") { const added = Array.isArray(this.payload) ? this.payload : [this.payload]; table.push(...added); rows = added; }
    return { data: this.head ? null : single ? rows[0] || null : rows, count: rows.length, error: null };
  }
}

const fakeDb = (overrides = {}) => {
  const db = { tables: structuredClone({ ...baseTables, ...(overrides.tables || {}) }), rpcCalls: [] };
  db.from = (table) => new Query(db, table);
  db.rpc = async (name, args) => { db.rpcCalls.push({ name, args }); return { data: { already_processed: false }, error: null }; };
  return db;
};
const paymentProvider = (changes = {}) => ({
  keyId: "rzp_test_public", mode: "test",
  createOrder: async ({ amount, currency, receipt }) => ({ id: "order_test_12345", amount, currency, receipt, status: "created" }),
  findOrdersByReceipt: async () => ({ items: [] }),
  verifyPayment: () => true,
  fetchOrder: async () => ({ id: "order_test_12345", amount: 199900, currency: "INR", status: "paid" }),
  fetchPayment: async () => ({ id: "pay_test_12345", order_id: "order_test_12345", amount: 199900, currency: "INR", status: "captured", method: "upi", created_at: 1784232000, customer_id: "cust_test_12345" }),
  fetchOrderPayments: async () => ({ items: [{ id: "pay_test_12345" }] }),
  ...changes,
});

test("checkout derives amount from server plan pricing and reuses an existing order", async () => {
  const db = fakeDb(); let orderCalls = 0;
  const provider = paymentProvider({ createOrder: async (order) => { orderCalls += 1; return { id: "order_test_12345", amount: order.amount, currency: order.currency }; } });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => provider, emit: async () => {} });
  const result = await service.createCheckout({ tenantId, actorId: ownerId, planSlug: "growth", billingInterval: "monthly", checkoutRequestId: checkoutId, amount: 1 });
  assert.equal(result.amount, 199900);
  assert.equal(db.tables.payments[0].amount_minor, 199900);
  assert.equal(orderCalls, 1);
  const retry = await service.createCheckout({ tenantId, actorId: ownerId, planSlug: "growth", billingInterval: "monthly", checkoutRequestId: checkoutId });
  assert.equal(retry.order_id, result.order_id);
  assert.equal(orderCalls, 1);
});

test("new incomplete tenant can pay for its default Starter plan using authoritative pricing", async () => {
  const db = fakeDb({ tables: {
    tenants: [{ id: tenantId, onboarding_completed: false, timezone: "Asia/Kolkata" }],
    subscriptions: [{ id: subscriptionId, tenant_id: tenantId, plan_id: 1, status: "trialing", billing_interval: "monthly", provider_customer_reference: null, plans: plans[0] }],
  } });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider({ createOrder: async ({ amount, currency }) => ({ id: "order_starter_12345", amount, currency }) }), emit: async () => {} });
  const checkout = await service.createCheckout({ tenantId, actorId: ownerId, planSlug: "starter", billingInterval: "monthly", checkoutRequestId: checkoutId });
  assert.equal(checkout.amount, 79900);
  assert.equal(db.tables.payments[0].plan_id, 1);
  assert.equal(db.tables.payments[0].billing_interval, "monthly");
});

test("invalid plan, interval, inactive plan, and Enterprise checkout are rejected", async () => {
  const service = createSubscriptionPaymentService({ db: fakeDb(), providerFactory: () => paymentProvider(), emit: async () => {} });
  await assert.rejects(service.createCheckout({ tenantId, actorId: ownerId, planSlug: "no-plan", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "PLAN_NOT_FOUND" });
  await assert.rejects(service.createCheckout({ tenantId, actorId: ownerId, planSlug: "growth", billingInterval: "weekly", checkoutRequestId: checkoutId }), { code: "INVALID_BILLING_INTERVAL" });
  await assert.rejects(service.createCheckout({ tenantId, actorId: ownerId, planSlug: "enterprise", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "ENTERPRISE_MANAGED_BILLING" });
  const db = fakeDb({ tables: { plans: plans.map((plan) => plan.slug === "growth" ? { ...plan, is_active: false } : plan) } });
  const inactive = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider(), emit: async () => {} });
  await assert.rejects(inactive.createCheckout({ tenantId, actorId: ownerId, planSlug: "growth", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "PLAN_INACTIVE" });
});

test("a current Enterprise subscription cannot enter self-service checkout", async () => {
  const db = fakeDb({ tables: { subscriptions: [{ id: subscriptionId, tenant_id: tenantId, plan_id: 3, status: "active", billing_interval: "custom", provider_customer_reference: null, plans: plans[2] }] } });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider(), emit: async () => {} });
  await assert.rejects(service.createCheckout({ tenantId, actorId: ownerId, planSlug: "growth", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "ENTERPRISE_MANAGED_BILLING" });
});

test("non-owner or missing actor and cross-tenant payment cannot initiate or verify checkout", async () => {
  const db = fakeDb();
  const service = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider(), emit: async () => {} });
  await assert.rejects(service.createCheckout({ tenantId, planSlug: "growth", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "ROLE_FORBIDDEN" });
  await assert.rejects(service.verifyCheckout({ tenantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", actorId: ownerId, orderId: "order_test_12345", paymentId: "pay_test_12345", signature: "a".repeat(64) }), { code: "PAYMENT_NOT_FOUND" });
  assert.equal(db.rpcCalls.length, 0);
});

test("downgrades are not charged through the upgrade checkout", async () => {
  const db = fakeDb({ tables: {
    subscriptions: [{ id: subscriptionId, tenant_id: tenantId, plan_id: 2, status: "active", billing_interval: "monthly", provider_customer_reference: null, plans: plans[1] }],
  } });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider(), emit: async () => {} });
  await assert.rejects(service.createCheckout({ tenantId, actorId: ownerId, planSlug: "starter", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "DOWNGRADE_REQUIRES_MANAGED_CHANGE" });
});

test("a target plan below existing restaurant usage is rejected", async () => {
  const tables = Array.from({ length: 51 }, (_, index) => ({ id: index + 1, tenant_id: tenantId }));
  const db = fakeDb({ tables: { tenant_tables: tables } });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider(), emit: async () => {} });
  await assert.rejects(service.createCheckout({ tenantId, actorId: ownerId, planSlug: "growth", billingInterval: "monthly", checkoutRequestId: checkoutId }), { code: "DOWNGRADE_REQUIRES_RESOLUTION" });
});

test("billing mutations accept the owner role and reject restaurant staff and manager roles", () => {
  const authorizeOwner = roleMiddleware([ROLES.RESTAURANT_ADMIN]);
  for (const role of [ROLES.MANAGER, ROLES.STAFF]) {
    let error;
    authorizeOwner({ user: { role } }, {}, (value) => { error = value; });
    assert.equal(error.code, "ROLE_FORBIDDEN");
  }
  let next = false;
  authorizeOwner({ user: { role: ROLES.RESTAURANT_ADMIN } }, {}, (error) => { assert.equal(error, undefined); next = true; });
  assert.equal(next, true);
});

test("invalid signature, wrong order, amount, and currency do not activate a subscription", async () => {
  const makeService = (changes = {}) => {
    const db = fakeDb({ tables: { payments: [{ id: "72e4a631-ae1e-41a8-af8e-370bd14b4109", tenant_id: tenantId, subscription_id: subscriptionId, provider: "razorpay", provider_order_id: "order_test_12345", provider_payment_id: null, amount_minor: 199900, currency: "INR", status: "pending", plan_id: 2, billing_interval: "monthly" }] } });
    const events = [];
    const provider = paymentProvider(changes);
    return { db, events, service: createSubscriptionPaymentService({ db, providerFactory: () => provider, emit: async (event) => events.push(event) }) };
  };
  const input = { tenantId, actorId: ownerId, orderId: "order_test_12345", paymentId: "pay_test_12345", signature: "a".repeat(64) };
  const invalid = makeService({ verifyPayment: () => false });
  await assert.rejects(invalid.service.verifyCheckout(input), { code: "PAYMENT_SIGNATURE_INVALID" });
  assert.equal(invalid.db.rpcCalls.length, 0);
  assert.equal(invalid.events[0].action, "billing.payment.verification_failed");
  const wrongOrder = makeService({ fetchPayment: async () => ({ id: input.paymentId, order_id: "order_other_123", amount: 199900, currency: "INR", status: "captured" }) });
  await assert.rejects(wrongOrder.service.verifyCheckout(input), { code: "PAYMENT_ORDER_MISMATCH" });
  const wrongPayment = makeService({ fetchPayment: async () => ({ id: "pay_other_12345", order_id: input.orderId, amount: 199900, currency: "INR", status: "captured" }) });
  await assert.rejects(wrongPayment.service.verifyCheckout(input), { code: "PAYMENT_ORDER_MISMATCH" });
  const wrongAmount = makeService({ fetchPayment: async () => ({ id: input.paymentId, order_id: input.orderId, amount: 99, currency: "INR", status: "captured" }) });
  await assert.rejects(wrongAmount.service.verifyCheckout(input), { code: "PAYMENT_AMOUNT_MISMATCH" });
  const wrongCurrency = makeService({ fetchPayment: async () => ({ id: input.paymentId, order_id: input.orderId, amount: 199900, currency: "USD", status: "captured" }) });
  await assert.rejects(wrongCurrency.service.verifyCheckout(input), { code: "PAYMENT_CURRENCY_MISMATCH" });
  for (const result of [wrongOrder, wrongPayment, wrongAmount, wrongCurrency]) assert.equal(result.db.rpcCalls.length, 0);
});

test("verified captured payment is committed once and repeat verification returns safely", async () => {
  const db = fakeDb({ tables: { payments: [{ id: "72e4a631-ae1e-41a8-af8e-370bd14b4109", tenant_id: tenantId, subscription_id: subscriptionId, provider: "razorpay", provider_order_id: "order_test_12345", provider_payment_id: null, amount_minor: 199900, currency: "INR", status: "pending", plan_id: 2, billing_interval: "monthly" }] } });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => paymentProvider(), emit: async () => {} });
  const input = { tenantId, actorId: ownerId, orderId: "order_test_12345", paymentId: "pay_test_12345", signature: "a".repeat(64) };
  const first = await service.verifyCheckout(input);
  assert.equal(first.status, "captured");
  assert.equal(db.rpcCalls.length, 1);
  db.tables.payments[0].status = "captured";
  db.tables.payments[0].provider_payment_id = input.paymentId;
  const second = await service.verifyCheckout(input);
  assert.equal(second.already_processed, true);
  assert.equal(db.rpcCalls.length, 1);
});

test("failed provider payment does not activate the subscription", async () => {
  const db = fakeDb({ tables: { payments: [{ id: "72e4a631-ae1e-41a8-af8e-370bd14b4109", tenant_id: tenantId, subscription_id: subscriptionId, provider: "razorpay", provider_order_id: "order_test_12345", amount_minor: 199900, currency: "INR", status: "pending", plan_id: 2, billing_interval: "monthly" }] } });
  const provider = paymentProvider({ fetchOrder: async () => ({ id: "order_test_12345", amount: 199900, currency: "INR", status: "attempted" }), fetchPayment: async () => ({ id: "pay_test_12345", order_id: "order_test_12345", amount: 199900, currency: "INR", status: "failed", error_description: "declined" }) });
  const service = createSubscriptionPaymentService({ db, providerFactory: () => provider, emit: async () => {} });
  const result = await service.verifyCheckout({ tenantId, actorId: ownerId, orderId: "order_test_12345", paymentId: "pay_test_12345", signature: "a".repeat(64) });
  assert.equal(result.status, "failed");
  assert.equal(db.rpcCalls.length, 0);
  assert.equal(db.tables.subscriptions[0].plan_id, 1);
});
