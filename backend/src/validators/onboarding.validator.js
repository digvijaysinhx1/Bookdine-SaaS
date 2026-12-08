import { badRequest } from "../utils/httpError.js";
import { normalizeRestaurantSlug } from "../utils/slug.js";

const validTime = (value) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);

export const validateOnboardingRestaurant = (input = {}) => {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";
  const address = typeof input.address === "string" ? input.address.trim() : "";
  const timezone = typeof input.timezone === "string" && input.timezone.trim() ? input.timezone.trim() : "Asia/Kolkata";
  const slug = normalizeRestaurantSlug(input.slug);
  let validTimezone = false;
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); validTimezone = true; } catch { validTimezone = false; }
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone || phone.length > 30 || !address || address.length > 300 || !slug || !validTimezone) throw badRequest("Enter valid restaurant details and a supported timezone.", "INVALID_RESTAURANT_INFORMATION");
  return { name, email, phone, address, slug, timezone };
};

export const validateOnboardingHours = (hours) => {
  if (!Array.isArray(hours) || hours.length !== 7 || new Set(hours.map((item) => item?.day_of_week)).size !== 7 || hours.some((item) => !Number.isInteger(item?.day_of_week) || item.day_of_week < 0 || item.day_of_week > 6 || typeof item.is_closed !== "boolean" || (!item.is_closed && (!validTime(item.opening_time) || !validTime(item.closing_time) || item.closing_time <= item.opening_time)))) throw badRequest("Set valid opening and closing times for each day, or mark the day closed.", "INVALID_OPERATING_HOURS");
  return hours.map(({ day_of_week, opening_time, closing_time, is_closed }) => ({ day_of_week, opening_time: is_closed ? "09:00" : opening_time, closing_time: is_closed ? "17:00" : closing_time, is_closed }));
};

export const validateOnboardingSettings = (settings = {}) => {
  const maximum = Number(settings.maximum_guests);
  if (!Number.isInteger(maximum) || maximum < 1 || typeof settings.booking_enabled !== "boolean" || typeof settings.email_confirmation !== "boolean") throw badRequest("Maximum guests and booking notification settings are invalid.", "INVALID_BOOKING_SETTINGS");
  return { maximum_guests: maximum, booking_enabled: settings.booking_enabled, email_confirmation: settings.email_confirmation };
};
