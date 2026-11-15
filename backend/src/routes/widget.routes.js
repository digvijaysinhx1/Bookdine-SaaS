import express from "express";
import * as controller from "../controllers/widget.controller.js";
import { validateAvailabilityQuery } from "../validators/availability.validator.js";
import { validateReservationCreate } from "../validators/reservation.validator.js";
import * as widgetService from "../services/widget.service.js";
import { badRequest } from "../utils/httpError.js";
import * as subscriptionController from "../controllers/subscription.controller.js";

const router = express.Router();
const slug = (req, res, next) => {
  try { req.params.slug = widgetService.validateSlug(req.params.slug); next(); }
  catch (error) { next(error); }
};
const email = (value) => {
  if (typeof value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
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
  } catch (error) { next(error); }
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
      if (!/^\d{6}$/.test(otp)) throw badRequest("otp must be a six-digit code", "INVALID_OTP");
      if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) throw badRequest("request_id is invalid", "INVALID_REQUEST_ID");
      const validatedEmail = email(bookingEmail);
      if (validatedEmail !== req.body.email) throw badRequest("Booking email must match the verified email", "EMAIL_MISMATCH");
      const validatedPhone = widgetService.normalizePhoneNumber(bookingPhone);
      req.body = { ...req.body, phone_number: validatedPhone, email: validatedEmail, otp, request_id: requestId };
      next();
    } catch (validationError) { next(validationError); }
  });
};
const isUuid = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const validateManagementDetails = (body) => {
  const reference = body?.reference;
  const emailValue = email(body?.contact_email);
  const phoneNumber = widgetService.normalizePhoneNumber(body?.contact_phone);
  if (!isUuid(reference)) throw badRequest("Reservation reference is invalid", "INVALID_REFERENCE");
  return { reference, email: emailValue, phoneNumber };
};
const validateManagementOtpRequest = (req, res, next) => {
  try { req.body = validateManagementDetails(req.body); next(); }
  catch (error) { next(error); }
};
const validateManagementRequest = (req, res, next) => {
  const original = req.body || {};
  try {
    const details = validateManagementDetails(original);
    if (!isUuid(original.request_id) || !/^\d{6}$/.test(String(original.otp || ""))) throw badRequest("A valid request_id and six-digit otp are required", "INVALID_OTP");
    if (!["view", "update", "cancel"].includes(original.action)) throw badRequest("action must be view, update, or cancel", "INVALID_ACTION");
    if (original.action !== "update") { req.body = { ...details, request_id: original.request_id, otp: original.otp, action: original.action }; return next(); }
    req.body = { ...(original.reservation || {}), source: "widget" };
    validateReservationCreate(req, res, (error) => {
      if (error) return next(error);
      req.body = { ...req.body, ...details, request_id: original.request_id, otp: original.otp, action: original.action };
      next();
    });
  } catch (error) { next(error); }
};

router.get("/restaurants/:slug", slug, controller.restaurant);
router.get("/plans", subscriptionController.publicPlans);
router.get("/restaurants/:slug/slots", slug, validateAvailabilityQuery, controller.slots);
router.post("/restaurants/:slug/otp", slug, validateOtpRequest, controller.sendOtp);
router.post("/restaurants/:slug/bookings", slug, validateBooking, controller.book);
router.post("/restaurants/:slug/manage/otp", slug, validateManagementOtpRequest, controller.sendManagementOtp);
router.post("/restaurants/:slug/manage", slug, validateManagementRequest, controller.manageReservation);

export default router;
