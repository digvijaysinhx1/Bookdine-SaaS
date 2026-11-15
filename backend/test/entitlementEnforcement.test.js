import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createEntitlementService } from "../src/services/entitlement.service.js";

const definitions = ["max_tables", "max_staff", "max_monthly_reservations", "table_management", "reservation_management", "support_level"].map((key) => ({
  entitlement_key: key,
  value_type: key === "support_level" ? "string" : key.startsWith("max_") ? "integer" : "boolean",
  default_value: key === "support_level" ? "standard" : key.startsWith("max_") ? 0 : false,
  is_security_sensitive: !key.startsWith("max_") && key !== "support_level",
}));

class Query {
  constructor(db, table) { this.db = db; this.table = table; this.filters = []; }
  select() { return this; }
  eq(key, value) { this.filters.push((row) => String(row[key]) === String(value)); return this; }
  in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
  order() { return this; }
  limit() { return this; }
  maybeSingle() { return Promise.resolve(this.result(true)); }
  then(resolve, reject) { return Promise.resolve(this.result()).then(resolve, reject); }
  result(single = false) { const rows = (this.db[this.table] || []).filter((row) => this.filters.every((filter) => filter(row))); return { data: single ? rows[0] || null : rows, error: null }; }
}

const dbFor = ({ slug = "starter", values = {}, overrides = {}, status = "active" } = {}) => {
  const plan = { id: slug, name: slug, slug };
  const entitlements = Object.entries({
    max_tables: slug === "starter" ? 15 : slug === "growth" ? 50 : 0,
    max_staff: slug === "starter" ? 2 : slug === "growth" ? 10 : 0,
    max_monthly_reservations: slug === "starter" ? 300 : slug === "growth" ? 1500 : 0,
    table_management: true,
    reservation_management: true,
    support_level: "priority",
    ...values,
  }).map(([entitlement_key, value]) => ({ plan_id: slug, entitlement_key, value }));
  return {
    plans: [plan],
    subscriptions: [{ tenant_id: "tenant-a", plan_id: slug, status, created_at: "2026-01-01" }, { tenant_id: "tenant-b", plan_id: slug, status, created_at: "2026-01-01" }],
    entitlement_definitions: definitions,
    plan_entitlements: entitlements,
    tenant_entitlement_overrides: Object.entries(overrides).map(([entitlement_key, value]) => ({ tenant_id: "tenant-a", entitlement_key, value })),
    from(table) { return new Query(this, table); },
  };
};

test("Starter table, active staff, and monthly reservation limits allow the last slot and reject the next", async () => {
  const service = createEntitlementService({ db: dbFor() });
  for (const [entitlementKey, limit] of [["max_tables", 15], ["max_staff", 2], ["max_monthly_reservations", 300]]) {
    await service.assertLimitAllowsIncrement({ tenantId: "tenant-a", entitlementKey, currentUsage: limit - 1 });
    await assert.rejects(service.assertLimitAllowsIncrement({ tenantId: "tenant-a", entitlementKey, currentUsage: limit }), { code: "PLAN_LIMIT_REACHED" });
  }
});

test("Growth table, active staff, and monthly reservation limits use normalized plan entitlements", async () => {
  const service = createEntitlementService({ db: dbFor({ slug: "growth" }) });
  for (const [entitlementKey, limit] of [["max_tables", 50], ["max_staff", 10], ["max_monthly_reservations", 1500]]) {
    await service.assertLimitAllowsIncrement({ tenantId: "tenant-a", entitlementKey, currentUsage: limit - 1 });
    await assert.rejects(service.assertLimitAllowsIncrement({ tenantId: "tenant-a", entitlementKey, currentUsage: limit }), { code: "PLAN_LIMIT_REACHED" });
  }
});

test("Enterprise zero capacity fails closed and tenant overrides remain isolated", async () => {
  const service = createEntitlementService({ db: dbFor({ slug: "enterprise", overrides: { max_tables: 420 } }) });
  await service.assertLimitAllowsIncrement({ tenantId: "tenant-a", entitlementKey: "max_tables", currentUsage: 419 });
  await assert.rejects(service.assertLimitAllowsIncrement({ tenantId: "tenant-a", entitlementKey: "max_tables", currentUsage: 420 }), { code: "PLAN_LIMIT_REACHED" });
  await assert.rejects(service.assertLimitAllowsIncrement({ tenantId: "tenant-b", entitlementKey: "max_tables", currentUsage: 0 }), { code: "ENTERPRISE_LIMIT_NOT_CONFIGURED" });
});

test("feature checks allow configured access and reject disabled or inactive subscriptions", async () => {
  const enabled = createEntitlementService({ db: dbFor() });
  await enabled.assertFeatureEnabled({ tenantId: "tenant-a", entitlementKey: "table_management" });
  const disabled = createEntitlementService({ db: dbFor({ values: { table_management: false } }) });
  await assert.rejects(disabled.assertFeatureEnabled({ tenantId: "tenant-a", entitlementKey: "table_management" }), { code: "FEATURE_NOT_AVAILABLE" });
  const expired = createEntitlementService({ db: dbFor({ status: "expired" }) });
  await assert.rejects(expired.assertFeatureEnabled({ tenantId: "tenant-a", entitlementKey: "table_management" }), { code: "SUBSCRIPTION_INACTIVE" });
});

test("string entitlement values support decoded JSONB strings and quoted JSON strings", async () => {
  const plain = createEntitlementService({ db: dbFor() });
  assert.equal((await plain.getEffectiveEntitlement({ tenantId: "tenant-a", entitlementKey: "support_level" })).value, "priority");
  const quotedDb = dbFor({ values: { support_level: '"priority"' } });
  const quoted = createEntitlementService({ db: quotedDb });
  assert.equal((await quoted.getEffectiveEntitlement({ tenantId: "tenant-a", entitlementKey: "support_level" })).value, "priority");
});

test("missing tenant context is rejected before entitlement data can be read", async () => {
  const service = createEntitlementService({ db: dbFor() });
  await assert.rejects(service.getEffectiveEntitlement({ entitlementKey: "max_tables" }), { code: "TENANT_REQUIRED" });
});

test("database triggers serialize limit-sensitive inserts before counting usage", async () => {
  const sql = await readFile(new URL("../migrations/020_entitlement_limit_enforcement.sql", import.meta.url), "utf8");
  for (const [fn, key, table] of [["enforce_table_entitlement_limit", "max_tables", "tenant_tables"], ["enforce_staff_entitlement_limit", "max_staff", "users"], ["enforce_monthly_reservation_entitlement_limit", "max_monthly_reservations", "reservations"]]) {
    const start = sql.indexOf(`FUNCTION public.${fn}()`);
    const body = sql.slice(start, sql.indexOf("$$;", start));
    assert.ok(body.indexOf(`':${key}'`) < body.indexOf("SELECT count(*)"), `${table} should lock before counting`);
    assert.match(sql, new RegExp(`BEFORE (?:INSERT|INSERT OR UPDATE)[^;]*ON public\\.${table}`, "i"));
  }
  assert.match(sql, /lower\(r\.status\) <> 'cancelled'/i);
  assert.match(sql, /now\(\) AT TIME ZONE v_timezone/i);
});
