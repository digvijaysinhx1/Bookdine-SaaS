import test from "node:test";
import assert from "node:assert/strict";
import { getPlatformAuditLogs, getPlatformAuditRestaurants, getTenantAuditLogs } from "../src/services/auditLog.service.js";
import { auditDateBoundary, validatePlatformAuditFilters } from "../src/validators/platformAudit.validator.js";

const seed = {
  tenants: [
    { id: 1, name: "North Cafe", slug: "north-cafe" },
    { id: 2, name: "South Diner", slug: "south-diner" },
  ],
  users: [
    { id: "owner-a", name: "Owner A", email: "owner-a@example.com", role: "owner", tenant_id: 1 },
    { id: "staff-b", name: "Staff B", email: "staff-b@example.com", role: "staff", tenant_id: 2 },
  ],
  platform_admins: [{ id: "admin-1", name: "Platform Admin", email: "admin@example.com" }],
  audit_logs: [
    { id: 1, tenant_id: 1, user_id: "owner-a", actor_type: "restaurant_user", event_action: "reservation.updated", resource_type: "reservation", created_at: "2026-06-10T08:00:00.000Z", metadata: {} },
    { id: 2, tenant_id: 2, user_id: "staff-b", actor_type: "restaurant_user", event_action: "reservation.cancelled", resource_type: "reservation", created_at: "2026-06-11T08:00:00.000Z", metadata: {} },
    { id: 3, tenant_id: null, actor_platform_admin_id: "admin-1", actor_type: "platform_admin", event_action: "platform_admin.login", resource_type: "platform_admin", created_at: "2026-06-12T08:00:00.000Z", metadata: {} },
    { id: 4, tenant_id: 2, actor_type: "system", event_action: "reservation.status_changed", resource_type: "reservation", created_at: "2026-06-13T08:00:00.000Z", metadata: {} },
  ],
};

const makeDb = (tables = seed) => ({
  from(table) {
    return {
      select() {
        const conditions = [];
        let start = 0;
        let end = Infinity;
        let sortBy = "";
        let sortAscending = true;
        const rows = tables[table] || [];
        const query = {
          eq(column, value) { conditions.push((row) => String(row[column]) === String(value)); return query; },
          neq(column, value) { conditions.push((row) => String(row[column]) !== String(value)); return query; },
          in(column, values) { conditions.push((row) => values.some((value) => String(value) === String(row[column]))); return query; },
          ilike(column, pattern) { const term = pattern.replace(/^%|%$/g, "").toLowerCase(); conditions.push((row) => String(row[column] || "").toLowerCase().includes(term)); return query; },
          or(expression) { const terms = [...expression.matchAll(/%([^%]+)%/g)].map((match) => match[1].toLowerCase()); conditions.push((row) => terms.length ? Object.values(row).some((value) => terms.some((term) => String(value || "").toLowerCase().includes(term))) : expression.includes(String(row.user_id)) || expression.includes(String(row.actor_platform_admin_id))); return query; },
          gte(column, value) { conditions.push((row) => Date.parse(row[column]) >= Date.parse(value)); return query; },
          lt(column, value) { conditions.push((row) => Date.parse(row[column]) < Date.parse(value)); return query; },
          order(column, options = {}) { sortBy = column; sortAscending = options.ascending !== false; return query; },
          range(from, to) { start = from; end = to; return query; },
          limit(value) { end = Math.min(end, value - 1); return query; },
          async maybeSingle() { return { data: rows.filter((row) => conditions.every((condition) => condition(row)))[0] || null, error: null }; },
          then(resolve, reject) {
            const filtered = rows.filter((row) => conditions.every((condition) => condition(row)));
            if (sortBy) filtered.sort((left, right) => (String(left[sortBy]).localeCompare(String(right[sortBy])) * (sortAscending ? 1 : -1)));
            return Promise.resolve({ data: filtered.slice(start, end + 1), count: filtered.length, error: null }).then(resolve, reject);
          },
        };
        return query;
      },
    };
  },
});

const logs = (filters = {}) => getPlatformAuditLogs({ filters, actorId: "admin-1", db: makeDb(), emit: async () => {} });

test("platform audit views separate restaurant, platform, and all activity", async () => {
  assert.deepEqual((await logs({ view: "restaurant" })).items.map((item) => item.action), ["reservation.status_changed", "reservation.cancelled", "reservation.updated"]);
  assert.deepEqual((await logs({ view: "platform" })).items.map((item) => item.action), ["platform_admin.login"]);
  assert.equal((await logs({ view: "all" })).total, 4);
});

test("tenant selection restricts results to either selected restaurant", async () => {
  assert.deepEqual((await logs({ restaurant: "north-cafe" })).items.map((item) => item.id), [1]);
  assert.deepEqual((await logs({ restaurant: "south-diner" })).items.map((item) => item.id), [4, 2]);
  assert.deepEqual((await logs({ restaurant: "unknown-cafe" })).items, []);
});

test("actor type and owner or staff role filters use existing actor data", async () => {
  assert.deepEqual((await logs({ actor_type: "platform_admin" })).items.map((item) => item.id), [3]);
  assert.deepEqual((await logs({ actor_role: "owner" })).items.map((item) => item.id), [1]);
  assert.deepEqual((await logs({ actor_role: "staff" })).items.map((item) => item.id), [2]);
});

test("tenant, actor, action, and inclusive date range combine on the backend", async () => {
  const result = await logs({ restaurant: "north-cafe", actor_role: "owner", actor: "Owner A", action: "reservation.updated", from: "2026-06-10", to: "2026-06-10" });
  assert.deepEqual(result.items.map((item) => item.id), [1]);
  assert.equal(auditDateBoundary("2026-06-10"), "2026-06-10T00:00:00.000+05:30");
  assert.equal(auditDateBoundary("2026-06-10", { endExclusive: true }), "2026-06-11T00:00:00.000+05:30");
});

test("actor search and resource filters can be combined with a tenant", async () => {
  const result = await logs({ restaurant: "south-diner", actor: "Staff B", resource_type: "reservation" });
  assert.deepEqual(result.items.map((item) => item.id), [2]);
});

test("audit pagination clamps page size and returns pagination metadata", async () => {
  const result = await logs({ page: "2", page_size: "5000" });
  assert.equal(result.page, 2);
  assert.equal(result.page_size, 100);
  assert.ok(result.items.length <= 100);
});

test("tenant audit endpoint still rejects cross-tenant access and clamps pagination", async () => {
  await assert.rejects(getTenantAuditLogs({ tenantId: 2, user: { tenant_id: 1 }, db: makeDb() }), { code: "TENANT_FORBIDDEN" });
  const result = await getTenantAuditLogs({ tenantId: 2, user: { tenant_id: 2 }, page_size: 5000, db: makeDb() });
  assert.ok(result.items.every((item) => [2, 4].includes(item.id)));
  assert.equal(result.page_size, 100);
});

test("platform tenant selector returns searchable names and slugs without internal ids", async () => {
  const restaurants = await getPlatformAuditRestaurants({ search: "South", db: makeDb() });
  assert.deepEqual(restaurants, [{ name: "South Diner", slug: "south-diner" }]);
  assert.equal(Object.hasOwn(restaurants[0], "id"), false);
});

test("audit filters reject unsupported actor, view, slug, and date inputs", () => {
  assert.throws(() => validatePlatformAuditFilters({ actor_type: "owner" }), { code: "INVALID_AUDIT_ACTOR_TYPE" });
  assert.throws(() => validatePlatformAuditFilters({ view: "secret" }), { code: "INVALID_AUDIT_VIEW" });
  assert.throws(() => validatePlatformAuditFilters({ restaurant: "not a slug" }), { code: "INVALID_AUDIT_RESTAURANT" });
  assert.throws(() => validatePlatformAuditFilters({ from: "2026-02-31" }), { code: "INVALID_AUDIT_DATE" });
  assert.throws(() => validatePlatformAuditFilters({ from: "2026-06-12", to: "2026-06-10" }), { code: "INVALID_AUDIT_DATE_RANGE" });
});
