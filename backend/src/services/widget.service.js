import { supabaseAdmin } from "../db/index.js";
import { randomUUID } from "node:crypto";
import * as availabilityService from "./availability.service.js";
import * as reservationService from "./reservation.service.js";
import { createVerifiedWidgetReservation } from "./widgetBookingFlow.js";
import { badRequest, HttpError } from "../utils/httpError.js";
import { isValidSlug } from "../utils/slug.js";
import { createTenantSlugResolver } from "./tenantSlugResolver.js";
import { assertFeatureEnabled, getEffectiveEntitlement } from "./entitlement.service.js";
import {
  normalizePhoneNumber,
  requestWidgetOtp,
  verifyWidgetOtp,
  getWidgetBookingStatus,
  beginWidgetBooking,
  completeWidgetBooking,
  releaseWidgetBooking,
} from "./widgetOtp.service.js";

const getTenant = createTenantSlugResolver(supabaseAdmin);

export const getRestaurant = async (slug) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  const bookingWindow = await getEffectiveEntitlement({ tenantId: tenant.id, entitlementKey: "booking_window_days" });
  return {
    name: tenant.name,
    opening_time: tenant.opening_time,
    closing_time: tenant.closing_time,
    minimum_guests: 1,
    maximum_guests: Math.min(tenant.max_guest || 15, 15),
    booking_window_days: bookingWindow.value_type === "integer" && Number.isSafeInteger(bookingWindow.value) && bookingWindow.value > 0 ? bookingWindow.value : 30,
    reservation_duration_minutes: 90,
    cancellation_hours_before: 1,
    booking_enabled: tenant.booking_enabled !== false,
  };
};

export const getSlots = async ({ slug, date, guests }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "availability_engine" });
  return availabilityService.getTimeSlots({
    tenant_id: tenant.id,
    date,
    guests,
    source: "widget",
  });
};

export const sendPhoneOtp = async ({ slug, email, phoneNumber, ipAddress }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "sms_otp" });
  if (tenant.booking_enabled === false) throw new HttpError(409, "This restaurant is not accepting reservations right now", "BOOKING_UNAVAILABLE");
  const requestId = randomUUID();
  const result = await requestWidgetOtp({
    requestId,
    tenantId: tenant.id,
    phoneNumber,
    email,
    ipAddress,
  });
  return { request_id: requestId, development_otp: result.developmentCode };
};

export const sendManagementOtp = async ({ slug, reference, email, phoneNumber, ipAddress }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "sms_otp" });
  const reservation = await reservationService.findCustomerReservation({ tenant_id: tenant.id, reference, email, phone_number: phoneNumber });
  const requestId = randomUUID();
  const otp = reservation ? await requestWidgetOtp({ requestId, tenantId: tenant.id, phoneNumber, email, ipAddress }) : null;
  // Avoid revealing whether a booking reference and contact pair matched.
  return { request_id: requestId, development_otp: otp?.developmentCode };
};

const verifyManagementRequest = async ({ slug, reference, email, phoneNumber, otp, requestId }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "sms_otp" });
  const reservation = await reservationService.findCustomerReservation({ tenant_id: tenant.id, reference, email, phone_number: phoneNumber });
  await verifyWidgetOtp({ requestId, tenantId: tenant.id, phoneNumber, email, code: otp });
  if (!reservation) throw new HttpError(404, "Reservation could not be verified", "RESERVATION_NOT_FOUND");
  return { tenant, reservation };
};

export const manageCustomerReservation = async ({ slug, reference, email, phoneNumber, otp, requestId, action, reservation: changes }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "reservation_management" });
  const { reservation } = await verifyManagementRequest({ slug, reference, email, phoneNumber, otp, requestId });
  if (action === "view") return reservationService.normalizeReservation(reservation);
  if (action === "cancel") return reservationService.cancelReservation({ tenant_id: tenant.id, actorType: "customer", id: reservation.id });
  if (action === "update") {
    const allowed = {
      date: changes.date,
      slot: changes.slot,
      guests: changes.guests,
      guest_name: changes.guest_name,
      phone_number: changes.phone_number,
      email: changes.email,
      special_notes: changes.special_notes,
    };
    return reservationService.editReservation({ tenant_id: tenant.id, actorType: "customer", id: reservation.id, reservation: allowed });
  }
  throw badRequest("action must be view, update, or cancel", "INVALID_ACTION");
};

export const verifyAndBook = async ({
  slug,
  reservation,
  email,
  phoneNumber,
  otp,
  requestId,
}) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "sms_otp" });
  const bookingBinding = { requestId, tenantId: tenant.id, phoneNumber, email };
  const existingBooking = await getWidgetBookingStatus(bookingBinding);
  if (existingBooking?.status === "complete")
    return reservationService.getReservation({
      tenant_id: tenant.id,
      id: existingBooking.reservationId,
      includeCustomerReference: true,
    });
  if (existingBooking?.status === "processing") {
    throw new HttpError(409, "This booking request is already being processed", "BOOKING_IN_PROGRESS");
  }

  let bookingStarted = false;
  let reservationCreated = false;
  try {
    const booking = await createVerifiedWidgetReservation({
      requestId,
      tenantId: tenant.id,
      phoneNumber,
      email,
      otp,
      reservation,
      verifyPhone: verifyWidgetOtp,
      onVerified: async () => {
        bookingStarted = await beginWidgetBooking(bookingBinding);
        if (!bookingStarted) {
          throw new HttpError(409, "This booking request is already being processed", "BOOKING_IN_PROGRESS");
        }
      },
      createReservation: reservationService.createReservation,
    });
    reservationCreated = true;
    await completeWidgetBooking({ ...bookingBinding, reservationId: booking.id });
    return booking;
  } catch (error) {
    if (bookingStarted && !reservationCreated) {
      await releaseWidgetBooking(bookingBinding);
    }
    throw error;
  }
};

export const validateSlug = (value) => {
  if (!isValidSlug(value)) {
    throw badRequest("Restaurant slug is invalid", "INVALID_RESTAURANT_SLUG");
  }
  return value;
};

export { normalizePhoneNumber };
