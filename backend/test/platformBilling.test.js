import test from "node:test";
import assert from "node:assert/strict";
import { createPlatformBillingService } from "../src/services/platformBilling.service.js";

class Query {
  constructor(db, table) { this.db = db; this.table = table; this.filters = []; this.orders = []; this.slice = null; this.limitValue = null; }
  select(_columns, options) { this.exact = options?.count === "exact"; return this; }
  eq(key, value) { this.filters.push((row) => String(key.split(".").reduce((v, k) => v?.[k], row)) === String(value)); return this; }
  in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
  gte(key, value) { this.filters.push((row) => String(row[key]) >= String(value)); return this; }
  lt(key, value) { this.filters.push((row) => String(row[key]) < String(value)); return this; }
  ilike(key, value) { this.filters.push((row) => String(row[key]).toLowerCase().includes(value.replaceAll("%", "").toLowerCase())); return this; }
  or(value) { this.orValue = value; return this; }
  order(key, options = {}) { this.orders.push([key, options.ascending !== false]); return this; }
  range(from, to) { this.slice = [from, to]; return this; }
  limit(value) { this.limitValue = value; return this; }
  maybeSingle() { return Promise.resolve({ ...this.execute(), data: this.execute().data[0] || null }); }
  then(resolve, reject) { return Promise.resolve(this.execute()).then(resolve, reject); }
  execute() {
    let rows = (this.db.tables[this.table] || []).filter((row) => this.filters.every((filter) => filter(row)));
    for (const [key, ascending] of this.orders) rows = [...rows].sort((a, b) => {
      const left = key.split(".").reduce((v, k) => v?.[k], a); const right = key.split(".").reduce((v, k) => v?.[k], b);
      return (left > right ? 1 : left < right ? -1 : 0) * (ascending ? 1 : -1);
    });
    const count = rows.length;
    if (this.limitValue != null) rows = rows.slice(0, this.limitValue);
    if (this.slice) rows = rows.slice(this.slice[0], this.slice[1] + 1);
    return { data: rows, error: null, count };
  }
}

const dbWith = (tables = {}, report = {}) => {
  const db = { tables, calls: [], from(table) { return new Query(this, table); }, async rpc(name, args) { this.calls.push({ name, args }); return { data: report, error: null }; } };
  return db;
};

test("admin billing summary calls the database aggregate with bounded date range", async () => {
  const report = { successful_payment_count: 3, failed_payment_count: 1, pending_payment_count: 2, captured_revenue_by_currency: [{ currency: "INR", amount_minor: 25500 }] };
  const db = dbWith({}, report);
  const service = createPlatformBillingService({ db });
  const result = await service.getSummary({ from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(result, report);
  assert.equal(db.calls[0].name, "platform_billing_summary");
  assert.equal(db.calls[0].args.p_from, "2026-11-01T00:00:00.000Z");
  assert.equal(db.calls[0].args.p_to, "2026-12-01T00:00:00.000Z");
});

test("billing summary rejects malformed or oversized date ranges", async () => {
  const service = createPlatformBillingService({ db: dbWith() });
  await assert.rejects(service.getSummary({ from: "2026-02-30", to: "2026-03-01" }), { code: "INVALID_BILLING_DATE" });
  await assert.rejects(service.getSummary({ from: "2025-01-01", to: "2026-02-01" }), { code: "INVALID_BILLING_DATE_RANGE" });
});

test("admin payment list applies status, plan, tenant, sorting, and bounded pagination without internal identifiers", async () => {
  const tenant = { id: "tenant-1", name: "Cafe One", slug: "cafe-one" };
  const rows = [
    { tenant_id: tenant.id, created_at: "2026-11-02T00:00:00Z", paid_at: null, amount_minor: 1200, currency: "INR", status: "failed", provider: "razorpay", provider_order_id: "order-f", provider_payment_id: null, billing_interval: "monthly", payment_type: "upgrade", plans: { name: "Starter", slug: "starter" }, tenants: tenant },
    { tenant_id: tenant.id, created_at: "2026-11-01T00:00:00Z", paid_at: "2026-11-01T00:00:00Z", amount_minor: 5000, currency: "INR", status: "captured", provider: "razorpay", provider_order_id: "order-c", provider_payment_id: "pay-c", billing_interval: "yearly", payment_type: "upgrade", plans: { name: "Growth", slug: "growth" }, tenants: tenant },
  ];
  const db = dbWith({ payments: rows, tenants: [tenant], subscriptions: [{ tenant_id: tenant.id, status: "active", created_at: "2026-11-03" }] });
  const service = createPlatformBillingService({ db });
  const result = await service.listPayments({ from: "2026-11-01", to: "2026-11-30", status: "captured", plan: "growth", tenant: "cafe-one", page: 1, page_size: 1 });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].payment_reference, "pay-c");
  assert.equal(result.items[0].current_subscription_status, "active");
  assert.equal(result.pagination.total, 1);
  assert.ok(!JSON.stringify(result).includes("tenant_id"));
  assert.ok(!JSON.stringify(result).includes("subscription_id"));
});

test("subscription activity is tenant-labeled and projects only safe event details", async () => {
  const tenant = { id: "tenant-a", name: "Cafe A", slug: "cafe-a" };
  const db = dbWith({
    tenants: [tenant],
    audit_logs: [{ tenant_id: tenant.id, resource_type: "tenant_subscription", event_action: "subscription.tenant_plan.assigned", created_at: "2026-11-05T00:00:00Z", before_data: null, after_data: { id: "secret-id", tenant_id: tenant.id, status: "active", billing_interval: "monthly" } }],
  });
  const result = await createPlatformBillingService({ db }).listSubscriptionActivity({ from: "2026-11-01", to: "2026-11-30" });
  assert.equal(result.items[0].restaurant_slug, "cafe-a");
  assert.equal(result.items[0].current.status, "active");
  assert.ok(!JSON.stringify(result).includes("secret-id"));
  assert.ok(!JSON.stringify(result).includes("tenant_id"));
});
