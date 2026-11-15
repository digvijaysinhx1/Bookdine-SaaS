import { supabaseAdmin } from "../db/index.js";
import { conflict, forbidden, HttpError } from "../utils/httpError.js";
import { normalizeRole, ROLES, toDatabaseRole } from "../config/roles.js";
import { isActiveAccount } from "../utils/accountStatus.js";
import { createSupabaseAuthUser, deleteSupabaseAuthUser } from "./supabaseAuth.service.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { assertSubscriptionOperational, assertLimitAllowsIncrement } from "./entitlement.service.js";

const STAFF_COLUMNS = "tenant_id, name, email, phone, role, is_active, created_at";

const requireOwner = (role) => {
  if (normalizeRole(role) !== ROLES.RESTAURANT_ADMIN) throw forbidden("Only restaurant owners can manage staff", "OWNER_REQUIRED");
};

const requireTenant = (tenant_id) => {
  if (!tenant_id) throw new HttpError(401, "Authenticated user is missing tenant context", "TENANT_REQUIRED");
};

const normalizeStaff = (user) => ({
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: normalizeRole(user.role),
  is_active: isActiveAccount(user.is_active),
  created_at: user.created_at,
});

export const createStaffService = (db = supabaseAdmin, entitlementChecks = db === supabaseAdmin ? { assertSubscriptionOperational, assertLimitAllowsIncrement } : null) => {
  const listStaff = async ({ tenant_id, role } = {}) => {
    requireOwner(role);
    requireTenant(tenant_id);
    const { data, error } = await db.from("users").select(STAFF_COLUMNS).eq("tenant_id", tenant_id).order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    // Keep a second tenant boundary in the service in case a proxy, mock, or
    // unexpectedly broad data source returns rows outside the scoped query.
    return (data || []).filter((user) => String(user.tenant_id) === String(tenant_id)).map(normalizeStaff);
  };

  const createStaff = async ({ tenant_id, actor_id, actor_role, name, email, phone, password, role } = {}) => {
    requireOwner(actor_role);
    requireTenant(tenant_id);
    const normalizedRole = normalizeRole(role);
    if (![ROLES.STAFF, ROLES.MANAGER].includes(normalizedRole)) throw forbidden("Owners cannot assign the owner role", "ROLE_ASSIGNMENT_FORBIDDEN");

    if (entitlementChecks) {
      await entitlementChecks.assertSubscriptionOperational({ tenantId: tenant_id });
      const { count, error: usageError } = await db.from("users").select("id", { count: "exact", head: true }).eq("tenant_id", tenant_id).in("role", ["staff", "manager", "STAFF", "MANAGER"]).eq("is_active", "active");
      if (usageError) throw new Error(usageError.message);
      await entitlementChecks.assertLimitAllowsIncrement({ tenantId: tenant_id, entitlementKey: "max_staff", currentUsage: count || 0 });
    }

    const { data: existing, error: lookupError } = await db.from("users").select("id").eq("email", email).limit(1);
    if (lookupError) throw new Error(lookupError.message);
    if (existing?.length) throw conflict("An account with this email already exists", "DUPLICATE_EMAIL");

    const authUser = await createSupabaseAuthUser({ adminClient: db, email, password, name });
    try {
      const { data, error } = await db.from("users").insert({
        id: authUser.id,
        tenant_id,
        name,
        email,
        phone,
        role: toDatabaseRole(normalizedRole),
        is_active: "active",
      }).select(STAFF_COLUMNS).single();

      if (error) {
        if (error.code === "23505") throw conflict("An account with this email already exists", "DUPLICATE_EMAIL");
        if (error.code === "P0001") throw new HttpError(403, "Staff capacity could not be increased under the current subscription", error.message);
        throw new Error(error.message);
      }
      if (db === supabaseAdmin) {
        await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: actor_id, action: "staff.created", operation: "CREATE", resourceType: "staff", resourceId: authUser.id, after: { name, role: normalizedRole, is_active: true }, notification: { type: "staff.created", title: "Staff member added", message: `${name} was added as ${normalizedRole.toLowerCase()}.`, actionUrl: "/dashboard/staff" } });
        const { error: activityError } = await db.from("platform_activity").insert({
          actor_user_id: actor_id || null, action: "staff.created", target_type: "user", target_id: String(authUser.id),
          details: { name, tenant_id: String(tenant_id) },
        });
        if (activityError) console.error("Could not record staff creation activity", activityError);
      }
      return normalizeStaff(data);
    } catch (error) {
      const { error: profileCleanupError } = await db.from("users").delete().eq("id", authUser.id);
      if (profileCleanupError) console.error("Could not clean up partially inserted staff profile", profileCleanupError);
      try { await deleteSupabaseAuthUser(db, authUser.id); }
      catch (cleanupError) { console.error("Could not clean up orphaned Supabase Auth user after profile insert failure", cleanupError); }
      throw error;
    }
  };

  return { listStaff, createStaff };
};

const staffService = createStaffService();
export const listStaff = staffService.listStaff;
export const createStaff = staffService.createStaff;
