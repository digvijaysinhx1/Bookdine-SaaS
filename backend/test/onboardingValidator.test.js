import test from "node:test";
import assert from "node:assert/strict";
import { validateOnboardingHours, validateOnboardingRestaurant, validateOnboardingSettings } from "../src/validators/onboarding.validator.js";

const week = Array.from({ length: 7 }, (_, day_of_week) => ({ day_of_week, opening_time: "09:00", closing_time: "22:00", is_closed: day_of_week === 0 }));

test("restaurant details are normalized and public slugs are URL safe", () => {
  assert.deepEqual(validateOnboardingRestaurant({ name: " Cafe ", email: "Owner@EXAMPLE.com", phone: "+919999999999", address: " Main road ", slug: "Cafe Pune" }), { name: "Cafe", email: "owner@example.com", phone: "+919999999999", address: "Main road", slug: "cafe-pune", timezone: "Asia/Kolkata" });
  assert.throws(() => validateOnboardingRestaurant({ name: "Cafe", email: "bad", phone: "12345", address: "Road", slug: "https://example.com" }), { code: "INVALID_RESTAURANT_INFORMATION" });
  assert.throws(() => validateOnboardingRestaurant({ name: "Cafe", email: "owner@example.com", phone: "+919999999999", address: "Road", slug: "cafe", timezone: "Mars/Olympus" }), { code: "INVALID_RESTAURANT_INFORMATION" });
});

test("weekly hours accept seven unique valid days and closed days", () => {
  const result = validateOnboardingHours(week);
  assert.equal(result.length, 7);
  assert.equal(result[0].is_closed, true);
  assert.throws(() => validateOnboardingHours([...week.slice(0, 6), { ...week[6], opening_time: "22:00", closing_time: "09:00" }]), { code: "INVALID_OPERATING_HOURS" });
  assert.throws(() => validateOnboardingHours([...week.slice(0, 6), { ...week[6], day_of_week: 5 }]), { code: "INVALID_OPERATING_HOURS" });
});

test("booking settings only accept owner configurable valid values", () => {
  assert.deepEqual(validateOnboardingSettings({ maximum_guests: "12", booking_enabled: true, email_confirmation: false }), { maximum_guests: 12, booking_enabled: true, email_confirmation: false });
  assert.throws(() => validateOnboardingSettings({ maximum_guests: 0, booking_enabled: true, email_confirmation: true }), { code: "INVALID_BOOKING_SETTINGS" });
  assert.throws(() => validateOnboardingSettings({ maximum_guests: 4, booking_enabled: "true", email_confirmation: true }), { code: "INVALID_BOOKING_SETTINGS" });
});
