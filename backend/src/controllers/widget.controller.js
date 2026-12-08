import * as widgetService from "../services/widget.service.js";

export const restaurant = async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await widgetService.getRestaurant(req.params.slug),
    });
  } catch (error) {
    next(error);
  }
};

export const slots = async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await widgetService.getSlots({
        slug: req.params.slug,
        date: req.query.date,
        guests: Number(req.query.guests),
      }),
    });
  } catch (error) {
    next(error);
  }
};

export const sendOtp = async (req, res, next) => {
  try {
    const request = await widgetService.sendPhoneOtp({
      slug: req.params.slug,
      email: req.body.email,
      phoneNumber: req.body.phone_number,
      ipAddress: req.ip,
    });
    const data = {
      request_id: request.request_id,
      message: "Verification code sent to your phone",
    };
    if (
      request.development_otp &&
      process.env.OTP_DEV_MODE === "true" &&
      process.env.NODE_ENV === "development"
    ) {
      data.development_otp = request.development_otp;
    }
    res.status(202).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const book = async (req, res, next) => {
  try {
    const {
      email,
      phone_number: phoneNumber,
      otp,
      request_id: requestId,
      ...reservation
    } = req.body;
    const result = await widgetService.verifyAndBook({
      slug: req.params.slug,
      reservation,
      email,
      phoneNumber,
      otp,
      requestId,
    });
    const { id, ...customerResult } = result;
    res.status(201).json({ success: true, data: customerResult });
  } catch (error) {
    next(error);
  }
};

export const sendManagementOtp = async (req, res, next) => {
  try {
    const result = await widgetService.sendManagementOtp({
      slug: req.params.slug,
      ...req.body,
      ipAddress: req.ip,
    });
    // Keep the customer response generic, but make the two silent outcomes
    // distinguishable in server logs. Never log the phone, reference, or OTP.
    console.info(JSON.stringify({
      event: "reservation_management_otp",
      request_id: req.requestId,
      outcome: result.reservation_matched ? "sent_to_provider" : "reservation_not_matched",
    }));
    const data = {
      request_id: result.request_id,
      message:
        "If the reservation details match, a verification code has been sent.",
    };
    if (
      result.development_otp &&
      process.env.OTP_DEV_MODE === "true" &&
      process.env.NODE_ENV === "development"
    )
      data.development_otp = result.development_otp;
    res.status(202).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const manageReservation = async (req, res, next) => {
  try {
    const {
      reference,
      email,
      phoneNumber,
      request_id: requestId,
      action,
      otp,
      ...reservation
    } = req.body;
    const result = await widgetService.manageCustomerReservation({
      slug: req.params.slug,
      reference,
      email,
      phoneNumber,
      requestId,
      action,
      otp,
      reservation,
    });
    const { id, ...customerReservation } = result;
    res.json({ success: true, data: customerReservation });
  } catch (error) {
    next(error);
  }
};

export const verifyManagementOtp = async (req, res, next) => {
  try {
    const result = await widgetService.verifyCustomerManagement({ slug: req.params.slug, ...req.body });
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
};

export const getManagedReservation = async (req, res, next) => {
  try { res.json({ success: true, data: await widgetService.getCustomerManagementReservation({ slug: req.params.slug, token: req.headers.authorization?.replace(/^Bearer\s+/i, "") }) }); }
  catch (error) { next(error); }
};

export const updateManagedReservation = async (req, res, next) => {
  try { const { id, ...reservation } = await widgetService.updateCustomerManagementReservation({ slug: req.params.slug, token: req.headers.authorization?.replace(/^Bearer\s+/i, ""), reservation: req.body }); res.json({ success: true, data: reservation }); }
  catch (error) { next(error); }
};

export const cancelManagedReservation = async (req, res, next) => {
  try { const { id, ...reservation } = await widgetService.cancelCustomerManagementReservation({ slug: req.params.slug, token: req.headers.authorization?.replace(/^Bearer\s+/i, "") }); res.json({ success: true, data: reservation }); }
  catch (error) { next(error); }
};

export const revokeManagementSession = async (req, res, next) => {
  try { await widgetService.revokeCustomerManagementSession({ token: req.headers.authorization?.replace(/^Bearer\s+/i, "") }); res.json({ success: true, data: { revoked: true } }); }
  catch (error) { next(error); }
};
