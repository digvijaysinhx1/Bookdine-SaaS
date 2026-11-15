import { supabaseAdmin } from "../db/index.js";
import { forbidden, HttpError } from "../utils/httpError.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { auditDateBoundary, validatePlatformAuditFilters } from "../validators/platformAudit.validator.js";

const fail = (error) => { if (error) throw new Error(error.message); };
const safePage = (value) => Math.max(1, Math.min(10000, Number.parseInt(value, 10) || 1));
const safePageSize = (value) => Math.max(1, Math.min(100, Number.parseInt(value, 10) || 30));
const hideInternalIds = (value) => {
  if (Array.isArray(value)) return value.map(hideInternalIds);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => {
    const normalized = key.toLowerCase();
    return normalized !== "id" && normalized !== "tenantid" && !normalized.endsWith("_id");
  }).map(([key, child]) => [key, hideInternalIds(child)]));
};
const publicEvent = (row, extra = {}) => ({
  id: row.id,
  action: row.event_action || `${String(row.action).toLowerCase()}.${row.entity_type}`,
  resource_type: row.resource_type || row.entity_type,
  timestamp: row.created_at,
  actor_type: row.actor_type,
  actor_name: extra.actorName || (row.actor_type === "system" ? "System" : row.actor_type === "customer" ? "Customer" : null),
  restaurant_name: extra.restaurantName || undefined,
  restaurant_slug: extra.restaurantSlug || undefined,
  before: hideInternalIds(row.before_data ?? row.old_values ?? null),
  after: hideInternalIds(row.after_data ?? row.new_values ?? null),
  details: hideInternalIds(row.metadata || {}),
});

export const getTenantAuditLogs = async ({ tenantId, user, page = 1, page_size: pageSize = 30, db = supabaseAdmin } = {}) => {
  if (!tenantId || String(user?.tenant_id) !== String(tenantId)) throw forbidden("Audit log access is limited to your restaurant", "TENANT_FORBIDDEN");
  const p = safePage(page); const size = safePageSize(pageSize);
  const { data, error, count } = await db.from("audit_logs")
    .select("id,tenant_id,user_id,actor_platform_admin_id,actor_type,action,event_action,entity_type,resource_type,created_at,old_values,new_values,before_data,after_data,metadata", { count: "exact" })
    .eq("tenant_id", tenantId).order("created_at", { ascending: false }).range((p - 1) * size, p * size - 1);
  fail(error);
  const userIds = [...new Set((data || []).map((row) => row.user_id).filter(Boolean))];
  const names = new Map();
  if (userIds.length) {
    const { data: users, error: usersError } = await db.from("users").select("id,name").in("id", userIds);
    fail(usersError); for (const item of users || []) names.set(item.id, item.name);
  }
  const adminIds = [...new Set((data || []).map((row) => row.actor_platform_admin_id).filter(Boolean))];
  if (adminIds.length) {
    const { data: admins, error: adminsError } = await db.from("platform_admins").select("id,name").in("id", adminIds);
    fail(adminsError); for (const item of admins || []) names.set(item.id, item.name);
  }
  return { items: (data || []).map((row) => publicEvent(row, { actorName: names.get(row.user_id || row.actor_platform_admin_id) })), total: count || 0, page: p, page_size: size };
};

export const getPlatformAuditLogs = async ({ filters = {}, actorId, db = supabaseAdmin, emit = emitDomainEvent } = {}) => {
  filters = validatePlatformAuditFilters(filters);
  const page = safePage(filters.page); const size = safePageSize(filters.page_size);
  const recordAccess = () => emit({ actorType: "platform_admin", actorId, action: "audit_logs.viewed", operation: "READ", resourceType: "audit_log_search", resourceId: "platform", metadata: { filters: { view: filters.view, restaurant: filters.restaurant || null, actor_type: filters.actor_type || null, actor_role: filters.actor_role || null, actor: filters.actor || null, action: filters.action || null, resource_type: filters.resource_type || null, from: filters.from || null, to: filters.to || null, page } } });
  let tenantId = null;
  if (filters.restaurant) {
    const { data: tenant, error } = await db.from("tenants").select("id").eq("slug", filters.restaurant).maybeSingle();
    fail(error); if (!tenant) { await recordAccess(); return { items: [], total: 0, page, page_size: size }; } tenantId = tenant.id;
  }
  let actorUserIds = null;
  if (filters.actor) {
    const search = filters.actor.replace(/[(),%_*]/g, " ").trim();
    if (!search) { await recordAccess(); return { items: [], total: 0, page, page_size: size }; }
    const pattern = `%${search}%`;
    const matches = await Promise.all([
      (() => { let q = db.from("users").select("id").ilike("name", pattern).limit(50); if (tenantId) q = q.eq("tenant_id", tenantId); return q; })(),
      (() => { let q = db.from("users").select("id").ilike("email", pattern).limit(50); if (tenantId) q = q.eq("tenant_id", tenantId); return q; })(),
      db.from("platform_admins").select("id").ilike("name", pattern).limit(50),
      db.from("platform_admins").select("id").ilike("email", pattern).limit(50),
    ]);
    for (const result of matches) fail(result.error);
    actorUserIds = [...new Set(matches.flatMap((result) => (result.data || []).map((item) => item.id)))];
    if (!actorUserIds.length) { await recordAccess(); return { items: [], total: 0, page, page_size: size }; }
  }
  let actorRoleIds = null;
  if (filters.actor_role) {
    let roleQuery = db.from("users").select("id").in("role", [filters.actor_role, filters.actor_role.toUpperCase()]);
    if (tenantId) roleQuery = roleQuery.eq("tenant_id", tenantId);
    const { data, error } = await roleQuery.limit(500);
    fail(error);
    actorRoleIds = (data || []).map((item) => item.id);
    if (!actorRoleIds.length) { await recordAccess(); return { items: [], total: 0, page, page_size: size }; }
  }
  let query = db.from("audit_logs").select("id,tenant_id,user_id,actor_platform_admin_id,actor_type,action,event_action,entity_type,resource_type,resource_id,created_at,old_values,new_values,before_data,after_data,metadata", { count: "exact" });
  if (tenantId) query = query.eq("tenant_id", tenantId);
  if (filters.actor && actorUserIds) query = query.or(`user_id.in.(${actorUserIds.join(",")}),actor_platform_admin_id.in.(${actorUserIds.join(",")})`);
  if (actorRoleIds) query = query.in("user_id", actorRoleIds).eq("actor_type", "restaurant_user");
  if (filters.view === "restaurant") query = query.neq("actor_type", "platform_admin");
  if (filters.view === "platform") query = query.eq("actor_type", "platform_admin");
  if (filters.actor_type) query = query.eq("actor_type", filters.actor_type);
  if (filters.action) query = query.eq("event_action", filters.action);
  if (filters.resource_type) query = query.eq("resource_type", filters.resource_type);
  if (filters.from) query = query.gte("created_at", auditDateBoundary(filters.from));
  if (filters.to) query = query.lt("created_at", auditDateBoundary(filters.to, { endExclusive: true }));
  const { data, error, count } = await query.order("created_at", { ascending: false }).range((page - 1) * size, page * size - 1);
  fail(error);
  const tenantIds = [...new Set((data || []).map((row) => row.tenant_id).filter(Boolean))];
  const userIds = [...new Set((data || []).flatMap((row) => [row.user_id, row.actor_platform_admin_id]).filter(Boolean))];
  const [tenantsResult, usersResult, adminsResult] = await Promise.all([
    tenantIds.length ? db.from("tenants").select("id,name,slug").in("id", tenantIds) : Promise.resolve({ data: [], error: null }),
    userIds.length ? db.from("users").select("id,name").in("id", userIds) : Promise.resolve({ data: [], error: null }),
    userIds.length ? db.from("platform_admins").select("id,name").in("id", userIds) : Promise.resolve({ data: [], error: null }),
  ]);
  fail(tenantsResult.error); fail(usersResult.error); fail(adminsResult.error);
  const restaurants = new Map((tenantsResult.data || []).map((tenant) => [tenant.id, tenant]));
  const actors = new Map([...(usersResult.data || []), ...(adminsResult.data || [])].map((actor) => [actor.id, actor.name]));
  const items = (data || []).map((row) => {
    const tenant = restaurants.get(row.tenant_id);
    return { ...publicEvent(row, { actorName: actors.get(row.user_id || row.actor_platform_admin_id), restaurantName: tenant?.name, restaurantSlug: tenant?.slug }), ...(row.tenant_id ? {} : { scope: "platform" }) };
  });
  await recordAccess();
  return { items, total: count || 0, page, page_size: size };
};

export const getPlatformAuditRestaurants = async ({ search = "", db = supabaseAdmin } = {}) => {
  const term = String(search).replace(/[(),%_*]/g, " ").trim().slice(0, 120);
  let query = db.from("tenants").select("name,slug");
  if (term) query = query.or(`name.ilike.%${term}%,slug.ilike.%${term}%`);
  const { data, error } = await query.order("name", { ascending: true }).limit(100);
  fail(error);
  return (data || []).map(({ name, slug }) => ({ name, slug }));
};

export const forbiddenAuditMutation = () => { throw new HttpError(405, "Audit logs are append-only", "AUDIT_LOG_READ_ONLY"); };
