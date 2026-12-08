import { supabaseAdmin } from "../db/index.js";
import { badRequest } from "../utils/httpError.js";

const fail = (error) => { if (error) throw new Error(error.message); };
const PAGE_MAX = 100;
const VALID_PAYMENT_STATUSES = new Set(["created", "pending", "authorized", "captured", "failed", "refunded"]);
const VALID_SORTS = new Set(["created_at", "amount_minor", "status"]);
const safePage = (value) => Math.max(1, Math.min(100000, Number.parseInt(value, 10) || 1));
const safePageSize = (value) => Math.max(1, Math.min(PAGE_MAX, Number.parseInt(value, 10) || 25));
const dateValue = (value, label) => {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw badRequest(`${label} must be a calendar date in YYYY-MM-DD format`, "INVALID_BILLING_DATE");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (parsed.toISOString().slice(0, 10) !== value) throw badRequest(`${label} must be a valid calendar date`, "INVALID_BILLING_DATE");
  return parsed;
};
const range = (from, to) => {
  const start = dateValue(from, "from");
  const end = dateValue(to, "to");
  if (Boolean(start) !== Boolean(end)) throw badRequest("Both from and to dates are required", "INVALID_BILLING_DATE_RANGE");
  if (!start) {
    const now = new Date();
    const beginning = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return { from: beginning, to: next };
  }
  const exclusiveEnd = new Date(end.getTime() + 86400000);
  if (exclusiveEnd <= start || exclusiveEnd.getTime() - start.getTime() > 366 * 86400000) throw badRequest("Date range must be valid and no longer than 366 days", "INVALID_BILLING_DATE_RANGE");
  return { from: start, to: exclusiveEnd };
};
const addDateFilters = (query, from, to) => {
  const dates = range(from, to);
  return query.gte("created_at", dates.from.toISOString()).lt("created_at", dates.to.toISOString());
};
const cleanTerm = (value) => String(value || "").replace(/[(),%_*]/g, " ").trim().slice(0, 100);

export const createPlatformBillingService = ({ db = supabaseAdmin } = {}) => {
  const getSummary = async ({ from, to } = {}) => {
    const dates = range(from, to);
    const { data, error } = await db.rpc("platform_billing_summary", { p_from: dates.from.toISOString(), p_to: dates.to.toISOString() });
    fail(error);
    return data || {};
  };

  const listPayments = async ({ page = 1, page_size: pageSize = 25, from, to, status = "", plan = "", tenant = "", search = "", sort = "created_at", direction = "desc" } = {}) => {
    const p = safePage(page); const size = safePageSize(pageSize);
    if (status && !VALID_PAYMENT_STATUSES.has(status)) throw badRequest("Payment status is invalid", "INVALID_PAYMENT_STATUS");
    if (!VALID_SORTS.has(sort) || !["asc", "desc"].includes(direction)) throw badRequest("Payment sort is invalid", "INVALID_PAYMENT_SORT");
    let query = db.from("payments").select("tenant_id,created_at,paid_at,amount_minor,currency,status,provider,provider_order_id,provider_payment_id,billing_interval,payment_type,plans(name,slug),tenants!inner(name,slug)", { count: "exact" });
    const dates = range(from, to);
    query = query.or(`and(paid_at.gte.${dates.from.toISOString()},paid_at.lt.${dates.to.toISOString()}),and(paid_at.is.null,created_at.gte.${dates.from.toISOString()},created_at.lt.${dates.to.toISOString()})`);
    if (status) query = query.eq("status", status);
    if (plan) query = query.eq("plans.slug", plan);
    if (tenant) query = query.eq("tenants.slug", tenant);
    const term = cleanTerm(search);
    if (term) {
      const pattern = `%${term}%`;
      const { data: tenantMatches, error: tenantError } = await db.from("tenants").select("id").or(`name.ilike.${pattern},slug.ilike.${pattern}`).limit(100);
      fail(tenantError);
      const tenantIds = (tenantMatches || []).map((row) => row.id);
      const clauses = [`provider_order_id.ilike.${pattern}`, `provider_payment_id.ilike.${pattern}`];
      if (tenantIds.length) clauses.push(`tenant_id.in.(${tenantIds.join(",")})`);
      query = query.or(clauses.join(","));
    }
    const { data, error, count } = await query.order(sort, { ascending: direction === "asc" }).order("id", { ascending: false }).range((p - 1) * size, p * size - 1);
    fail(error);
    const tenantIds = [...new Set((data || []).map((row) => row.tenant_id).filter(Boolean))];
    const { data: subscriptions, error: subscriptionError } = tenantIds.length
      ? await db.from("subscriptions").select("tenant_id,status,created_at").in("tenant_id", tenantIds).order("created_at", { ascending: false }).range(0, 9999)
      : { data: [], error: null };
    fail(subscriptionError);
    const subscriptionStatusByTenant = new Map();
    for (const item of subscriptions || []) if (!subscriptionStatusByTenant.has(item.tenant_id)) subscriptionStatusByTenant.set(item.tenant_id, item.status);
    const items = (data || []).map((row) => ({
      date: row.paid_at || row.created_at,
      restaurant: row.tenants?.name || "Unknown restaurant",
      restaurant_slug: row.tenants?.slug || null,
      plan: row.plans?.name || "Plan unavailable",
      plan_slug: row.plans?.slug || null,
      billing_interval: row.billing_interval,
      amount_minor: row.amount_minor,
      currency: row.currency,
      status: row.status,
      provider: row.provider,
      order_reference: row.provider_order_id,
      payment_reference: row.provider_payment_id,
      payment_type: row.payment_type,
      current_subscription_status: subscriptionStatusByTenant.get(row.tenant_id) || "unknown",
    }));
    return { items, pagination: { page: p, page_size: size, total: count || 0, total_pages: Math.ceil((count || 0) / size) } };
  };

  const listSubscriptionActivity = async ({ page = 1, page_size: pageSize = 25, from, to, tenant = "", search = "" } = {}) => {
    const p = safePage(page); const size = safePageSize(pageSize);
    let query = db.from("audit_logs").select("event_action,created_at,before_data,after_data,tenant_id", { count: "exact" })
      .eq("resource_type", "tenant_subscription");
    if (from || to) query = addDateFilters(query, from, to);
    if (tenant) {
      const { data: tenantRow, error: tenantError } = await db.from("tenants").select("id").eq("slug", tenant).maybeSingle();
      fail(tenantError);
      if (!tenantRow) return { items: [], pagination: { page: p, page_size: size, total: 0, total_pages: 0 } };
      query = query.eq("tenant_id", tenantRow.id);
    }
    const term = cleanTerm(search);
    if (term) {
      const { data: matches, error: tenantError } = await db.from("tenants").select("id").or(`name.ilike.%${term}%,slug.ilike.%${term}%`).limit(100);
      fail(tenantError);
      const ids = (matches || []).map((row) => row.id);
      if (!ids.length) return { items: [], pagination: { page: p, page_size: size, total: 0, total_pages: 0 } };
      query = query.in("tenant_id", ids);
    }
    const { data, error, count } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).range((p - 1) * size, p * size - 1);
    fail(error);
    const tenantIds = [...new Set((data || []).map((row) => row.tenant_id).filter(Boolean))];
    const { data: tenants, error: tenantsError } = tenantIds.length
      ? await db.from("tenants").select("id,name,slug").in("id", tenantIds)
      : { data: [], error: null };
    fail(tenantsError);
    const tenantMap = new Map((tenants || []).map((row) => [row.id, row]));
    const snapshot = (value) => value && typeof value === "object" ? {
      plan: value.plan?.name || value.plans?.name || null,
      status: value.status || null,
      billing_interval: value.billing_interval || null,
      current_period_start: value.current_period_start || null,
      current_period_end: value.current_period_end || null,
    } : null;
    const items = (data || []).map((row) => ({
      action: row.event_action || "subscription.updated",
      timestamp: row.created_at,
      restaurant: tenantMap.get(row.tenant_id)?.name || "Unknown restaurant",
      restaurant_slug: tenantMap.get(row.tenant_id)?.slug || null,
      previous: snapshot(row.before_data),
      current: snapshot(row.after_data),
    }));
    return { items, pagination: { page: p, page_size: size, total: count || 0, total_pages: Math.ceil((count || 0) / size) } };
  };

  return { getSummary, listPayments, listSubscriptionActivity };
};

const service = createPlatformBillingService();
export const getPlatformBillingSummary = service.getSummary;
export const listPlatformBillingPayments = service.listPayments;
export const listPlatformSubscriptionActivity = service.listSubscriptionActivity;
