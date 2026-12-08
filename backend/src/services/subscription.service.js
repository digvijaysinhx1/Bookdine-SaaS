import { supabaseAdmin } from "../db/index.js";
import { badRequest, conflict, forbidden, HttpError } from "../utils/httpError.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { createEntitlementService } from "./entitlement.service.js";

const CURRENT_STATUSES = ["trialing", "active", "past_due", "suspended"];
const VALID_STATUSES = [...CURRENT_STATUSES, "cancelled", "expired"];
const fail = (error) => { if (error) throw new Error(error.message); };
const notFound = (message, code) => new HttpError(404, message, code);
const requireAdmin = (actorId) => { if (!actorId) throw forbidden("Platform administrator access is required", "PLATFORM_ADMIN_REQUIRED"); };
const requireTenant = (tenantId) => { if (!tenantId) throw new HttpError(401, "Authenticated user is missing tenant context", "TENANT_REQUIRED"); };
const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const validateInterval = (interval) => {
  if (!["monthly", "yearly", "custom"].includes(interval)) throw badRequest("billing_interval must be monthly, yearly, or custom", "INVALID_BILLING_INTERVAL");
};
const validateStatus = (status) => {
  if (!VALID_STATUSES.includes(status)) throw badRequest("Subscription status is invalid", "INVALID_SUBSCRIPTION_STATUS");
};
const validateValue = (type, value) => {
  if (type === "boolean" && typeof value !== "boolean") throw badRequest("Entitlement value must be boolean", "INVALID_ENTITLEMENT_VALUE");
  if (type === "integer" && (!Number.isSafeInteger(value) || value < 0)) throw badRequest("Entitlement value must be a non-negative integer", "INVALID_ENTITLEMENT_VALUE");
  if (type === "string" && (typeof value !== "string" || value.length > 120)) throw badRequest("Entitlement value must be a string of at most 120 characters", "INVALID_ENTITLEMENT_VALUE");
};
const jsonValue = (value) => value;
const asValue = (value) => {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); }
  catch { return value; }
};
const publicPlan = (plan) => ({
  id: plan.id, name: plan.name, slug: plan.slug, description: plan.description,
  is_active: plan.is_active, display_order: plan.display_order, created_at: plan.created_at, updated_at: plan.updated_at,
});
const publicSubscription = (subscription) => ({
  plan: subscription.plan ? publicPlan(subscription.plan) : undefined,
  status: subscription.status,
  billing_interval: subscription.billing_interval,
  start_at: subscription.start_at,
  current_period_start: subscription.current_period_start,
  current_period_end: subscription.current_period_end,
  trial_start: subscription.trial_start,
  trial_end: subscription.trial_end,
  cancel_at_period_end: subscription.cancel_at_period_end,
  cancelled_at: subscription.cancelled_at,
  agreed_price_amount_minor: subscription.agreed_price_amount_minor,
  agreed_price_currency: subscription.agreed_price_currency,
  pricing: subscription.pricing,
});

const createSubscriptionService = ({ db = supabaseAdmin, emit = emitDomainEvent, now = () => new Date() } = {}) => {
  const entitlements = createEntitlementService({ db, now });
  const getCurrentSubscription = entitlements.getCurrentSubscription;
  const resolveEntitlements = async (tenantId) => {
    const result = await entitlements.resolveTenantEntitlements(tenantId);
    return { ...result, subscription: publicSubscription(result.subscription) };
  };
  const getUsage = entitlements.getUsage;
  const audit = async ({ actorId, tenantId = null, action, operation, resourceType, resourceId, before = null, after = null }) => emit({
    actorType: "platform_admin", actorId, tenantId, action, operation, resourceType, resourceId: String(resourceId), before, after,
  });

  const getPlanRecord = async (planIdOrSlug, { activeOnly = false } = {}) => {
    let query = db.from("plans").select("*");
    if (activeOnly || !/^\d+$/.test(String(planIdOrSlug))) query = query.eq("slug", planIdOrSlug);
    else query = query.eq("id", planIdOrSlug);
    if (activeOnly) query = query.eq("is_active", true);
    const { data, error } = await query.maybeSingle(); fail(error);
    if (!data) throw notFound("Plan was not found", "PLAN_NOT_FOUND");
    return data;
  };

  const getDefinition = async (key) => {
    const { data, error } = await db.from("entitlement_definitions").select("entitlement_key,value_type,default_value,is_security_sensitive").eq("entitlement_key", key).maybeSingle();
    fail(error); if (!data) throw badRequest("Entitlement key is not defined", "UNKNOWN_ENTITLEMENT");
    return { ...data, default_value: asValue(data.default_value) };
  };

  const getEffectiveEntitlements = async ({ tenantId }) => resolveEntitlements(tenantId);
  const getEffectiveEntitlement = async ({ tenantId, entitlementKey }) => {
    const entitlement = await entitlements.getEffectiveEntitlement({ tenantId, entitlementKey });
    return { value: entitlement.value, value_type: entitlement.value_type, source: entitlement.source, configured: entitlement.configured };
  };

  const listPlans = async ({ includeInactive = true } = {}) => {
    let query = db.from("plans").select("*"); if (!includeInactive) query = query.eq("is_active", true);
    const { data, error } = await query.order("display_order", { ascending: true }).order("name", { ascending: true }); fail(error);
    return Promise.all((data || []).map(async (plan) => {
      const [prices, entitlements] = await Promise.all([
        db.from("plan_pricing").select("billing_interval,amount_minor,currency,is_custom,is_active,provider_price_reference").eq("plan_id", plan.id).order("billing_interval"),
        db.from("plan_entitlements").select("entitlement_key,value,entitlement_definitions(value_type)").eq("plan_id", plan.id),
      ]);
      fail(prices.error); fail(entitlements.error);
      return { ...publicPlan(plan), pricing: prices.data || [], entitlements: Object.fromEntries((entitlements.data || []).map((row) => [row.entitlement_key, { value: asValue(row.value), value_type: row.entitlement_definitions?.value_type }])) };
    }));
  };
  const getPlan = async ({ planId }) => {
    const plan = await getPlanRecord(planId);
    const items = await listPlans({ includeInactive: true });
    return items.find((item) => String(item.id) === String(plan.id));
  };

  const createPlan = async ({ actorId, plan }) => {
    requireAdmin(actorId); if (!isPlainObject(plan) || typeof plan.name !== "string" || !plan.name.trim() || typeof plan.slug !== "string") throw badRequest("Plan name and slug are required", "INVALID_PLAN");
    if (plan.name.trim().length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plan.slug) || (plan.description != null && typeof plan.description !== "string") || (plan.display_order != null && (!Number.isInteger(plan.display_order) || plan.display_order < 0)) || (plan.is_active != null && typeof plan.is_active !== "boolean")) throw badRequest("Plan values are invalid", "INVALID_PLAN");
    const active = plan.is_active !== false;
    const { data, error } = await db.from("plans").insert({ name: plan.name, slug: plan.slug, description: plan.description || "", display_order: Number.isInteger(plan.display_order) ? plan.display_order : 0, is_active: active, status: active ? "active" : "inactive", price: 0, billing_cycle: "monthly", max_tables: 1, max_reservation_per_day: 1, max_staff_users: 1 }).select("*").single();
    if (error?.code === "23505") throw conflict("Plan slug already exists", "DUPLICATE_PLAN_SLUG"); fail(error);
    await audit({ actorId, action: "subscription.plan.created", operation: "CREATE", resourceType: "plan", resourceId: data.id, after: publicPlan(data) }); return publicPlan(data);
  };

  const updatePlan = async ({ actorId, planId, changes }) => {
    requireAdmin(actorId); if (!isPlainObject(changes)) throw badRequest("Plan changes are required", "INVALID_PLAN");
    if (Object.hasOwn(changes, "slug") && (typeof changes.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(changes.slug))) throw badRequest("Plan slug is invalid", "INVALID_PLAN");
    if (Object.hasOwn(changes, "name") && (typeof changes.name !== "string" || !changes.name.trim() || changes.name.length > 120)) throw badRequest("Plan name is invalid", "INVALID_PLAN");
    if (Object.hasOwn(changes, "description") && typeof changes.description !== "string") throw badRequest("Plan description is invalid", "INVALID_PLAN");
    if (Object.hasOwn(changes, "display_order") && (!Number.isInteger(changes.display_order) || changes.display_order < 0)) throw badRequest("Plan display order is invalid", "INVALID_PLAN");
    if (Object.hasOwn(changes, "is_active") && typeof changes.is_active !== "boolean") throw badRequest("Plan active state must be boolean", "INVALID_PLAN");
    const { data: before, error: lookupError } = await db.from("plans").select("*").eq("id", planId).maybeSingle(); fail(lookupError); if (!before) throw notFound("Plan was not found", "PLAN_NOT_FOUND");
    const payload = Object.fromEntries(["name", "slug", "description", "display_order", "is_active"].filter((key) => Object.hasOwn(changes, key)).map((key) => [key, changes[key]]));
    if (Object.hasOwn(payload, "is_active")) payload.status = payload.is_active ? "active" : "inactive";
    if (!Object.keys(payload).length) return publicPlan(before);
    const { data, error } = await db.from("plans").update(payload).eq("id", planId).select("*").single(); if (error?.code === "23505") throw conflict("Plan slug already exists", "DUPLICATE_PLAN_SLUG"); fail(error);
    await audit({ actorId, action: payload.is_active === undefined ? "subscription.plan.updated" : data.is_active ? "subscription.plan.activated" : "subscription.plan.deactivated", operation: "UPDATE", resourceType: "plan", resourceId: planId, before: publicPlan(before), after: publicPlan(data) }); return publicPlan(data);
  };

  const setPricing = async ({ actorId, planId, billingInterval, amountMinor, currency = "INR", isCustom = false, isActive = true, providerPriceReference = null }) => {
    requireAdmin(actorId); validateInterval(billingInterval);
    if (!/^[A-Z]{3}$/.test(currency) || (isCustom ? amountMinor != null : !Number.isSafeInteger(amountMinor) || amountMinor < 0)) throw badRequest("Pricing values are invalid", "INVALID_PLAN_PRICING");
    if (providerPriceReference != null && (typeof providerPriceReference !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(providerPriceReference))) throw badRequest("Provider price reference is invalid", "INVALID_PLAN_PRICING");
    const plan = await getPlanRecord(planId);
    if (plan.slug === "enterprise" ? billingInterval !== "custom" || !isCustom : billingInterval === "custom" || isCustom) throw badRequest("Enterprise uses custom plan pricing; Starter and Growth use fixed intervals", "INVALID_PLAN_PRICING");
    const { data: before, error: beforeError } = await db.from("plan_pricing").select("*").eq("plan_id", plan.id).eq("billing_interval", billingInterval).maybeSingle(); fail(beforeError);
    const pricingPayload = { plan_id: plan.id, billing_interval: billingInterval, amount_minor: isCustom ? null : amountMinor, currency, is_custom: Boolean(isCustom), is_active: Boolean(isActive) };
    if (providerPriceReference !== undefined) pricingPayload.provider_price_reference = providerPriceReference || null;
    const { data, error } = await db.from("plan_pricing").upsert(pricingPayload, { onConflict: "plan_id,billing_interval" }).select("*").single(); fail(error);
    await audit({ actorId, action: plan.slug === "enterprise" ? "subscription.enterprise_pricing.changed" : "subscription.plan_pricing.changed", operation: before ? "UPDATE" : "CREATE", resourceType: "plan_pricing", resourceId: data.id, before, after: data }); return data;
  };

  const setPlanEntitlement = async ({ actorId, planId, entitlementKey, value }) => {
    requireAdmin(actorId); const plan = await getPlanRecord(planId); const definition = await getDefinition(entitlementKey); validateValue(definition.value_type, value);
    const { data: before, error: beforeError } = await db.from("plan_entitlements").select("*").eq("plan_id", plan.id).eq("entitlement_key", entitlementKey).maybeSingle(); fail(beforeError);
    const { data, error } = await db.from("plan_entitlements").upsert({ plan_id: plan.id, entitlement_key: entitlementKey, value: jsonValue(value) }, { onConflict: "plan_id,entitlement_key" }).select("*").single(); fail(error);
    await audit({ actorId, action: "subscription.plan_entitlement.changed", operation: before ? "UPDATE" : "CREATE", resourceType: "plan_entitlement", resourceId: data.id, before, after: data }); return { entitlement_key: entitlementKey, value, value_type: definition.value_type };
  };

  const tenantInfo = async (tenantId) => { const { data, error } = await db.from("tenants").select("id,name,slug,timezone,onboarding_completed,onboarding_completed_at").eq("id", tenantId).maybeSingle(); fail(error); if (!data) throw notFound("Restaurant was not found", "TENANT_NOT_FOUND"); return data; };
  const tenantInfoBySlug = async (slug) => { const { data, error } = await db.from("tenants").select("id,name,slug,timezone,onboarding_completed,onboarding_completed_at").eq("slug", slug).maybeSingle(); fail(error); if (!data) throw notFound("Restaurant was not found", "TENANT_NOT_FOUND"); return data; };
  const resolveTenantIdBySlug = async (slug) => (await tenantInfoBySlug(slug)).id;
  const getTenantSubscription = async ({ tenantId }) => {
    const tenant = await tenantInfo(tenantId); const subscription = await getCurrentSubscription(tenantId);
    const interval = subscription.billing_interval === "custom" ? "custom" : subscription.billing_interval;
    let { data: price, error } = await db.from("plan_pricing").select("amount_minor,currency,is_custom").eq("plan_id", subscription.plan_id).eq("billing_interval", interval).eq("is_active", true).maybeSingle();
    fail(error);
    if (!price && subscription.plan.slug === "enterprise") price = { amount_minor: null, currency: subscription.agreed_price_currency || "INR", is_custom: true };
    if (subscription.agreed_price_amount_minor != null) price = { amount_minor: subscription.agreed_price_amount_minor, currency: subscription.agreed_price_currency || "INR", is_custom: false };
    return { restaurant: { name: tenant.name, slug: tenant.slug, onboarding_completed: tenant.onboarding_completed, onboarding_completed_at: tenant.onboarding_completed_at }, subscription: publicSubscription({ ...subscription, pricing: price }) };
  };
  const listPaymentHistory = async ({ tenantId, page = 1, pageSize = 10, status = "", from = "", to = "" }) => {
    requireTenant(tenantId);
    const safePage = Math.max(1, Math.trunc(Number(page) || 1));
    const safePageSize = Math.min(50, Math.max(1, Math.trunc(Number(pageSize) || 10)));
    let query = db.from("payments").select("provider,provider_order_id,provider_payment_id,amount_minor,currency,status,payment_type,payment_method,billing_interval,paid_at,created_at,plan_id,plans(name,slug)", { count: "exact" }).eq("tenant_id", tenantId);
    if (status) {
      if (!["created", "pending", "authorized", "captured", "failed", "refunded"].includes(status)) throw badRequest("Payment status is invalid", "INVALID_PAYMENT_STATUS");
      query = query.eq("status", status);
    }
    if (from) query = query.gte("created_at", from);
    if (to) query = query.lte("created_at", to);
    const start = (safePage - 1) * safePageSize;
    const { data, error, count } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + safePageSize - 1);
    fail(error);
    const items = (data || []).map(({ provider, provider_order_id, provider_payment_id, amount_minor, currency, status, payment_type, payment_method, billing_interval, paid_at, created_at, plans }) => ({ provider, provider_order_id, provider_payment_id, amount_minor, currency, status, payment_type, payment_method, billing_interval, paid_at, created_at, plans }));
    return { items, pagination: { page: safePage, page_size: safePageSize, total: count || 0, total_pages: Math.ceil((count || 0) / safePageSize) } };
  };
  const listSubscriptionHistory = async ({ tenantId, page = 1, pageSize = 10 }) => {
    requireTenant(tenantId);
    const safePage = Math.max(1, Math.trunc(Number(page) || 1));
    const safePageSize = Math.min(50, Math.max(1, Math.trunc(Number(pageSize) || 10)));
    const start = (safePage - 1) * safePageSize;
    const { data, error, count } = await db.from("audit_logs").select("event_action,created_at,before_data,after_data,metadata", { count: "exact" })
      .eq("tenant_id", tenantId).eq("resource_type", "tenant_subscription").order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + safePageSize - 1);
    fail(error);
    const snapshot = (value) => value && typeof value === "object" ? {
      plan: value.plan?.name ? value.plan.name : value.plans?.name || null,
      status: value.status || null,
      billing_interval: value.billing_interval || null,
      current_period_start: value.current_period_start || null,
      current_period_end: value.current_period_end || null,
      cancel_at_period_end: value.cancel_at_period_end ?? null,
    } : null;
    const items = (data || []).map((event) => ({ action: event.event_action, timestamp: event.created_at, previous: snapshot(event.before_data), current: snapshot(event.after_data) }));
    return { items, pagination: { page: safePage, page_size: safePageSize, total: count || 0, total_pages: Math.ceil((count || 0) / safePageSize) } };
  };
  const getPlatformSubscription = async ({ tenantId }) => {
    const tenant = await tenantInfo(tenantId);
    const rawSubscription = await getCurrentSubscription(tenantId);
    const interval = rawSubscription.billing_interval || "monthly";
    let { data: pricing, error } = await db.from("plan_pricing").select("amount_minor,currency,is_custom").eq("plan_id", rawSubscription.plan_id).eq("billing_interval", interval).eq("is_active", true).maybeSingle();
    fail(error);
    if (!pricing && rawSubscription.plan.slug === "enterprise") pricing = { amount_minor: rawSubscription.agreed_price_amount_minor ?? null, currency: rawSubscription.agreed_price_currency || "INR", is_custom: true };
    if (rawSubscription.agreed_price_amount_minor != null) pricing = { amount_minor: rawSubscription.agreed_price_amount_minor, currency: rawSubscription.agreed_price_currency || "INR", is_custom: false };
    const resolved = await resolveEntitlements(tenantId);
    const usage = await getUsage({ tenantId });
    return {
      restaurant: { name: tenant.name, slug: tenant.slug, onboarding_completed: tenant.onboarding_completed, onboarding_completed_at: tenant.onboarding_completed_at },
      subscription: { ...publicSubscription({ ...rawSubscription, pricing }), id: rawSubscription.id, updated_at: rawSubscription.updated_at },
      effective_entitlements: resolved.effective_entitlements,
      usage,
    };
  };
  const getPlatformSubscriptionBySlug = async (slug) => {
    const tenant = await tenantInfoBySlug(slug);
    const details = await getPlatformSubscription({ tenantId: tenant.id });
    return details;
  };

  const listPlatformSubscriptions = async ({ search = "", plan = "", status = "", enterprise = false, page = 1, pageSize = 25 } = {}) => {
    const validStatuses = [...CURRENT_STATUSES, "cancelled", "expired"];
    if (status && !validStatuses.includes(status)) throw badRequest("Subscription status is invalid", "INVALID_SUBSCRIPTION_STATUS");
    const safePage = Math.max(1, Math.trunc(Number(page) || 1));
    const safePageSize = Math.min(100, Math.max(1, Math.trunc(Number(pageSize) || 25)));
    let tenantQuery = db.from("tenants").select("id,name,slug", { count: "exact" }).order("name", { ascending: true });
    const term = String(search).replace(/[(),%_*]/g, " ").trim().slice(0, 120);
    if (term) tenantQuery = tenantQuery.or(`name.ilike.%${term}%,slug.ilike.%${term}%`);
    const tenantRows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await tenantQuery.range(offset, offset + 499);
      fail(error);
      tenantRows.push(...(data || []));
      if (!data || data.length < 500) break;
    }
    const subscriptionsByTenant = new Map();
    const tenantIds = tenantRows.map((tenant) => tenant.id);
    for (let index = 0; index < tenantIds.length; index += 500) {
      const ids = tenantIds.slice(index, index + 500);
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await db.from("subscriptions").select("id,tenant_id,plan_id,status,billing_interval,start_at,current_period_start,current_period_end,updated_at,created_at,agreed_price_amount_minor,agreed_price_currency,plans(id,name,slug)").in("tenant_id", ids).order("created_at", { ascending: false }).range(offset, offset + 999);
        fail(error);
        for (const sub of data || []) if (!subscriptionsByTenant.has(String(sub.tenant_id))) subscriptionsByTenant.set(String(sub.tenant_id), sub);
        if (!data || data.length < 1000) break;
      }
    }
    let rows = tenantRows.map((tenant) => ({ tenant, subscription: subscriptionsByTenant.get(String(tenant.id)) || null }));
    if (plan) rows = rows.filter(({ subscription }) => subscription?.plans?.slug === plan);
    if (status) rows = rows.filter(({ subscription }) => subscription?.status === status);
    if (enterprise) rows = rows.filter(({ subscription }) => subscription?.plans?.slug === "enterprise");
    const total = rows.length;
    const pageRows = rows.slice((safePage - 1) * safePageSize, safePage * safePageSize);
    const items = await Promise.all(pageRows.map(async ({ tenant, subscription }) => {
      let usage = null;
      if (subscription) {
        try { usage = await getUsage({ tenantId: tenant.id }); }
        catch (error) { if (error.code !== "SUBSCRIPTION_NOT_FOUND") throw error; }
      }
      return {
        restaurant: { name: tenant.name, slug: tenant.slug },
        subscription: subscription ? {
          id: subscription.id, plan: subscription.plans, status: subscription.status,
          billing_interval: subscription.billing_interval, current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end, start_at: subscription.start_at,
          updated_at: subscription.updated_at, agreed_price_amount_minor: subscription.agreed_price_amount_minor,
          agreed_price_currency: subscription.agreed_price_currency,
          is_custom: subscription.plans?.slug === "enterprise",
        } : null,
        usage,
      };
    }));
    return { items, total, page: safePage, page_size: safePageSize, total_pages: Math.ceil(total / safePageSize) };
  };

  const assignPlan = async ({ actorId, tenantId, planSlug, status = "active", billingInterval = "monthly", currentPeriodStart = null, currentPeriodEnd = null, agreedPriceAmountMinor = null, agreedPriceCurrency = null }) => {
    requireAdmin(actorId); validateStatus(status); validateInterval(billingInterval); const tenant = await tenantInfo(tenantId); const plan = await getPlanRecord(planSlug, { activeOnly: true });
    if (agreedPriceAmountMinor != null && (plan.slug !== "enterprise" || !Number.isSafeInteger(agreedPriceAmountMinor) || agreedPriceAmountMinor < 0 || !/^[A-Z]{3}$/.test(agreedPriceCurrency || ""))) throw badRequest("Negotiated pricing is valid only for Enterprise and requires a non-negative amount and currency", "INVALID_PLAN_PRICING");
    const { data: existing, error: existingError } = await db.from("subscriptions").select("*").eq("tenant_id", tenantId).in("status", CURRENT_STATUSES).limit(2); fail(existingError);
    if ((existing || []).length > 1) throw new HttpError(500, "Multiple current subscriptions are configured", "SUBSCRIPTION_CONFIGURATION_ERROR");
    const previous = existing?.[0] || null;
    if (previous) { const { error } = await db.from("subscriptions").update({ status: "cancelled", cancelled_at: now().toISOString(), cancel_at_period_end: false }).eq("id", previous.id); fail(error); }
    const planStart = currentPeriodStart || now().toISOString();
    const payload = { tenant_id: tenantId, plan_id: plan.id, status, billing_interval: billingInterval, start_date: planStart, start_at: planStart, current_period_start: currentPeriodStart, current_period_end: currentPeriodEnd, agreed_price_amount_minor: agreedPriceAmountMinor, agreed_price_currency: agreedPriceCurrency };
    const { data, error } = await db.from("subscriptions").insert(payload).select("*").single();
    if (error) { if (previous) await db.from("subscriptions").update({ status: previous.status, cancelled_at: previous.cancelled_at, cancel_at_period_end: previous.cancel_at_period_end }).eq("id", previous.id); if (error.code === "23505") throw conflict("Restaurant already has a current subscription", "CURRENT_SUBSCRIPTION_EXISTS"); fail(error); }
    const usage = await getUsage({ tenantId });
    await audit({ actorId, tenantId, action: "subscription.tenant_plan.assigned", operation: "UPDATE", resourceType: "tenant_subscription", resourceId: data.id, before: previous, after: { ...data, downgrade_requires_resolution: usage.downgrade_requires_resolution, over_limit: usage.over_limit } });
    return { id: data.id, plan: publicPlan(plan), status: data.status, billing_interval: data.billing_interval, start_at: data.start_at, current_period_start: data.current_period_start, current_period_end: data.current_period_end, usage };
  };

  const updateSubscriptionState = async ({ actorId, tenantId, subscriptionId, status }) => {
    requireAdmin(actorId); requireTenant(tenantId); validateStatus(status);
    const { data: before, error: lookupError } = await db.from("subscriptions").select("*").eq("id", subscriptionId).eq("tenant_id", tenantId).maybeSingle(); fail(lookupError); if (!before) throw notFound("Subscription was not found", "SUBSCRIPTION_NOT_FOUND");
    if (!CURRENT_STATUSES.includes(before.status) && CURRENT_STATUSES.includes(status)) {
      const { data: plan, error: planError } = await db.from("plans").select("is_active").eq("id", before.plan_id).maybeSingle(); fail(planError);
      if (!plan?.is_active) throw conflict("An inactive plan cannot be newly assigned", "PLAN_INACTIVE");
    }
    const { data, error } = await db.from("subscriptions").update({ status, cancelled_at: status === "cancelled" ? now().toISOString() : null }).eq("id", subscriptionId).select("*").maybeSingle();
    if (error?.code === "23505") throw conflict("Restaurant already has a current subscription", "CURRENT_SUBSCRIPTION_EXISTS"); fail(error);
    await audit({ actorId, tenantId, action: "subscription.status.changed", operation: "UPDATE", resourceType: "tenant_subscription", resourceId: subscriptionId, before: { status: before.status }, after: { status: data.status } }); return { id: data.id, status: data.status, cancelled_at: data.cancelled_at, updated_at: data.updated_at };
  };

  const setSubscriptionPricing = async ({ actorId, tenantId, subscriptionId, amountMinor, currency }) => {
    requireAdmin(actorId); const { data: before, error: lookupError } = await db.from("subscriptions").select("*,plans!inner(slug)").eq("id", subscriptionId).eq("tenant_id", tenantId).maybeSingle(); fail(lookupError);
    if (!before) throw notFound("Subscription was not found", "SUBSCRIPTION_NOT_FOUND");
    if (before.plans?.slug !== "enterprise") throw forbidden("Negotiated pricing is available for Enterprise subscriptions", "ENTERPRISE_PRICING_REQUIRED");
    if (amountMinor != null && (!Number.isSafeInteger(amountMinor) || amountMinor < 0 || !/^[A-Z]{3}$/.test(currency || ""))) throw badRequest("Pricing values are invalid", "INVALID_PLAN_PRICING");
    if (amountMinor == null && currency != null && !/^[A-Z]{3}$/.test(currency)) throw badRequest("Currency must be a three-letter code", "INVALID_PLAN_PRICING");
    const { data, error } = await db.from("subscriptions").update({ agreed_price_amount_minor: amountMinor ?? null, agreed_price_currency: currency ?? null }).eq("id", subscriptionId).eq("tenant_id", tenantId).select("*").single(); fail(error);
    await audit({ actorId, tenantId, action: "subscription.enterprise_pricing.changed", operation: "UPDATE", resourceType: "tenant_subscription", resourceId: subscriptionId, before: { agreed_price_amount_minor: before.agreed_price_amount_minor, agreed_price_currency: before.agreed_price_currency }, after: { agreed_price_amount_minor: data.agreed_price_amount_minor, agreed_price_currency: data.agreed_price_currency } });
    return publicSubscription(data);
  };

  const setTenantOverride = async ({ actorId, tenantId, entitlementKey, value }) => {
    requireAdmin(actorId); await tenantInfo(tenantId); const subscription = await getCurrentSubscription(tenantId);
    if (subscription.plan.slug !== "enterprise") throw forbidden("Tenant overrides are reserved for Enterprise configuration", "ENTERPRISE_OVERRIDE_REQUIRED");
    const definition = await getDefinition(entitlementKey); validateValue(definition.value_type, value);
    const { data: before, error: beforeError } = await db.from("tenant_entitlement_overrides").select("*").eq("tenant_id", tenantId).eq("entitlement_key", entitlementKey).maybeSingle(); fail(beforeError);
    const { data, error } = await db.from("tenant_entitlement_overrides").upsert({ tenant_id: tenantId, entitlement_key: entitlementKey, value: jsonValue(value), created_by_user_id: before?.created_by_user_id || actorId, updated_by_user_id: actorId }, { onConflict: "tenant_id,entitlement_key" }).select("*").single(); fail(error);
    await audit({ actorId, tenantId, action: before ? "subscription.enterprise_override.updated" : "subscription.enterprise_override.created", operation: before ? "UPDATE" : "CREATE", resourceType: "tenant_entitlement_override", resourceId: data.id, before, after: data }); return { entitlement_key: entitlementKey, value, value_type: definition.value_type };
  };

  const removeTenantOverride = async ({ actorId, tenantId, entitlementKey, reset = false }) => {
    requireAdmin(actorId); await tenantInfo(tenantId);
    const { data: before, error: lookupError } = await db.from("tenant_entitlement_overrides").select("*").eq("tenant_id", tenantId).eq("entitlement_key", entitlementKey).maybeSingle(); fail(lookupError); if (!before) throw notFound("Tenant override was not found", "ENTITLEMENT_OVERRIDE_NOT_FOUND");
    const { error } = await db.from("tenant_entitlement_overrides").delete().eq("tenant_id", tenantId).eq("entitlement_key", entitlementKey); fail(error);
    await audit({ actorId, tenantId, action: reset ? "subscription.enterprise_override.reset" : "subscription.enterprise_override.removed", operation: "DELETE", resourceType: "tenant_entitlement_override", resourceId: before.id, before, after: null });
    const effective = await getEffectiveEntitlement({ tenantId, entitlementKey }); return { entitlement_key: entitlementKey, ...effective };
  };

  const getPlans = async () => (await listPlans({ includeInactive: false })).map((plan) => ({ ...plan, pricing: plan.pricing.map(({ provider_price_reference, ...price }) => price) }));
  return { getCurrentSubscription, getEffectiveEntitlement, getEffectiveEntitlements, getUsage, listPlans, getPlans, getPlanRecord, getPlan, createPlan, updatePlan, setPricing, setPlanEntitlement, getTenantSubscription, listPaymentHistory, listSubscriptionHistory, getPlatformSubscription, getPlatformSubscriptionBySlug, listPlatformSubscriptions, resolveTenantIdBySlug, assignPlan, updateSubscriptionState, setSubscriptionPricing, setTenantOverride, removeTenantOverride };
};

const service = createSubscriptionService();
export const getCurrentSubscription = service.getCurrentSubscription;
export const getEffectiveEntitlement = service.getEffectiveEntitlement;
export const getEffectiveEntitlements = service.getEffectiveEntitlements;
export const getUsage = service.getUsage;
export const listPlans = service.listPlans;
export const getPlans = service.getPlans;
export const getPlanRecord = service.getPlanRecord;
export const getPlan = service.getPlan;
export const createPlan = service.createPlan;
export const updatePlan = service.updatePlan;
export const setPricing = service.setPricing;
export const setPlanEntitlement = service.setPlanEntitlement;
export const getTenantSubscription = service.getTenantSubscription;
export const getPlatformSubscription = service.getPlatformSubscription;
export const listPaymentHistory = service.listPaymentHistory;
export const listSubscriptionHistory = service.listSubscriptionHistory;
export const getPlatformSubscriptionBySlug = service.getPlatformSubscriptionBySlug;
export const listPlatformSubscriptions = service.listPlatformSubscriptions;
export const resolveTenantIdBySlug = service.resolveTenantIdBySlug;
export const assignPlan = service.assignPlan;
export const updateSubscriptionState = service.updateSubscriptionState;
export const setSubscriptionPricing = service.setSubscriptionPricing;
export const setTenantOverride = service.setTenantOverride;
export const removeTenantOverride = service.removeTenantOverride;
export { createSubscriptionService, CURRENT_STATUSES, VALID_STATUSES };

