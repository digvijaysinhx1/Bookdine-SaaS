import { supabaseAdmin } from "../db/index.js";
import { badRequest, conflict, HttpError } from "../utils/httpError.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { createTenantSlugUpdater } from "./tenantSlugUpdater.js";
import { getEffectiveEntitlements, getTenantSubscription } from "./subscription.service.js";
import { validateOnboardingHours, validateOnboardingRestaurant, validateOnboardingSettings } from "../validators/onboarding.validator.js";

const saveSlug = createTenantSlugUpdater(supabaseAdmin);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const fail = (error) => { if (error) throw new Error(error.message); };
const requiredTenant = (tenantId) => { if (!tenantId) throw new HttpError(401, "Restaurant account is unavailable", "TENANT_REQUIRED"); };

export const status = async ({ tenantId, userId }) => {
  requiredTenant(tenantId);
  const [tenantResult, ownerResult, hoursResult, tablesResult, subscription] = await Promise.all([
    supabaseAdmin.from("tenants").select("name,email,phone,address,slug,timezone,onboarding_completed,onboarding_completed_at,opening_time,closing_time,max_guest,booking_enabled,email_confirmation").eq("id", tenantId).maybeSingle(),
    supabaseAdmin.from("users").select("id").eq("id", userId).eq("tenant_id", tenantId).maybeSingle(),
    supabaseAdmin.from("restaurant_weekly_timings").select("day_of_week,opening_time,closing_time,is_closed").eq("tenant_id", tenantId).order("day_of_week"),
    supabaseAdmin.from("tenant_tables").select("id,capacity", { count: "exact" }).eq("tenant_id", tenantId),
    getTenantSubscription({ tenantId }),
  ]);
  fail(tenantResult.error); fail(ownerResult.error); fail(hoursResult.error); fail(tablesResult.error);
  if (!tenantResult.data || !ownerResult.data) throw new HttpError(404, "Restaurant account was not found", "TENANT_NOT_FOUND");
  const entitlementResult = await getEffectiveEntitlements({ tenantId });
  const byDay = new Map((hoursResult.data || []).map((item) => [item.day_of_week, item]));
  const weeklyHours = DAYS.map((day, day_of_week) => {
    const row = byDay.get(day_of_week);
    return row ? { day, day_of_week, opening_time: row.opening_time, closing_time: row.closing_time, is_closed: row.is_closed } : null;
  });
  const completed = Boolean(tenantResult.data.onboarding_completed);
  const subscriptionState = subscription.subscription?.status;
  const next_step = subscriptionState !== "active" ? "checkout" : completed ? "dashboard" : "onboarding";
  return { completed, completed_at: tenantResult.data.onboarding_completed_at, restaurant: tenantResult.data, weekly_hours: weeklyHours, tables: { count: tablesResult.count || 0, capacity: (tablesResult.data || []).reduce((sum, item) => sum + Number(item.capacity || 0), 0) }, subscription: subscription.subscription, entitlements: entitlementResult.effective_entitlements, next_step };
};

export const updateRestaurant = async ({ tenantId, userId, restaurant }) => {
  requiredTenant(tenantId);
  const { name, email, phone, address, slug, timezone } = validateOnboardingRestaurant(restaurant);
  const { data: before, error: beforeError } = await supabaseAdmin.from("tenants").select("name,email,phone,address,slug,timezone").eq("id", tenantId).maybeSingle();
  fail(beforeError); if (!before) throw new HttpError(404, "Restaurant account was not found", "TENANT_NOT_FOUND");
  const savedSlug = await saveSlug({ tenantId, slug });
  const { data, error } = await supabaseAdmin.from("tenants").update({ name, email, phone, address, timezone }).eq("id", tenantId).select("name,email,phone,address,slug,timezone").single();
  if (error?.code === "23505") throw conflict("That public restaurant URL is already in use. Choose another slug.", "DUPLICATE_RESTAURANT_SLUG");
  fail(error);
  if (JSON.stringify(before) !== JSON.stringify(data)) await emitDomainEvent({ tenantId, actorType: "restaurant_user", actorId: userId, action: "onboarding.restaurant_updated", operation: "UPDATE", resourceType: "restaurant", resourceId: tenantId, before, after: data });
  return data;
};

export const updateHours = async ({ tenantId, userId, hours }) => {
  requiredTenant(tenantId);
  const validHours = validateOnboardingHours(hours);
  const { data: before, error: readError } = await supabaseAdmin.from("restaurant_weekly_timings").select("day_of_week,opening_time,closing_time,is_closed").eq("tenant_id", tenantId);
  fail(readError);
  const rows = validHours.map(({ day_of_week, opening_time, closing_time, is_closed }) => ({ tenant_id: tenantId, day_of_week, opening_time, closing_time, is_closed }));
  const { data, error } = await supabaseAdmin.from("restaurant_weekly_timings").upsert(rows, { onConflict: "tenant_id,day_of_week" }).select("day_of_week,opening_time,closing_time,is_closed");
  fail(error);
  await emitDomainEvent({ tenantId, actorType: "restaurant_user", actorId: userId, action: "onboarding.hours_updated", operation: "UPDATE", resourceType: "restaurant_settings", resourceId: tenantId, before: { weekly_hours: before || [] }, after: { weekly_hours: data || [] } });
  return data;
};

export const updateSettings = async ({ tenantId, userId, settings }) => {
  requiredTenant(tenantId);
  const { maximum_guests: maximum, booking_enabled, email_confirmation } = validateOnboardingSettings(settings);
  const { data: before, error: readError } = await supabaseAdmin.from("tenants").select("max_guest,booking_enabled,email_confirmation").eq("id", tenantId).maybeSingle();
  fail(readError);
  const { data, error } = await supabaseAdmin.from("tenants").update({ max_guest: maximum, booking_enabled, email_confirmation }).eq("id", tenantId).select("max_guest,booking_enabled,email_confirmation").single();
  fail(error);
  await emitDomainEvent({ tenantId, actorType: "restaurant_user", actorId: userId, action: "onboarding.booking_settings_updated", operation: "UPDATE", resourceType: "restaurant_settings", resourceId: tenantId, before, after: data });
  return data;
};

export const complete = async ({ tenantId, userId }) => {
  const current = await status({ tenantId, userId });
  if (current.completed) return { completed: true, completed_at: current.completed_at };
  const restaurant = current.restaurant;
  if (!restaurant.name || !restaurant.email || !restaurant.phone || !restaurant.address || !restaurant.slug) throw badRequest("Complete restaurant information before finishing onboarding.", "ONBOARDING_RESTAURANT_REQUIRED");
  if (current.weekly_hours.some((item) => !item)) throw badRequest("Configure operating hours for all seven days before finishing onboarding.", "ONBOARDING_HOURS_REQUIRED");
  const completedAt = new Date().toISOString();
  const { data, error } = await supabaseAdmin.from("tenants").update({ onboarding_completed: true, onboarding_completed_at: completedAt }).eq("id", tenantId).eq("onboarding_completed", false).select("onboarding_completed,onboarding_completed_at").maybeSingle();
  fail(error);
  if (!data) return { completed: true, completed_at: completedAt };
  await emitDomainEvent({ tenantId, actorType: "restaurant_user", actorId: userId, action: "onboarding.completed", operation: "UPDATE", resourceType: "tenant_onboarding", resourceId: tenantId, after: { completed: true, completed_at: completedAt } });
  return { completed: true, completed_at: data.onboarding_completed_at };
};
