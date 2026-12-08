import Razorpay from "razorpay";
import { validatePaymentVerification } from "razorpay/dist/utils/razorpay-utils.js";
import "../../config/environment.js";
import { HttpError } from "../../utils/httpError.js";

const configuration = (environment = process.env) => {
  const keyId = environment.RAZORPAY_KEY_ID;
  const keySecret = environment.RAZORPAY_KEY_SECRET;
  const mode = environment.RAZORPAY_MODE || "test";
  if (!keyId || !keySecret) throw new HttpError(503, "Razorpay credentials are missing. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the backend environment.", "PAYMENT_PROVIDER_NOT_CONFIGURED");
  if (!["test", "live"].includes(mode)) throw new HttpError(503, "Razorpay mode is invalid. Set RAZORPAY_MODE to test or live.", "PAYMENT_PROVIDER_NOT_CONFIGURED");
  if ((mode === "test" && !keyId.startsWith("rzp_test_")) || (mode === "live" && !keyId.startsWith("rzp_live_"))) {
    throw new HttpError(503, "Online payment configuration is invalid", "PAYMENT_PROVIDER_NOT_CONFIGURED");
  }
  return { keyId, keySecret, mode };
};

export const createRazorpayProvider = ({ environment = process.env, client } = {}) => {
  const { keyId, keySecret, mode } = configuration(environment);
  const razorpay = client || new Razorpay({ key_id: keyId, key_secret: keySecret });
  // The pinned Razorpay SDK uses Axios; set its request timeout on the client
  // so provider outages cannot keep checkout/verification requests open.
  if (razorpay.api?.rq?.defaults) razorpay.api.rq.defaults.timeout = 10_000;
  return {
    keyId,
    mode,
    createOrder: (order) => razorpay.orders.create(order),
    fetchOrder: (orderId) => razorpay.orders.fetch(orderId),
    fetchPayment: (paymentId) => razorpay.payments.fetch(paymentId),
    fetchOrderPayments: (orderId) => razorpay.orders.fetchPayments(orderId),
    findOrdersByReceipt: (receipt) => razorpay.orders.all({ receipt }),
    verifyPayment: (orderId, paymentId, signature) => validatePaymentVerification(
      { order_id: orderId, payment_id: paymentId }, signature, keySecret,
    ),
  };
};

export const razorpayConfigurationStatus = (environment = process.env) => {
  const hasCredentials = Boolean(environment.RAZORPAY_KEY_ID && environment.RAZORPAY_KEY_SECRET);
  const mode = environment.RAZORPAY_MODE || "test";
  const modeValid = ["test", "live"].includes(mode);
  const expectedPrefix = mode === "live" ? "rzp_live_" : "rzp_test_";
  const keyModeMatches = modeValid && Boolean(environment.RAZORPAY_KEY_ID?.startsWith(expectedPrefix));
  return {
    configured: hasCredentials && modeValid && keyModeMatches,
    mode: modeValid ? mode : "invalid",
    hasKeyId: Boolean(environment.RAZORPAY_KEY_ID),
    hasKeySecret: Boolean(environment.RAZORPAY_KEY_SECRET),
    keyModeMatches,
  };
};
