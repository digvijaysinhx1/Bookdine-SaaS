import express from "express";
import * as controller from "../controllers/widget.controller.js";
import { validateAvailabilityQuery } from "../validators/availability.validator.js";
import { validateReservationCreate } from "../validators/reservation.validator.js";
import * as widgetService from "../services/widget.service.js";
import { badRequest } from "../utils/httpError.js";
import * as subscriptionController from "../controllers/subscription.controller.js";
import { createRateLimit } from "../middlewares/rateLimit.middleware.js";

const router = express.Router();
const widgetReadLimit = createRateLimit({
  name: "widget-reads",
  limit: 120,
  window: "1 m",
  key: (req) => req.ip,
});
const configuredLimiter = (name, envPrefix, defaultLimit, defaultWindow, key) =>
  createRateLimit({
    name,
    limit: Number(process.env[`${envPrefix}_RATE_LIMIT_MAX`] || defaultLimit),
    window: process.env[`${envPrefix}_RATE_LIMIT_WINDOW`] || defaultWindow,
    key,
  });
const widgetWriteLimit = configuredLimiter(
  "widget-booking",
  "RESERVATION_CREATE",
  15,
  "10 m",
  (req) => req.ip,
);
const slug = (req, res, next) => {
  try {
    req.params.slug = widgetService.validateSlug(req.params.slug);
    next();
  } catch (error) {
    next(error);
  }
};
const email = (value) => {
  if (
    typeof value !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  ) {
    throw badRequest("A valid email is required", "INVALID_EMAIL");
  }
  return value.trim().toLowerCase();
};
const validateOtpRequest = (req, res, next) => {
  try {
    req.body = {
      email: email(req.body?.email),
      phone_number: widgetService.normalizePhoneNumber(req.body?.phone_number),
    };
    next();
  } catch (error) {
    next(error);
  }
};
const validateBooking = (req, res, next) => {
  const otp = String(req.body?.otp || "").trim();
  const bookingEmail = req.body?.email;
  const bookingPhone = req.body?.phone_number;
  const requestId = req.body?.request_id;
  req.body = { ...req.body, source: "widget" };
  validateReservationCreate(req, res, (error) => {
    if (error) return next(error);
    try {
      if (!/^\d{6}$/.test(otp))
        throw badRequest("otp must be a six-digit code", "INVALID_OTP");
      if (
        typeof requestId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          requestId,
        )
      )
        throw badRequest("request_id is invalid", "INVALID_REQUEST_ID");
      const validatedEmail = email(bookingEmail);
      if (validatedEmail !== req.body.email)
        throw badRequest(
          "Booking email must match the verified email",
          "EMAIL_MISMATCH",
        );
      const validatedPhone = widgetService.normalizePhoneNumber(bookingPhone);
      req.body = {
        ...req.body,
        phone_number: validatedPhone,
        email: validatedEmail,
        otp,
        request_id: requestId,
      };
      next();
    } catch (validationError) {
      next(validationError);
    }
  });
};
const isUuid = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
const validateManagementDetails = (body) => {
  const reference = body?.reference;
  const phoneNumber = widgetService.normalizePhoneNumber(body?.contact_phone);
  if (!isUuid(reference))
    throw badRequest("Reservation reference is invalid", "INVALID_REFERENCE");
  return { reference, phoneNumber };
};
const validateManagementOtpRequest = (req, res, next) => {
  try {
    req.body = validateManagementDetails(req.body);
    next();
  } catch (error) {
    next(error);
  }
};
const validateManagementOtpVerify = (req, res, next) => {
  try {
    const details = validateManagementDetails(req.body);
    if (
      !isUuid(req.body?.request_id) ||
      !/^\d{6}$/.test(String(req.body?.otp || ""))
    )
      throw badRequest(
        "A valid request_id and six-digit otp are required",
        "INVALID_OTP",
      );
    req.body = {
      ...details,
      requestId: req.body.request_id,
      otp: String(req.body.otp),
    };
    next();
  } catch (error) {
    next(error);
  }
};
const managementIdentity = (req) =>
  `${req.ip}:${req.body?.contact_phone || "unknown"}`;
const managementOtpLimit = configuredLimiter(
  "reservation-manage-otp",
  "RESERVATION_MANAGE_OTP",
  5,
  "1 h",
  managementIdentity,
);
const managementVerifyLimit = configuredLimiter(
  "reservation-manage-verify",
  "RESERVATION_MANAGE_VERIFY",
  5,
  "10 m",
  managementIdentity,
);
const managementAccessLimit = configuredLimiter(
  "reservation-manage-access",
  "RESERVATION_MANAGE_ACCESS",
  60,
  "10 m",
  (req) => `${req.ip}:${req.headers.authorization || "unknown"}`,
);
const managementMutationLimit = configuredLimiter(
  "reservation-manage-mutation",
  "RESERVATION_MANAGE_MUTATION",
  10,
  "10 m",
  (req) => `${req.ip}:${req.headers.authorization || "unknown"}`,
);
const sessionToken = (req) => {
  const header = String(req.headers.authorization || "");
  return header.startsWith("Bearer ") ? header.slice(7) : "";
};
const validateManagementChanges = (req, res, next) => {
  const original = req.body || {};
  try {
    req.body = { ...(original.reservation || {}) };
    validateReservationCreate(req, res, (error) => {
      if (error) return next(error);
      next();
    });
  } catch (error) {
    next(error);
  }
};

router.get("/restaurants/:slug", widgetReadLimit, slug, controller.restaurant);
router.get("/plans", widgetReadLimit, subscriptionController.publicPlans);
router.get(
  "/restaurants/:slug/slots",
  widgetReadLimit,
  slug,
  validateAvailabilityQuery,
  controller.slots,
);
router.post(
  "/restaurants/:slug/otp",
  widgetWriteLimit,
  slug,
  validateOtpRequest,
  controller.sendOtp,
);
router.post(
  "/restaurants/:slug/bookings",
  widgetWriteLimit,
  slug,
  validateBooking,
  controller.book,
);
router.post(
  "/restaurants/:slug/manage/otp",
  managementOtpLimit,
  slug,
  validateManagementOtpRequest,
  controller.sendManagementOtp,
);
router.post(
  "/restaurants/:slug/manage/verify",
  managementVerifyLimit,
  slug,
  validateManagementOtpVerify,
  controller.verifyManagementOtp,
);
router.get(
  "/restaurants/:slug/manage",
  managementAccessLimit,
  slug,
  controller.getManagedReservation,
);
router.patch(
  "/restaurants/:slug/manage",
  managementMutationLimit,
  slug,
  validateManagementChanges,
  controller.updateManagedReservation,
);
router.delete(
  "/restaurants/:slug/manage",
  managementMutationLimit,
  slug,
  controller.cancelManagedReservation,
);
router.post(
  "/restaurants/:slug/manage/revoke",
  managementMutationLimit,
  slug,
  controller.revokeManagementSession,
);

export default router;
