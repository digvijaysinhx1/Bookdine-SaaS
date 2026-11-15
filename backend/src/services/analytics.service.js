import { supabaseAdmin } from "../db/index.js";
import { HttpError } from "../utils/httpError.js";
import { validateAnalyticsQuery } from "../validators/analytics.validator.js";
import {
  addCalendarDays,
  getDateStringInTimezone,
} from "./dashboard.service.js";

const DEFAULT_TIMEZONE = "Asia/Kolkata";
const tenantRequired = () =>
  new HttpError(
    401,
    "Authenticated user is missing tenant context",
    "TENANT_REQUIRED",
  );

export const getAnalyticsDateRange = ({
  query = {},
  now = new Date(),
  timezone = DEFAULT_TIMEZONE,
} = {}) => {
  const filters = validateAnalyticsQuery(query);
  const today = getDateStringInTimezone(now, timezone);
  if (filters.range === "custom")
    return { start_date: filters.start_date, end_date: filters.end_date };
  if (filters.range === "today") return { start_date: today, end_date: today };
  if (filters.range === "last7" || filters.range === "last30") {
    const days = filters.range === "last7" ? 7 : 30;
    return { start_date: addCalendarDays(today, -(days - 1)), end_date: today };
  }
  const [year, month] = today.split("-").map(Number);
  if (filters.range === "thisMonth")
    return {
      start_date: `${year}-${String(month).padStart(2, "0")}-01`,
      end_date: today,
    };
  const previousMonthDate = new Date(Date.UTC(year, month - 2, 1));
  const start_date = `${previousMonthDate.getUTCFullYear()}-${String(previousMonthDate.getUTCMonth() + 1).padStart(2, "0")}-01`;
  return {
    start_date,
    end_date: addCalendarDays(
      `${year}-${String(month).padStart(2, "0")}-01`,
      -1,
    ),
  };
};

export const getAnalytics = async ({
  tenant_id,
  query = {},
  now = new Date(),
} = {}) => {
  if (!tenant_id) throw tenantRequired();
  const { data: tenant, error: tenantError } = await supabaseAdmin
    .from("tenants")
    .select("timezone")
    .eq("id", tenant_id)
    .maybeSingle();
  if (tenantError) throw new Error(tenantError.message);
  const timezone = tenant?.timezone || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new HttpError(
      500,
      "Restaurant timezone is invalid",
      "INVALID_RESTAURANT_TIMEZONE",
    );
  }
  const dates = getAnalyticsDateRange({ query, now, timezone });
  const { data, error } = await supabaseAdmin.rpc("get_reservation_analytics", {
    p_tenant_id: tenant_id,
    p_start_date: dates.start_date,
    p_end_date: dates.end_date,
    p_timezone: timezone,
  });
  if (error?.code === "PGRST202") {
    throw new HttpError(
      503,
      "Analytics database function is unavailable. Apply migration 009_analytics_reporting.sql and reload the PostgREST schema cache.",
      "ANALYTICS_RPC_UNAVAILABLE",
    );
  }
  if (error) throw new Error(error.message);
  return { ...data, range: { ...dates, timezone } };
};
