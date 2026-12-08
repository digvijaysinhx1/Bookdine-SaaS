import { supabaseAdmin } from "../db/index.js";
import { refreshExpiredReservations } from "./reservationStatus.service.js";
import { getEffectiveEntitlements, getTenantSubscription } from "./subscription.service.js";

const STATUS_BUCKETS = ["PENDING", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "NO_SHOW"];
const DEFAULT_TIMEZONE = "Asia/Kolkata";

export const getDateStringInTimezone = (date = new Date(), timezone = DEFAULT_TIMEZONE) => {
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en", {
      timeZone: timezone || DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat("en", {
      timeZone: DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  }
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

export const addCalendarDays = (dateString, days) => {
  const [year, month, day] = dateString.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, "0")}-${String(result.getUTCDate()).padStart(2, "0")}`;
};

export const summarizeReservations = (reservations, today) => {
  const statusCounts = Object.fromEntries(STATUS_BUCKETS.map((status) => [status.toLowerCase(), 0]));
  const todayReservations = [];
  let upcomingCount = 0;

  for (const reservation of reservations) {
    const status = String(reservation.status || "").toUpperCase();
    const normalizedStatus = status.toLowerCase();
    if (Object.hasOwn(statusCounts, normalizedStatus)) statusCounts[normalizedStatus] += 1;
    if (reservation.reservation_date > today) upcomingCount += 1;
    if (reservation.reservation_date === today) {
      todayReservations.push({
        id: reservation.id,
        guest_name: reservation.customer_name,
        time: String(reservation.start_time || "").slice(0, 5),
        guests: reservation.guests,
        table_number: reservation.tenant_tables?.table_number || reservation.tenant_tables?.[0]?.table_number || null,
        status: normalizedStatus,
      });
    }
  }

  return { today_total: todayReservations.length, upcoming_total: upcomingCount, status_counts: statusCounts, today_reservations: todayReservations };
};

export const getDashboard = async ({ tenant_id, now = new Date() } = {}) => {
  const { data: tenant, error: tenantError } = await supabaseAdmin
    .from("tenants").select("name, timezone").eq("id", tenant_id).maybeSingle();
  if (tenantError) throw new Error(tenantError.message);

  const timezone = tenant?.timezone || DEFAULT_TIMEZONE;
  const today = getDateStringInTimezone(now, timezone);
  const throughDate = addCalendarDays(today, 30);
  await refreshExpiredReservations({ tenant_id });

  const [reservationsResult, tablesResult, staffResult, entitlementResult, subscriptionResult] = await Promise.all([
    supabaseAdmin.from("reservations")
    .select("id, customer_name, guests, reservation_date, start_time, status, tenant_tables!inner(tenant_id, table_number)")
    .eq("tenant_tables.tenant_id", tenant_id)
    .gte("reservation_date", today)
    .lte("reservation_date", throughDate)
    .order("reservation_date", { ascending: true })
    .order("start_time", { ascending: true }),
    supabaseAdmin.from("tenant_tables").select("id", { count: "exact", head: true }).eq("tenant_id", tenant_id),
    supabaseAdmin.from("users").select("id", { count: "exact", head: true }).eq("tenant_id", tenant_id).in("role", ["manager", "staff"]).eq("is_active", "active"),
    getEffectiveEntitlements({ tenantId: tenant_id }),
    getTenantSubscription({ tenantId: tenant_id }),
  ]);
  if (reservationsResult.error) throw new Error(reservationsResult.error.message);
  if (tablesResult.error) throw new Error(tablesResult.error.message);
  if (staffResult.error) throw new Error(staffResult.error.message);
  return {
    restaurant_name: tenant?.name || null,
    timezone,
    ...summarizeReservations(reservationsResult.data || [], today),
    restaurant_resources: {
      tables: tablesResult.count || 0,
      additional_staff: staffResult.count || 0,
      subscription: subscriptionResult.subscription,
      entitlements: {
        max_tables: entitlementResult.effective_entitlements?.max_tables,
        max_staff: entitlementResult.effective_entitlements?.max_staff,
      },
    },
  };
};
