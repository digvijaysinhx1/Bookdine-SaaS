import { badRequest } from "../utils/httpError.js";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const isCalendarDate = (value) => {
  const match = DATE.exec(String(value || ""));
  if (!match) return false;
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return date.getUTCFullYear() === +match[1] && date.getUTCMonth() === +match[2] - 1 && date.getUTCDate() === +match[3];
};

export const validateAnalyticsQuery = (query = {}) => {
  const range = query.range || "last30";
  if (!new Set(["today", "last7", "last30", "thisMonth", "previousMonth", "custom"]).has(range)) {
    throw badRequest("range is not supported", "INVALID_ANALYTICS_RANGE");
  }
  if (range === "custom") {
    if (!isCalendarDate(query.start_date) || !isCalendarDate(query.end_date)) {
      throw badRequest("custom ranges require valid start_date and end_date values", "INVALID_ANALYTICS_DATE");
    }
    if (query.start_date > query.end_date) throw badRequest("start_date must be on or before end_date", "INVALID_ANALYTICS_DATE_RANGE");
    const days = (Date.parse(`${query.end_date}T00:00:00Z`) - Date.parse(`${query.start_date}T00:00:00Z`)) / 86400000 + 1;
    if (days > 366) throw badRequest("date range cannot exceed 366 days", "ANALYTICS_RANGE_TOO_LARGE");
  } else if (query.start_date != null || query.end_date != null) {
    throw badRequest("start_date and end_date are only supported with range=custom", "INVALID_ANALYTICS_DATE");
  }
  return { range, start_date: query.start_date, end_date: query.end_date };
};
