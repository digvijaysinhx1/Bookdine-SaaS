import { supabaseAdmin } from "../db/index.js";
import { conflict, forbidden, HttpError } from "../utils/httpError.js";

export const CURRENT_SUBSCRIPTION_STATUSES = Object.freeze(["trialing", "active", "past_due", "suspended"]);
const OPERATIONAL_STATUSES = new Set(["trialing", "active"]);
const fail = (error) => { if (error) throw new Error(error.message); };
const notFound = (message, code) => new HttpError(404, message, code);
const asValue = (value, valueType) => {
  if (typeof value !== "string") return value;
  try {
    const decoded = JSON.parse(value);
    if (valueType === "string") return typeof decoded === "string" ? decoded : value;
    return decoded;
  } catch {
    // JSONB string scalars may already be decoded by the database client.
    return value;
  }
};
const requireTenant = (tenantId) => { if (!tenantId) throw new HttpError(401, "Authenticated user is missing tenant context", "TENANT_REQUIRED"); };

export const createEntitlementService = ({ db = supabaseAdmin, now = () => new Date() } = {}) => {
  const getCurrentSubscription = async (tenantId) => {
    requireTenant(tenantId);
    let { data, error } = await db.from("subscriptions").select("*").eq("tenant_id", tenantId).in("status", CURRENT_SUBSCRIPTION_STATUSES).order("created_at", { ascending: false }).limit(2);
    fail(error);
    if (!data?.length) {
      const latest = await db.from("subscriptions").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(1);
      data = latest.data;
      error = latest.error;
      fail(error);
    }
    if (!data?.length) throw notFound("No current subscription is configured for this restaurant", "SUBSCRIPTION_NOT_FOUND");
    if (data.length > 1) throw new HttpError(500, "Multiple current subscriptions are configured", "SUBSCRIPTION_CONFIGURATION_ERROR");
    const { data: plan, error: planError } = await db.from("plans").select("id,name,slug,description,is_active,display_order").eq("id", data[0].plan_id).maybeSingle();
    fail(planError); if (!plan) throw new HttpError(500, "Subscription plan is missing", "SUBSCRIPTION_CONFIGURATION_ERROR");
    return { ...data[0], plan };
  };

  const resolveTenantEntitlements = async (tenantId) => {
    const subscription = await getCurrentSubscription(tenantId);
    const [{ data: definitions, error: definitionsError }, { data: planRows, error: planError }, { data: overrides, error: overridesError }] = await Promise.all([
      db.from("entitlement_definitions").select("entitlement_key,value_type,default_value,is_security_sensitive"),
      db.from("plan_entitlements").select("entitlement_key,value").eq("plan_id", subscription.plan_id),
      db.from("tenant_entitlement_overrides").select("entitlement_key,value").eq("tenant_id", tenantId),
    ]);
    fail(definitionsError); fail(planError); fail(overridesError);
    const valueTypes = new Map((definitions || []).map((definition) => [definition.entitlement_key, definition.value_type]));
    const planValues = new Map((planRows || []).map((row) => [row.entitlement_key, asValue(row.value, valueTypes.get(row.entitlement_key))]));
    const overrideValues = new Map((overrides || []).map((row) => [row.entitlement_key, asValue(row.value, valueTypes.get(row.entitlement_key))]));
    const operational = OPERATIONAL_STATUSES.has(subscription.status);
    const entries = (definitions || []).map((definition) => {
      const hasOverride = overrideValues.has(definition.entitlement_key);
      const hasPlanValue = planValues.has(definition.entitlement_key);
      const safeDefault = definition.is_security_sensitive && definition.value_type === "boolean" ? false : asValue(definition.default_value, definition.value_type);
      const configured = hasOverride ? overrideValues.get(definition.entitlement_key) : hasPlanValue ? planValues.get(definition.entitlement_key) : safeDefault;
      const value = definition.is_security_sensitive && !operational ? (definition.value_type === "boolean" ? false : definition.value_type === "integer" ? 0 : "") : configured;
      return [definition.entitlement_key, { value, value_type: definition.value_type, source: hasOverride ? "tenant_override" : hasPlanValue ? "plan" : "safe_default", configured: hasOverride || hasPlanValue }];
    });
    return { subscription, effective_entitlements: Object.fromEntries(entries) };
  };

  const getEffectiveEntitlement = async ({ tenantId, entitlementKey }) => {
    const resolved = await resolveTenantEntitlements(tenantId);
    if (!Object.hasOwn(resolved.effective_entitlements, entitlementKey)) throw new HttpError(400, "Entitlement key is not defined", "UNKNOWN_ENTITLEMENT");
    return { ...resolved.effective_entitlements[entitlementKey], plan_slug: resolved.subscription.plan.slug, subscription_status: resolved.subscription.status };
  };

  const assertSubscriptionOperational = async ({ tenantId }) => {
    let subscription;
    try { subscription = await getCurrentSubscription(tenantId); }
    catch (error) {
      if (error.code !== "SUBSCRIPTION_NOT_FOUND") throw error;
      const { data: historical, error: lookupError } = await db.from("subscriptions").select("status").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(1);
      fail(lookupError);
      if (historical?.length) throw forbidden("This subscription is not active for new operations", "SUBSCRIPTION_INACTIVE");
      throw error;
    }
    if (!OPERATIONAL_STATUSES.has(subscription.status)) throw forbidden("This subscription is not active for new operations", "SUBSCRIPTION_INACTIVE");
    return subscription;
  };

  const assertFeatureEnabled = async ({ tenantId, entitlementKey }) => {
    const subscription = await assertSubscriptionOperational({ tenantId });
    const resolved = await resolveTenantEntitlements(tenantId);
    const entitlement = resolved.effective_entitlements[entitlementKey];
    if (!entitlement || entitlement.value_type !== "boolean") throw forbidden("Feature access could not be safely resolved", "FEATURE_NOT_AVAILABLE");
    if (entitlement.value !== true) throw forbidden("This feature is not available on the current subscription", "FEATURE_NOT_AVAILABLE");
    return { subscription, entitlement };
  };

  const getMonthlyReservationUsage = async ({ tenantId, timezone }) => {
    if (!timezone) {
      const { data: tenant, error: tenantError } = await db.from("tenants").select("timezone").eq("id", tenantId).maybeSingle();
      fail(tenantError);
      timezone = tenant?.timezone || "Asia/Kolkata";
    }
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now()));
    const [year, month] = localDate.split("-").map(Number);
    const start = new Date(Date.UTC(year, month - 1, 1));
    const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const { count, error } = await db.from("reservations").select("id,tenant_tables!inner(tenant_id)", { count: "exact", head: true }).eq("tenant_tables.tenant_id", tenantId).gte("reservation_date", start.toISOString().slice(0, 10)).lt("reservation_date", next.toISOString().slice(0, 10)).neq("status", "cancelled").neq("status", "CANCELLED");
    fail(error); return count || 0;
  };

  const getUsage = async ({ tenantId }) => {
    requireTenant(tenantId);
    const { subscription, effective_entitlements } = await resolveTenantEntitlements(tenantId);
    const { data: tenant, error: tenantError } = await db.from("tenants").select("timezone").eq("id", tenantId).maybeSingle(); fail(tenantError);
    if (!tenant) throw notFound("Restaurant was not found", "TENANT_NOT_FOUND");
    const [tables, staff, monthlyReservations] = await Promise.all([
      db.from("tenant_tables").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
      db.from("users").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).in("role", ["staff", "manager", "STAFF", "MANAGER"]).eq("is_active", "active"),
      getMonthlyReservationUsage({ tenantId, timezone: tenant.timezone }),
    ]);
    fail(tables.error); fail(staff.error);
    const current = { current_tables: tables.count || 0, current_staff: staff.count || 0, current_locations: 1, monthly_reservations: monthlyReservations };
    const limitKeys = ["max_tables", "max_staff", "max_locations", "max_monthly_reservations"];
    const limits = Object.fromEntries(limitKeys.map((key) => [key, effective_entitlements[key]?.value ?? 0]));
    const customCapacityNotConfigured = subscription.plan.slug === "enterprise" ? limitKeys.filter((key) => effective_entitlements[key]?.value === 0) : [];
    const comparisons = [["current_tables", "max_tables"], ["current_staff", "max_staff"], ["current_locations", "max_locations"], ["monthly_reservations", "max_monthly_reservations"]];
    const overLimit = comparisons.flatMap(([usageKey, limitKey]) => limits[limitKey] > 0 && current[usageKey] > limits[limitKey] ? [{ usage: usageKey, current: current[usageKey], limit: limits[limitKey], over_by: current[usageKey] - limits[limitKey] }] : []);
    return { plan: subscription.plan.name, status: subscription.status, billing_interval: subscription.billing_interval, current_period_start: subscription.current_period_start, current_period_end: subscription.current_period_end, current, limits, custom_capacity_not_configured: customCapacityNotConfigured, over_limit: overLimit, downgrade_requires_resolution: overLimit.length > 0 };
  };

  const assertLimitAllowsIncrement = async ({ tenantId, entitlementKey, currentUsage }) => {
    const subscription = await assertSubscriptionOperational({ tenantId });
    const entitlement = await getEffectiveEntitlement({ tenantId, entitlementKey });
    if (entitlement.value_type !== "integer" || !Number.isSafeInteger(entitlement.value) || entitlement.value < 0 || !entitlement.configured) throw forbidden("Subscription capacity could not be safely resolved", "PLAN_ENTITLEMENT_UNAVAILABLE");
    if (entitlement.value === 0 && entitlement.plan_slug === "enterprise") throw forbidden("Custom capacity has not been configured for this Enterprise restaurant", "ENTERPRISE_LIMIT_NOT_CONFIGURED");
    if (currentUsage >= entitlement.value) throw conflict(`The ${entitlementKey.replace(/^max_/, "").replaceAll("_", " ")} limit has been reached (${entitlement.value}).`, "PLAN_LIMIT_REACHED");
    return { limit: entitlement.value, current: currentUsage, subscription };
  };

  return { getCurrentSubscription, resolveTenantEntitlements, getEffectiveEntitlement, assertSubscriptionOperational, assertFeatureEnabled, getMonthlyReservationUsage, getUsage, assertLimitAllowsIncrement };
};

const entitlementService = createEntitlementService();
export const getCurrentSubscription = entitlementService.getCurrentSubscription;
export const resolveTenantEntitlements = entitlementService.resolveTenantEntitlements;
export const getEffectiveEntitlement = entitlementService.getEffectiveEntitlement;
export const assertSubscriptionOperational = entitlementService.assertSubscriptionOperational;
export const assertFeatureEnabled = entitlementService.assertFeatureEnabled;
export const getMonthlyReservationUsage = entitlementService.getMonthlyReservationUsage;
export const getUsage = entitlementService.getUsage;
export const assertLimitAllowsIncrement = entitlementService.assertLimitAllowsIncrement;
