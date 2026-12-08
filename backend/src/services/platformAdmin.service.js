import jwt from "jsonwebtoken";
import { supabase, supabaseAdmin } from "../db/index.js";
import { forbidden, unauthorized, HttpError } from "../utils/httpError.js";
import { emitDomainEvent } from "./domainEvents.service.js";

const fail = (error) => { if (error) throw new Error(error.message); };
const db = supabaseAdmin;
const adminToken = (id) => jwt.sign({ sub: String(id), token_type: "platform_admin_access" }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m", issuer: process.env.JWT_ISSUER || "bookdine-api", audience: "bookdine-platform-admin" });
const platformAdminUser = (admin) => ({ name: admin.name, email: admin.email, role: "PLATFORM_ADMIN" });

export const createPlatformAdminLogin = ({ authClient = supabase, profileClient = db, issueToken = adminToken } = {}) => async ({ email, password }) => {
  const { data: authData, error: authError } = await authClient.auth.signInWithPassword({ email, password });
  if (authError || !authData?.user?.id) throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  const { data: admin, error } = await profileClient.from("platform_admins").select("id,name,email,is_active").eq("id", authData.user.id).maybeSingle();
  fail(error);
  if (!admin) throw forbidden("Platform administrator access is required", "PLATFORM_ADMIN_REQUIRED");
  if (!admin.is_active) throw forbidden("Account is inactive", "ACCOUNT_INACTIVE");
  if (profileClient === db) await emitDomainEvent({ actorType: "platform_admin", actorId: admin.id, action: "platform_admin.login", operation: "READ", resourceType: "platform_admin", resourceId: admin.id });
  return { access_token: issueToken(admin.id), refresh_token: authData.session?.refresh_token || null, token_type: "Bearer", expires_in: process.env.JWT_ACCESS_EXPIRES_IN || "15m", user: platformAdminUser(admin) };
};
export const login = createPlatformAdminLogin();
export const getCurrentPlatformAdmin = async (adminId) => {
  const { data, error } = await db.from("platform_admins").select("id,name,email,is_active").eq("id", adminId).maybeSingle();
  fail(error);
  if (!data) throw forbidden("Platform administrator access is required", "PLATFORM_ADMIN_REQUIRED");
  if (!data.is_active) throw forbidden("Account is inactive", "ACCOUNT_INACTIVE");
  return platformAdminUser(data);
};

export const createPlatformAdminSessionService = ({ authClient = supabase, profileClient = db, issueToken = adminToken } = {}) => {
  const refresh = async ({ refresh_token, access_token }) => {
    if (typeof refresh_token !== "string" || refresh_token.length < 20 || typeof access_token !== "string") throw unauthorized("The admin session has expired. Please sign in again.", "INVALID_REFRESH_SESSION");
    let claims;
    try { claims = jwt.verify(access_token, process.env.JWT_SECRET, { issuer: process.env.JWT_ISSUER || "bookdine-api", audience: "bookdine-platform-admin", ignoreExpiration: true }); }
    catch { throw unauthorized("The admin session is invalid. Please sign in again.", "INVALID_REFRESH_SESSION"); }
    if (claims.token_type !== "platform_admin_access" || !claims.sub) throw unauthorized("The admin session is invalid. Please sign in again.", "INVALID_REFRESH_SESSION");
    const { data, error } = await authClient.auth.refreshSession({ refresh_token });
    if (error || !data?.user?.id || !data?.session) throw unauthorized("The admin session has expired. Please sign in again.", "INVALID_REFRESH_TOKEN");
    if (String(claims.sub) !== String(data.user.id)) throw unauthorized("The admin session does not match this account.", "INVALID_REFRESH_SESSION");
    const { data: admin, error: profileError } = await profileClient.from("platform_admins").select("id,name,email,is_active").eq("id", data.user.id).maybeSingle();
    fail(profileError);
    if (!admin) throw forbidden("Platform administrator access is required", "PLATFORM_ADMIN_REQUIRED");
    if (!admin.is_active) throw forbidden("Account is inactive", "ACCOUNT_INACTIVE");
    return { access_token: issueToken(admin.id), refresh_token: data.session.refresh_token, token_type: "Bearer", expires_in: process.env.JWT_ACCESS_EXPIRES_IN || "15m", user: platformAdminUser(admin) };
  };

  const logout = async ({ refresh_token }) => {
    if (typeof refresh_token === "string" && refresh_token.length > 20) {
      try {
        const { data } = await authClient.auth.refreshSession({ refresh_token });
        if (data?.session?.access_token) await profileClient.auth.admin.signOut(data.session.access_token, "local");
      } catch { /* Local logout still succeeds if the remote session is already expired. */ }
    }
    return { message: "Logged out successfully." };
  };

  return { refresh, logout };
};
const platformAdminSession = createPlatformAdminSessionService();
export const refreshPlatformAdminSession = platformAdminSession.refresh;
export const logoutPlatformAdminSession = platformAdminSession.logout;

export const overview = async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [tenants, activeTenants, inactiveTenants, users, staff, reservations, todays, recentTenants, activity] = await Promise.all([
    db.from("tenants").select("id", { count: "exact", head: true }),
    db.from("tenants").select("id", { count: "exact", head: true }).eq("is_active", "active"),
    db.from("tenants").select("id", { count: "exact", head: true }).neq("is_active", "active"),
    db.from("users").select("id", { count: "exact", head: true }),
    db.from("users").select("id", { count: "exact", head: true }).in("role", ["STAFF", "staff", "MANAGER", "manager"]),
    db.from("reservations").select("id", { count: "exact", head: true }),
    db.from("reservations").select("id", { count: "exact", head: true }).eq("reservation_date", today),
    db.from("tenants").select("name,email,phone,is_active,created_at").order("created_at", { ascending: false }).limit(8),
    db.from("platform_activity").select("id,action,target_type,details,created_at").order("created_at", { ascending: false }).limit(12),
  ]);
  for (const result of [tenants, activeTenants, inactiveTenants, users, staff, reservations, todays, recentTenants, activity]) fail(result.error);
  return { totals: { restaurants: tenants.count, active_restaurants: activeTenants.count, inactive_restaurants: inactiveTenants.count, users: users.count, staff: staff.count, reservations: reservations.count, reservations_today: todays.count }, recent_restaurants: recentTenants.data, recent_activity: (activity.data || []).map(({ details, ...event }) => ({ ...event, details: Object.fromEntries(Object.entries(details || {}).filter(([key]) => !key.toLowerCase().includes("tenant") && !key.toLowerCase().endsWith("_id"))) })) };
};

export const listRestaurants = async ({ search = "", status = "", page = 1 } = {}) => {
  let q = db.from("tenants").select("id,name,email,phone,slug,is_active,created_at", { count: "exact" });
  if (search) { const term = String(search).replace(/[(),%_*]/g, " ").trim(); if (term) q = q.or(`name.ilike.%${term}%,email.ilike.%${term}%`); }
  if (status === "active") q = q.eq("is_active", "active");
  if (status === "inactive") q = q.neq("is_active", "active");
  const p = Math.max(1, Number(page) || 1); const { data, error, count } = await q.order("created_at", { ascending: false }).range((p - 1) * 25, p * 25 - 1); fail(error);
  const items = await Promise.all((data || []).map(async tenant => {
    const [usersResult, reservationsResult] = await Promise.all([
      db.from("users").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id),
      db.from("reservations").select("id,tenant_tables!inner(tenant_id)", { count: "exact", head: true }).eq("tenant_tables.tenant_id", tenant.id),
    ]);
    fail(usersResult.error); fail(reservationsResult.error);
    const { id, ...publicTenant } = tenant;
    return { ...publicTenant, total_users: usersResult.count || 0, total_reservations: reservationsResult.count || 0 };
  }));
  return { items, total: count, page: p };
};

export const restaurantDetails = async (slug) => {
  const { data: tenant, error } = await db.from("tenants").select("id,name,email,phone,address,slug,created_at,is_active,opening_time,closing_time,timezone").eq("slug", slug).maybeSingle();
  fail(error);
  if (!tenant) throw new HttpError(404, "Restaurant not found", "RESTAURANT_NOT_FOUND");
  const statusNames = ["PENDING", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "NO_SHOW"];
  const reservationCounts = await Promise.all(["__all", ...statusNames].map((status) => {
    let query = db.from("reservations").select("id,tenant_tables!inner(tenant_id)", { count: "exact", head: true }).eq("tenant_tables.tenant_id", tenant.id);
    if (status !== "__all") query = query.in("status", [status, status.toLowerCase()]);
    return query;
  }));
  const [{ data: users, error: userError }, { data: activity, error: activityError }] = await Promise.all([
    db.from("users").select("name,email,phone,role,is_active,created_at").eq("tenant_id", tenant.id).order("created_at", { ascending: true }).limit(500),
    db.from("platform_activity").select("id,action,target_type,details,created_at").eq("target_id", slug).order("created_at", { ascending: false }).limit(10),
  ]);
  fail(userError); fail(activityError); for (const result of reservationCounts) fail(result.error);
  const { id, ...publicTenant } = tenant;
  const byStatus = Object.fromEntries(statusNames.map((status, index) => [status, reservationCounts[index + 1].count || 0]));
  return { restaurant: publicTenant, users: users || [], reservation_stats: { total: reservationCounts[0].count || 0, by_status: byStatus }, recent_activity: (activity || []).filter(event => event.details?.slug === slug || event.details?.name === tenant.name).map(({ details, ...event }) => ({ ...event, details: Object.fromEntries(Object.entries(details || {}).filter(([key]) => !key.toLowerCase().includes("tenant") && !key.toLowerCase().endsWith("_id"))) })) };
};

export const setRestaurantStatus = async ({ slug, active, actorId }) => {
  const { data: previous, error: lookupError } = await db.from("tenants").select("id,name,slug,is_active").eq("slug", slug).maybeSingle(); fail(lookupError);
  if (!previous) throw new HttpError(404, "Restaurant not found", "RESTAURANT_NOT_FOUND");
  const { data: tenant, error } = await db.from("tenants").update({ is_active: active ? "active" : "inactive" }).eq("slug", slug).select("id,name,slug,is_active").maybeSingle(); fail(error);
  if (!tenant) throw new HttpError(404, "Restaurant not found", "RESTAURANT_NOT_FOUND");
  if (previous.is_active !== tenant.is_active) {
    const event = { tenantId: tenant.id, actorType: "platform_admin", actorId, action: active ? "restaurant.activated" : "restaurant.deactivated", operation: "UPDATE", resourceType: "restaurant", resourceId: tenant.id, before: { name: previous.name, slug: previous.slug, is_active: previous.is_active }, after: { name: tenant.name, slug: tenant.slug, is_active: tenant.is_active }, notification: { type: "restaurant.status", title: active ? "Restaurant activated" : "Restaurant deactivated", message: `${tenant.name} was ${active ? "activated" : "deactivated"}.`, actionUrl: `/platform-admin/restaurants/${tenant.slug}` }, notifyPlatformAdmins: true };
    await emitDomainEvent(event);
    const { error: logError } = await db.from("platform_activity").insert({ actor_platform_admin_id: actorId, action: event.action, target_type: "restaurant", target_id: tenant.slug, details: { name: tenant.name, slug: tenant.slug } });
    if (logError) console.error("Could not record platform activity", logError);
  }
  return { name: tenant.name, is_active: tenant.is_active };
};

export const listUsers = async ({ search = "", role = "", status = "", page = 1 } = {}) => {
  let q = db.from("users").select("id,name,email,role,is_active,created_at,tenants(name)", { count: "exact" });
  if (search) { const term = String(search).replace(/[(),%_*]/g, " ").trim(); if (term) q = q.or(`name.ilike.%${term}%,email.ilike.%${term}%`); }
  if (role) q = q.eq("role", ({ RESTAURANT_ADMIN: "owner", STAFF: "staff", MANAGER: "manager" })[String(role).toUpperCase()] || role);
  if (status === "active") q = q.eq("is_active", "active"); if (status === "inactive") q = q.neq("is_active", "active");
  const p = Math.max(1, Number(page) || 1); const { data, error, count } = await q.order("created_at", { ascending: false }).range((p - 1) * 50, p * 50 - 1); fail(error);
  return { items: (data || []).map(({ id, tenants, ...u }) => ({ name: u.name, email: u.email, role: u.role, restaurant_name: tenants?.name || null, is_active: u.is_active, created_at: u.created_at })), total: count, page: p };
};

export const listReservations = async ({ date = "", restaurant = "", status = "", page = 1 } = {}) => {
  let q = db.from("reservations").select("id,customer_name,guests,reservation_date,start_time,status,source,tenant_tables!inner(tenant_id,tenants(name))", { count: "exact" });
  if (date) q = q.eq("reservation_date", date); if (status) q = q.eq("status", status);
  if (restaurant) {
    const { data: tenant, error: tenantError } = await db.from("tenants").select("id").eq("slug", restaurant).maybeSingle(); fail(tenantError);
    if (!tenant) return { items: [], total: 0, page: Math.max(1, Number(page) || 1) };
    q = q.eq("tenant_tables.tenant_id", tenant.id);
  }
  const p = Math.max(1, Number(page) || 1); const { data, error, count } = await q.order("reservation_date", { ascending: false }).order("start_time", { ascending: false }).range((p - 1) * 50, p * 50 - 1); fail(error);
  return { items: (data || []).map(r => ({ reference: String(r.id), restaurant_name: r.tenant_tables?.tenants?.name, customer_name: r.customer_name, date: r.reservation_date, time: r.start_time, guests: r.guests, status: r.status, source: r.source })), total: count, page: p };
};

export const logActivity = async ({ actorId, action, targetType, targetId, details = {} }) => {
  const { error } = await db.from("platform_activity").insert({ actor_platform_admin_id: actorId, action, target_type: targetType, target_id: targetId ? String(targetId) : null, details }); fail(error);
};
