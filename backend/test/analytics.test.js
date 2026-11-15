import test from "node:test";
import assert from "node:assert/strict";
import { getAnalyticsDateRange } from "../src/services/analytics.service.js";
import { validateAnalyticsQuery } from "../src/validators/analytics.validator.js";

const now = new Date("2026-11-01T02:00:00.000Z");

test("analytics presets use calendar dates in the restaurant timezone", () => {
  assert.deepEqual(getAnalyticsDateRange({ query: { range: "today" }, now, timezone: "Asia/Kolkata" }), { start_date: "2026-11-01", end_date: "2026-11-01" });
  assert.deepEqual(getAnalyticsDateRange({ query: { range: "last7" }, now, timezone: "Asia/Kolkata" }), { start_date: "2026-10-26", end_date: "2026-11-01" });
  assert.deepEqual(getAnalyticsDateRange({ query: { range: "thisMonth" }, now, timezone: "Asia/Kolkata" }), { start_date: "2026-11-01", end_date: "2026-11-01" });
  assert.deepEqual(getAnalyticsDateRange({ query: { range: "previousMonth" }, now, timezone: "Asia/Kolkata" }), { start_date: "2026-10-01", end_date: "2026-10-31" });
});

test("analytics custom ranges validate dates and cap maximum duration", () => {
  assert.deepEqual(validateAnalyticsQuery({ range: "custom", start_date: "2026-10-01", end_date: "2026-10-31" }), { range: "custom", start_date: "2026-10-01", end_date: "2026-10-31" });
  assert.throws(() => validateAnalyticsQuery({ range: "custom", start_date: "2026-02-31", end_date: "2026-03-01" }), { code: "INVALID_ANALYTICS_DATE" });
  assert.throws(() => validateAnalyticsQuery({ range: "custom", start_date: "2026-11-02", end_date: "2026-11-01" }), { code: "INVALID_ANALYTICS_DATE_RANGE" });
  assert.throws(() => validateAnalyticsQuery({ range: "custom", start_date: "2025-01-01", end_date: "2026-11-01" }), { code: "ANALYTICS_RANGE_TOO_LARGE" });
  assert.throws(() => validateAnalyticsQuery({ range: "weekly" }), { code: "INVALID_ANALYTICS_RANGE" });
});
