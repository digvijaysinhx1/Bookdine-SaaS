import test from "node:test";
import assert from "node:assert/strict";
import { buildRevenueBuckets, formatMinor, getBillingDateRange, statusCount } from "./billingReport.js";

test("billing date presets include the expected calendar days", () => {
  const now = new Date(2026, 10, 17, 12);
  assert.deepEqual(getBillingDateRange("today", now), { from: "2026-11-17", to: "2026-11-17" });
  assert.deepEqual(getBillingDateRange("7d", now), { from: "2026-11-11", to: "2026-11-17" });
  assert.deepEqual(getBillingDateRange("previous_month", now), { from: "2026-10-01", to: "2026-10-31" });
});

test("revenue buckets preserve currencies and fill zero-data days", () => {
  const result = buildRevenueBuckets([
    { date: "2026-11-01", currency: "INR", amount_minor: 12500 },
    { date: "2026-11-03", currency: "USD", amount_minor: 5000 },
  ], "INR", "2026-11-01", "2026-11-03");
  assert.deepEqual(result.keys, ["2026-11-01", "2026-11-02", "2026-11-03"]);
  assert.deepEqual(result.values, [125, 0, 0]);
  assert.equal(result.unit, "Daily");
});

test("longer date ranges roll up to weeks and months", () => {
  const weekly = buildRevenueBuckets([], "INR", "2026-01-01", "2026-02-10");
  const monthly = buildRevenueBuckets([], "INR", "2026-01-01", "2026-07-20");
  assert.equal(weekly.unit, "Weekly");
  assert.equal(weekly.keys[0], "2025-12-29");
  assert.equal(monthly.unit, "Monthly");
  assert.equal(monthly.keys.length, 7);
});

test("financial format helpers handle currencies and missing statuses", () => {
  assert.match(formatMinor(79900, "INR"), /₹/);
  assert.equal(statusCount([{ status: "captured", count: 3 }], "failed"), 0);
});
