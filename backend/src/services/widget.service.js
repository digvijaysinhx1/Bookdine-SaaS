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
import { createManagementSession, getManagementSession, revokeManagementSession } from "./reservationManagementSession.service.js";
import { emitDomainEvent } from "./domainEvents.service.js";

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
    purpose: "reservation_creation",
  });
  return { request_id: requestId, development_otp: result.developmentCode };
};

export const sendManagementOtp = async ({ slug, reference, phoneNumber, ipAddress }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "sms_otp" });
  const reservation = await reservationService.findCustomerReservationByReferenceAndPhone({ tenant_id: tenant.id, reference, phone_number: phoneNumber });
  const requestId = randomUUID();
  const otp = reservation ? await requestWidgetOtp({ requestId, tenantId: tenant.id, phoneNumber, email: reservation.customer_email, ipAddress, purpose: "reservation_management" }) : null;
  if (reservation) await emitDomainEvent({ tenantId: tenant.id, actorType: "customer", action: "reservation.management_otp_requested", operation: "CREATE", resourceType: "reservation", resourceId: reservation.id });
  // Avoid revealing whether a booking reference and contact pair matched.
  return { request_id: requestId, development_otp: otp?.developmentCode, reservation_matched: Boolean(reservation) };
};

export const verifyCustomerManagement = async ({ slug, reference, phoneNumber, otp, requestId }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "sms_otp" });
  const reservation = await reservationService.findCustomerReservationByReferenceAndPhone({ tenant_id: tenant.id, reference, phone_number: phoneNumber });
  if (!reservation) throw new HttpError(404, "Reservation could not be verified", "RESERVATION_NOT_FOUND");
  await verifyWidgetOtp({ requestId, tenantId: tenant.id, phoneNumber, email: reservation.customer_email, code: otp });
  const session = await createManagementSession({ tenantId: tenant.id, reservationId: reservation.id, phoneNumber });
  await emitDomainEvent({ tenantId: tenant.id, actorType: "customer", action: "reservation.management_otp_verified", operation: "CREATE", resourceType: "reservation", resourceId: reservation.id });
  const { id, ...publicReservation } = reservationService.normalizeReservation(reservation);
  return { ...session, reservation: { restaurant_name: tenant.name, ...publicReservation } };
};

export const getCustomerManagementReservation = async ({ slug, token }) => {
  const tenant = await getTenant(slug);
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "customer_booking_widget" });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "reservation_management" });
  const session = await getManagementSession(token);
  if (session.tenantId !== String(tenant.id)) throw new HttpError(404, "Reservation was not found", "RESERVATION_NOT_FOUND");
  const { id, ...publicReservation } = await reservationService.getReservation({ tenant_id: tenant.id, id: session.reservationId });
  return { restaurant_name: tenant.name, ...publicReservation };
};

const scopedManagementId = async ({ slug, token }) => {
  const tenant = await getTenant(slug);
  const session = await getManagementSession(token);
  if (session.tenantId !== String(tenant.id)) throw new HttpError(404, "Reservation was not found", "RESERVATION_NOT_FOUND");
  return { tenant, id: session.reservationId };
};

export const updateCustomerManagementReservation = async ({ slug, token, reservation: changes }) => {
  const { tenant, id } = await scopedManagementId({ slug, token });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "reservation_management" });
  const allowed = { date: changes.date, slot: changes.slot, guests: changes.guests, guest_name: changes.guest_name, phone_number: changes.phone_number, email: changes.email, special_notes: changes.special_notes };
  return { ...(await reservationService.editReservation({ tenant_id: tenant.id, actorType: "customer", id, reservation: allowed })), restaurant_name: tenant.name };
};

export const cancelCustomerManagementReservation = async ({ slug, token }) => {
  const { tenant, id } = await scopedManagementId({ slug, token });
  await assertFeatureEnabled({ tenantId: tenant.id, entitlementKey: "reservation_management" });
  const current = await reservationService.getReservation({ tenant_id: tenant.id, id });
  if (String(current.status).toUpperCase() === "CANCELLED") return { ...current, restaurant_name: tenant.name };
  return { ...(await reservationService.cancelReservation({ tenant_id: tenant.id, actorType: "customer", id })), restaurant_name: tenant.name };
};

export const revokeCustomerManagementSession = async ({ token }) => {
  await getManagementSession(token);
  await revokeManagementSession(token);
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
