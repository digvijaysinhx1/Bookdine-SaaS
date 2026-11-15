import test from "node:test";
import assert from "node:assert/strict";
import { ROLES } from "../src/config/roles.js";
import { createStaffService } from "../src/services/staff.service.js";
import { createSupabasePasswordVerifier } from "../src/services/supabaseAuth.service.js";
import { isInactiveAccount } from "../src/utils/accountStatus.js";

const makeDb = ({ existing = [], profileError = null, authCreateError = null } = {}) => {
  const state = { insertPayload: null, createdAuth: null, deletedAuthIds: [], profileDeletes: [] };
  const db = {
    state,
    auth: { admin: {
      async createUser(payload) {
        state.createdAuth = payload;
        return authCreateError ? { data: null, error: authCreateError } : { data: { user: { id: "auth-user-uuid" } }, error: null };
      },
      async deleteUser(id) { state.deletedAuthIds.push(id); return { error: null }; },
    } },
    from(table) {
      const query = {
        operation: null,
        payload: null,
        select() { return this; },
        eq(column, value) { this[column] = value; return this; },
        limit() { return Promise.resolve({ data: existing, error: null }); },
        order() { return Promise.resolve({ data: [], error: null }); },
        insert(payload) { this.operation = "insert"; this.payload = payload; state.insertPayload = payload; return this; },
        delete() { this.operation = "delete"; return this; },
        single() {
          if (profileError) return Promise.resolve({ data: null, error: profileError });
          return Promise.resolve({ data: { ...this.payload, created_at: "2026-11-01T00:00:00Z" }, error: null });
        },
      };
      if (table === "users") {
        const originalEq = query.eq;
        query.eq = function(column, value) {
          if (this.operation === "delete") state.profileDeletes.push(value);
          return originalEq.call(this, column, value);
        };
      }
      return query;
    },
  };
  return db;
};

const createArgs = {
  tenant_id: "tenant-uuid",
  actor_role: ROLES.RESTAURANT_ADMIN,
  name: "Taylor Staff",
  email: "taylor@example.com",
  phone: "+91 98765 43210",
  password: "temporary password 123",
  role: ROLES.STAFF,
};

test("staff creation creates a Supabase Auth user and matching active profile without storing a password", async () => {
  const db = makeDb();
  const staff = await createStaffService(db).createStaff(createArgs);

  assert.equal(db.state.createdAuth.email, createArgs.email);
  assert.equal(db.state.createdAuth.password, createArgs.password);
  assert.equal(db.state.createdAuth.email_confirm, true);
  assert.deepEqual(db.state.insertPayload, {
    id: "auth-user-uuid",
    tenant_id: "tenant-uuid",
    name: "Taylor Staff",
    email: "taylor@example.com",
    phone: "+91 98765 43210",
    role: "staff",
    is_active: "active",
  });
  assert.equal(staff.role, ROLES.STAFF);
  assert.equal(staff.is_active, true);
  assert.equal(Object.hasOwn(staff, "password"), false);
  assert.equal(Object.hasOwn(db.state.insertPayload, "password"), false);
  assert.equal(Object.hasOwn(db.state.insertPayload, "password_hash"), false);
});

test("Supabase Auth duplicate email becomes a conflict", async () => {
  const db = makeDb({ authCreateError: { code: "email_exists", message: "User already registered" } });
  await assert.rejects(createStaffService(db).createStaff(createArgs), { code: "DUPLICATE_EMAIL", statusCode: 409 });
  assert.equal(db.state.insertPayload, null);
  assert.deepEqual(db.state.deletedAuthIds, []);
});

test("existing profile email is rejected before creating another Auth user", async () => {
  const db = makeDb({ existing: [{ id: "existing-profile" }] });
  await assert.rejects(createStaffService(db).createStaff(createArgs), { code: "DUPLICATE_EMAIL", statusCode: 409 });
  assert.equal(db.state.createdAuth, null);
});

test("staff listing rejects rows from other tenants even if the data source returns them", async () => {
  const tenantRows = [
    { tenant_id: "tenant-uuid", name: "Local Staff", email: "local@example.com", role: "staff", is_active: "active" },
    { tenant_id: "other-tenant-uuid", name: "Other Staff", email: "other@example.com", role: "staff", is_active: "active" },
  ];
  const recordedFilters = [];
  const db = {
    from(table) {
      assert.equal(table, "users");
      const query = {
        select(columns) { assert.match(columns, /tenant_id/); return this; },
        eq(column, value) { recordedFilters.push([column, value]); return this; },
        order: async () => ({ data: tenantRows, error: null }),
      };
      return query;
    },
  };

  const staff = await createStaffService(db).listStaff({ tenant_id: "tenant-uuid", role: ROLES.RESTAURANT_ADMIN });
  assert.deepEqual(recordedFilters, [["tenant_id", "tenant-uuid"]]);
  assert.deepEqual(staff.map(({ email }) => email), ["local@example.com"]);
  assert.equal(Object.hasOwn(staff[0], "tenant_id"), false);
});

test("profile insert failure removes the newly created Auth account", async () => {
  const db = makeDb({ profileError: { code: "23503", message: "profile insert failed" } });
  await assert.rejects(createStaffService(db).createStaff(createArgs), /profile insert failed/);
  assert.deepEqual(db.state.deletedAuthIds, ["auth-user-uuid"]);
});

test("staff password login uses Supabase Auth and resolves the profile by matching UUID", async () => {
  let authCredentials;
  let profileId;
  const authClient = { auth: { async signInWithPassword(credentials) { authCredentials = credentials; return { data: { user: { id: "auth-user-uuid" } }, error: null }; } } };
  const profile = { id: "auth-user-uuid", tenant_id: "tenant-uuid", role: "staff", is_active: "active" };
  const profileClient = { from() { return { select() { return this; }, eq(column, value) { if (column === "id") profileId = value; return this; }, maybeSingle: async () => ({ data: profile, error: null }) }; } };
  const verify = createSupabasePasswordVerifier({ authClient, profileClient });
  assert.equal(await verify({ email: createArgs.email, password: createArgs.password }), profile);
  assert.deepEqual(authCredentials, { email: createArgs.email, password: createArgs.password });
  assert.equal(profileId, "auth-user-uuid");
});

test("staff login rejects an Auth user without the matching profile UUID", async () => {
  const authClient = { auth: { async signInWithPassword() { return { data: { user: { id: "auth-user-uuid" } }, error: null }; } } };
  const queriedColumns = [];
  const profileClient = { from() { return { select() { return this; }, eq(column) { queriedColumns.push(column); return this; }, maybeSingle: async () => ({ data: null, error: null }) }; } };
  const verify = createSupabasePasswordVerifier({ authClient, profileClient });
  await assert.rejects(verify({ email: createArgs.email, password: createArgs.password }), { code: "USER_PROFILE_NOT_FOUND" });
  assert.deepEqual(queriedColumns, ["id"]);
});

test("inactive and suspended profiles are blocked by the shared auth status check", () => {
  assert.equal(isInactiveAccount("inactive"), true);
  assert.equal(isInactiveAccount("suspended"), true);
  assert.equal(isInactiveAccount("active"), false);
});
