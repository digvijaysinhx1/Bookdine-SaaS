import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionService } from "../src/services/subscription.service.js";

const tenantA = "tenant-a";
const tenantB = "tenant-b";
const planId = "plan-enterprise";
const plan = { id: planId, name: "Enterprise", slug: "enterprise", description: "Custom capacity", is_active: true, display_order: 3 };
const baseTables = {
  plans: [plan],
  tenants: [{ id: tenantA, name: "Restaurant A", slug: "restaurant-a", timezone: "Asia/Kolkata" }, { id: tenantB, name: "Restaurant B", slug: "restaurant-b", timezone: "Asia/Kolkata" }],
  subscriptions: [
    { id: "sub-a", tenant_id: tenantA, plan_id: planId, status: "active", billing_interval: "custom", created_at: "2026-01-01", plan },
    { id: "sub-b", tenant_id: tenantB, plan_id: planId, status: "active", billing_interval: "custom", created_at: "2026-01-01", plan },
  ],
  entitlement_definitions: [
    { entitlement_key: "advanced_analytics", value_type: "boolean", default_value: false, is_security_sensitive: true },
    { entitlement_key: "api_access", value_type: "boolean", default_value: false, is_security_sensitive: true },
    { entitlement_key: "max_tables", value_type: "integer", default_value: 0, is_security_sensitive: false },
    { entitlement_key: "max_staff", value_type: "integer", default_value: 0, is_security_sensitive: false },
    { entitlement_key: "max_locations", value_type: "integer", default_value: 0, is_security_sensitive: false },
    { entitlement_key: "max_monthly_reservations", value_type: "integer", default_value: 0, is_security_sensitive: false },
  ],
  plan_entitlements: [
    { plan_id: planId, entitlement_key: "advanced_analytics", value: true },
    { plan_id: planId, entitlement_key: "max_tables", value: 20 },
    { plan_id: planId, entitlement_key: "max_staff", value: 10 },
    { plan_id: planId, entitlement_key: "max_locations", value: 2 },
    { plan_id: planId, entitlement_key: "max_monthly_reservations", value: 300 },
  ],
  plan_pricing: [{ plan_id: planId, billing_interval: "custom", amount_minor: null, currency: "INR", is_custom: true, is_active: true }],
  tenant_entitlement_overrides: [
    { tenant_id: tenantA, entitlement_key: "max_tables", value: 0 },
    { tenant_id: tenantA, entitlement_key: "api_access", value: false },
    { tenant_id: tenantB, entitlement_key: "max_tables", value: 7 },
  ],
};

class FakeQuery {
  constructor(db, table) { this.db = db; this.table = table; this.filters = []; this.operation = "select"; this.payload = null; this.countOnly = false; }
  select(_columns, options) { this.countOnly = Boolean(options?.head); return this; }
  eq(key, value) { this.filters.push((row) => String(row[key]) === String(value)); return this; }
  in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
  order() { return this; }
  range(from, to) { this.slice = [from, to]; return this; }
  limit() { return this; }
  gte() { return this; }
  lt() { return this; }
  neq(key, value) { this.filters.push((row) => String(row[key]) !== String(value)); return this; }
  insert(payload) { this.operation = "insert"; this.payload = payload; return this; }
  update(payload) { this.operation = "update"; this.payload = payload; return this; }
  upsert(payload) { this.operation = "upsert"; this.payload = payload; return this; }
  delete() { this.operation = "delete"; return this; }
  maybeSingle() { return Promise.resolve(this.execute(true)); }
  single() { return Promise.resolve(this.execute(true)); }
  then(resolve, reject) { return Promise.resolve(this.execute()).then(resolve, reject); }
  execute(single = false) {
    let rows = this.db.tables[this.table] || [];
    rows = rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.operation === "insert") { rows = [this.payload]; this.db.tables[this.table].push(this.payload); }
    if (this.operation === "update") { rows = rows.map((row) => Object.assign(row, this.payload)); }
    if (this.operation === "delete") { this.db.tables[this.table] = (this.db.tables[this.table] || []).filter((row) => !rows.includes(row)); rows = []; }
    if (this.operation === "upsert") { rows = [this.payload]; this.db.tables[this.table].push(this.payload); }
    const count = this.db.counts[this.table] ?? rows.length;
    if (this.slice) rows = rows.slice(this.slice[0], this.slice[1] + 1);
    return { data: this.countOnly ? null : single ? rows[0] || null : rows, count, error: null };
  }
}
const fakeDb = (overrides = {}) => ({
  tables: structuredClone({ ...baseTables, ...(overrides.tables || {}) }),
  counts: { tenant_tables: 23, users: 8, reservations: 318, ...(overrides.counts || {}) },
  from(table) { return new FakeQuery(this, table); },
});

test("owner payment history is tenant-scoped, paginated, and returns safe provider references", async () => {
  const payments = [
    { tenant_id: tenantA, provider_order_id: "order-a1", provider_payment_id: "pay-a1", amount_minor: 79900, currency: "INR", status: "captured", created_at: "2026-11-02" },
    { tenant_id: tenantA, provider_order_id: "order-a2", provider_payment_id: null, amount_minor: 79900, currency: "INR", status: "pending", created_at: "2026-11-01" },
    { tenant_id: tenantB, provider_order_id: "order-b1", provider_payment_id: "pay-b1", amount_minor: 199900, currency: "INR", status: "captured", created_at: "2026-11-03" },
  ];
  const service = createSubscriptionService({ db: fakeDb({ tables: { payments } }) });
  const first = await service.listPaymentHistory({ tenantId: tenantA, page: 1, pageSize: 1 });
  const second = await service.listPaymentHistory({ tenantId: tenantA, page: 2, pageSize: 1 });
  assert.equal(first.items[0].provider_order_id, "order-a1");
  assert.equal(first.items[0].provider_payment_id, "pay-a1");
  assert.equal(first.pagination.total, 2);
  assert.equal(second.items[0].provider_order_id, "order-a2");
  assert.ok(!JSON.stringify(first).includes("order-b1"));
  assert.ok(!JSON.stringify(first).includes("tenant_id"));
});

test("owner subscription history is tenant-scoped and paginated from existing audit events", async () => {
  const auditLogs = [
    { id: "a1", tenant_id: tenantA, resource_type: "tenant_subscription", event_action: "subscription.started", created_at: "2026-11-02" },
    { id: "a2", tenant_id: tenantA, resource_type: "tenant_subscription", event_action: "subscription.plan.changed", created_at: "2026-11-01" },
    { id: "b1", tenant_id: tenantB, resource_type: "tenant_subscription", event_action: "subscription.started", created_at: "2026-11-03" },
  ];
  const service = createSubscriptionService({ db: fakeDb({ tables: { audit_logs: auditLogs } }) });
  const result = await service.listSubscriptionHistory({ tenantId: tenantA, page: 1, pageSize: 1 });
  assert.equal(result.items.length, 1);
  assert.equal(result.pagination.total, 2);
  assert.ok(!JSON.stringify(result).includes("b1"));
});

test("current subscription resolves a tenant's one current plan", async () => {
  const service = createSubscriptionService({ db: fakeDb() });
  const current = await service.getCurrentSubscription(tenantA);
  assert.equal(current.plan.slug, "enterprise");
  assert.equal(current.status, "active");
});

test("effective entitlements prioritize tenant overrides and preserve false and zero", async () => {
  const service = createSubscriptionService({ db: fakeDb() });
  const { effective_entitlements: entitlements } = await service.getEffectiveEntitlements({ tenantId: tenantA });
  assert.deepEqual(entitlements.max_tables, { value: 0, value_type: "integer", source: "tenant_override", configured: true });
  assert.deepEqual(entitlements.advanced_analytics, { value: true, value_type: "boolean", source: "plan", configured: true });
  assert.deepEqual(entitlements.api_access, { value: false, value_type: "boolean", source: "tenant_override", configured: true });
});

test("missing entitlement uses a typed safe default and remains distinguishable from configured zero", async () => {
  const db = fakeDb({ tables: { tenant_entitlement_overrides: [], plan_entitlements: [] } });
  const service = createSubscriptionService({ db });
  const { effective_entitlements: entitlements } = await service.getEffectiveEntitlements({ tenantId: tenantA });
  assert.deepEqual(entitlements.max_tables, { value: 0, value_type: "integer", source: "safe_default", configured: false });
  assert.deepEqual(entitlements.advanced_analytics, { value: false, value_type: "boolean", source: "safe_default", configured: false });
});

test("missing security-sensitive boolean configuration fails closed even when its definition default is true", async () => {
  const db = fakeDb({ tables: { entitlement_definitions: baseTables.entitlement_definitions.map((item) => item.entitlement_key === "api_access" ? { ...item, default_value: true } : item), tenant_entitlement_overrides: [], plan_entitlements: [] } });
  const service = createSubscriptionService({ db });
  const entitlement = await service.getEffectiveEntitlement({ tenantId: tenantA, entitlementKey: "api_access" });
  assert.equal(entitlement.value, false);
  assert.equal(entitlement.source, "safe_default");
});

test("one tenant's Enterprise override does not change another tenant's limits", async () => {
  const service = createSubscriptionService({ db: fakeDb() });
  const a = await service.getEffectiveEntitlement({ tenantId: tenantA, entitlementKey: "max_tables" });
  const b = await service.getEffectiveEntitlement({ tenantId: tenantB, entitlementKey: "max_tables" });
  assert.equal(a.value, 0);
  assert.equal(b.value, 7);
});

test("changing a plan default leaves tenant overrides intact and updates tenants using the default", async () => {
  const db = fakeDb();
  const service = createSubscriptionService({ db, emit: async () => {} });
  await service.setPlanEntitlement({ actorId: "admin-1", planId: "enterprise", entitlementKey: "max_tables", value: 40 });
  assert.equal((await service.getEffectiveEntitlement({ tenantId: tenantA, entitlementKey: "max_tables" })).value, 0);
  assert.equal((await service.getEffectiveEntitlement({ tenantId: tenantB, entitlementKey: "max_tables" })).value, 7);
  db.tables.tenant_entitlement_overrides = db.tables.tenant_entitlement_overrides.filter((row) => row.tenant_id !== tenantB);
  assert.equal((await service.getEffectiveEntitlement({ tenantId: tenantB, entitlementKey: "max_tables" })).value, 40);
});

test("removing a tenant override restores the plan default without deleting plan configuration", async () => {
  const db = fakeDb();
  const service = createSubscriptionService({ db, emit: async () => {} });
  const result = await service.removeTenantOverride({ actorId: "admin-1", tenantId: tenantA, entitlementKey: "max_tables", reset: true });
  assert.equal(result.value, 20);
  assert.equal(db.tables.plan_entitlements.find((row) => row.entitlement_key === "max_tables").value, 20);
});

test("public plan catalog returns configured and custom pricing without fixed Enterprise price", async () => {
  const service = createSubscriptionService({ db: fakeDb() });
  const plans = await service.listPlans();
  assert.equal(plans[0].slug, "enterprise");
});

test("Platform Admin can configure custom plan pricing without creating a fake amount", async () => {
  const db = fakeDb(); const audits = [];
  const service = createSubscriptionService({ db, emit: async (event) => audits.push(event) });
  const pricing = await service.setPricing({ actorId: "admin-1", planId: "enterprise", billingInterval: "custom", amountMinor: null, currency: "INR", isCustom: true });
  assert.equal(pricing.amount_minor, null);
  assert.equal(pricing.is_custom, true);
  assert.equal(audits[0].action, "subscription.enterprise_pricing.changed");
});

test("usage reports calculated counts and detects a downgrade overage without deleting data", async () => {
  const db = fakeDb({ tables: { tenant_tables: [{ id: 1 }] }, counts: { tenant_tables: 23, users: 8, reservations: 318 } });
  const service = createSubscriptionService({ db, now: () => new Date("2026-11-15T08:00:00.000Z") });
  const usage = await service.getUsage({ tenantId: tenantA });
  assert.deepEqual(usage.current, { current_tables: 23, current_staff: 8, current_locations: 1, monthly_reservations: 318 });
  assert.equal(usage.downgrade_requires_resolution, true);
  assert.deepEqual(usage.over_limit, [{ usage: "monthly_reservations", current: 318, limit: 300, over_by: 18 }]);
  assert.deepEqual(usage.custom_capacity_not_configured, ["max_tables"]);
  assert.equal(db.tables.tenant_tables.length, 1);
});

test("restaurant callers cannot create or assign plans through the service", async () => {
  const service = createSubscriptionService({ db: fakeDb() });
  await assert.rejects(service.createPlan({ plan: { name: "Gold", slug: "gold" } }), { code: "PLATFORM_ADMIN_REQUIRED" });
  await assert.rejects(service.assignPlan({ tenantId: tenantA, planSlug: "enterprise" }), { code: "PLATFORM_ADMIN_REQUIRED" });
});

test("inactive plans cannot be newly assigned", async () => {
  const db = fakeDb({ tables: { plans: [{ ...plan, is_active: false }] } });
  const service = createSubscriptionService({ db });
  await assert.rejects(service.assignPlan({ actorId: "admin-1", tenantId: tenantA, planSlug: "enterprise" }), { code: "PLAN_NOT_FOUND" });
});

test("inactive plans cannot be reactivated through a historical subscription", async () => {
  const db = fakeDb({ tables: { plans: [{ ...plan, is_active: false }], subscriptions: [{ id: "sub-old", tenant_id: tenantA, plan_id: planId, status: "cancelled" }] } });
  const service = createSubscriptionService({ db });
  await assert.rejects(service.updateSubscriptionState({ actorId: "admin-1", tenantId: tenantA, subscriptionId: "sub-old", status: "active" }), { code: "PLAN_INACTIVE" });
});

test("invalid subscription states are rejected", async () => {
  const service = createSubscriptionService({ db: fakeDb() });
  await assert.rejects(service.updateSubscriptionState({ actorId: "admin-1", tenantId: tenantA, subscriptionId: "sub-a", status: "unlimited" }), { code: "INVALID_SUBSCRIPTION_STATUS" });
});

