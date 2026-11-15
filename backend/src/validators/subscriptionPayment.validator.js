import { badRequest } from "../utils/httpError.js";

const uuidV4 = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export const validateCheckoutRequest = (req, res, next) => {
  const { plan_slug: planSlug, billing_interval: billingInterval, checkout_request_id: checkoutRequestId } = req.body || {};
  if (typeof planSlug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(planSlug) || !["monthly", "yearly"].includes(billingInterval) || !uuidV4(checkoutRequestId)) {
    return next(badRequest("A valid plan_slug, billing_interval, and checkout_request_id are required", "INVALID_CHECKOUT_REQUEST"));
  }
  req.body = { plan_slug: planSlug, billing_interval: billingInterval, checkout_request_id: checkoutRequestId };
  return next();
};

export const validatePaymentVerification = (req, res, next) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (typeof orderId !== "string" || typeof paymentId !== "string" || typeof signature !== "string") return next(badRequest("Razorpay payment identifiers and signature are required", "INVALID_PAYMENT_RESULT"));
  req.body = { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature };
  return next();
};
