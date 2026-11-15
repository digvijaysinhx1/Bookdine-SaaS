import { supabaseAdmin } from "../db/index.js";
import { HttpError } from "../utils/httpError.js";
import { createTenantSlugUpdater } from "./tenantSlugUpdater.js";
import { emitDomainEvent } from "./domainEvents.service.js";

const SETTINGS_COLUMNS = [
  "opening_time",
  "closing_time",
  "max_guest",
  "is_active",
  "booking_enabled",
  "email_confirmation",
  "slug",
].join(", ");

const DEFAULT_SETTINGS = Object.freeze({
  minimum_guests: 1,
  booking_window_days: 30,
  cancellation_hours_before: 1,
  email_confirmation: true,
  whatsapp_confirmation: true,
});

const normalizeSettings = (settings) => ({
  opening_time: settings.opening_time,
  closing_time: settings.closing_time,
  minimum_guests: DEFAULT_SETTINGS.minimum_guests,
  maximum_guests: settings.max_guest,
  booking_window_days: DEFAULT_SETTINGS.booking_window_days,
  cancellation_hours_before: DEFAULT_SETTINGS.cancellation_hours_before,
  email_confirmation: settings.email_confirmation ?? DEFAULT_SETTINGS.email_confirmation,
  whatsapp_confirmation: DEFAULT_SETTINGS.whatsapp_confirmation,
  is_active: settings.is_active === "active",
  booking_enabled: settings.booking_enabled !== false,
  slug: settings.slug,
  public_booking_url: buildPublicBookingUrl(settings.slug),
});

const buildPublicBookingUrl = (slug) => {
  if (!slug || !process.env.PUBLIC_APP_URL) return null;
  try {
    const configuredUrl = new URL(process.env.PUBLIC_APP_URL);
    if (!new Set(["http:", "https:"]).has(configuredUrl.protocol)) return null;
    return `${configuredUrl.toString().replace(/\/$/, "")}/book/${slug}`;
  } catch {
    return null;
  }
};

const saveTenantSlug = createTenantSlugUpdater(supabaseAdmin);

const notFound = () =>
  new HttpError(404, "Restaurant settings were not found", "SETTINGS_NOT_FOUND");

export const getSettings = async ({ tenant_id } = {}) => {
  if (!tenant_id) {
    throw new HttpError(401, "Authenticated user is missing tenant context", "TENANT_REQUIRED");
  }

  const { data, error } = await supabaseAdmin
    .from("tenants")
    .select(SETTINGS_COLUMNS)
    .eq("id", tenant_id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw notFound();
  }

  return normalizeSettings(data);
};

export const updateSettings = async ({ tenant_id, user_id, settings } = {}) => {
  if (!tenant_id) {
    throw new HttpError(401, "Authenticated user is missing tenant context", "TENANT_REQUIRED");
  }

  const beforeResult = await supabaseAdmin.from("tenants").select(SETTINGS_COLUMNS).eq("id", tenant_id).maybeSingle();
  if (beforeResult.error) throw new Error(beforeResult.error.message);
  const before = beforeResult.data;
  const { data, error } = await supabaseAdmin
    .from("tenants")
    .update({
      opening_time: settings.opening_time,
      closing_time: settings.closing_time,
      max_guest: settings.maximum_guests,
      booking_enabled: settings.booking_enabled,
      email_confirmation: settings.email_confirmation,
    })
    .eq("id", tenant_id)
    .select(SETTINGS_COLUMNS)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw notFound();
  }

  const relevantBefore = { opening_time: before.opening_time, closing_time: before.closing_time, max_guest: before.max_guest, booking_enabled: before.booking_enabled, email_confirmation: before.email_confirmation };
  const relevantAfter = { opening_time: data.opening_time, closing_time: data.closing_time, max_guest: data.max_guest, booking_enabled: data.booking_enabled, email_confirmation: data.email_confirmation };
  if (JSON.stringify(relevantBefore) !== JSON.stringify(relevantAfter)) {
    const bookingChanged = before.booking_enabled !== data.booking_enabled;
    const enabled = Boolean(data.booking_enabled);
    const description = bookingChanged ? `This restaurant ${enabled ? "started accepting" : "stopped accepting"} reservations.` : "Important restaurant booking settings were updated.";
    await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: user_id, action: bookingChanged ? (enabled ? "booking_availability.enabled" : "booking_availability.disabled") : "restaurant.settings_updated", operation: "UPDATE", resourceType: "restaurant_settings", resourceId: tenant_id, before: relevantBefore, after: relevantAfter, notification: { type: bookingChanged ? "booking.availability" : "restaurant.settings", title: bookingChanged ? (enabled ? "Bookings are open" : "Bookings are paused") : "Restaurant settings updated", message: description, actionUrl: "/dashboard/settings" } });
  }
  return normalizeSettings(data);
};

export const updateSlug = async ({ tenant_id, user_id, slug } = {}) => {
  const { data: beforeTenant, error } = await supabaseAdmin.from("tenants").select("slug").eq("id", tenant_id).maybeSingle();
  if (error) throw new Error(error.message);
  const savedSlug = await saveTenantSlug({ tenantId: tenant_id, slug });
  if (beforeTenant?.slug !== savedSlug) await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: user_id, action: "restaurant.settings_updated", operation: "UPDATE", resourceType: "restaurant_settings", resourceId: tenant_id, before: { slug: beforeTenant?.slug }, after: { slug: savedSlug }, notification: { type: "restaurant.settings", title: "Restaurant settings updated", message: "The restaurant booking link was updated.", actionUrl: "/dashboard/settings" } });
  return { slug: savedSlug, public_booking_url: buildPublicBookingUrl(savedSlug) };
};
