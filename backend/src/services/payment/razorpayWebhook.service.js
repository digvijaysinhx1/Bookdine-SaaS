import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "../../db/index.js";

const supported = new Set(["payment.captured", "payment.failed"]);
const safeErrorCode = (error) => error?.code || error?.name || "WEBHOOK_ERROR";

export const verifyRazorpayWebhookSignature = (rawBody, signature, secret) => {
  if (!Buffer.isBuffer(rawBody) || typeof signature !== "string" || !secret) return false;
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
};

export const createRazorpayWebhookService = ({ db = supabaseAdmin, secret = process.env.RAZORPAY_WEBHOOK_SECRET, logger = console } = {}) => {
  const process = async (rawBody, signature, requestId) => {
    if (!verifyRazorpayWebhookSignature(rawBody, signature, secret)) return { status: "invalid_signature" };
    let event;
    try { event = JSON.parse(rawBody.toString("utf8")); }
    catch { return { status: "invalid_payload" }; }
    if (!event || typeof event !== "object" || typeof event.event !== "string" || !event.event || !event.payload || typeof event.payload !== "object") return { status: "invalid_payload" };
    const eventId = event.id;
    if (typeof eventId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) return { status: "invalid_payload" };
    if (!supported.has(event.event)) {
      const { error } = await db.rpc("record_razorpay_webhook_event", { p_event_id: eventId, p_event_type: event.event, p_status: "ignored", p_payment_id: null, p_order_id: null, p_amount: null, p_currency: null, p_failure_reason: null });
      if (error) throw error;
      return { status: "ignored" };
    }
    const entity = event.payload.payment?.entity;
    if (!entity || typeof entity.id !== "string" || !entity.id || typeof entity.order_id !== "string" || !entity.order_id || !Number.isSafeInteger(entity.amount) || typeof entity.currency !== "string") return { status: "invalid_payload" };
    if ((event.event === "payment.captured" && entity.status !== "captured") || (event.event === "payment.failed" && entity.status !== "failed")) return { status: "invalid_payload" };
    const { data: payment, error: lookupError } = await db.from("payments").select("id,tenant_id,subscription_id,provider_order_id,provider_payment_id,amount_minor,currency,status,plan_id,billing_interval,initiated_by_user_id").eq("provider", "razorpay").eq("provider_order_id", entity.order_id).maybeSingle();
    if (lookupError) throw lookupError;
    if (!payment) {
      const { error } = await db.rpc("record_razorpay_webhook_event", { p_event_id: eventId, p_event_type: event.event, p_status: "unmatched", p_payment_id: entity.id, p_order_id: entity.order_id, p_amount: entity.amount, p_currency: entity.currency, p_failure_reason: null });
      if (error) throw error;
      return { status: "unmatched" };
    }
    if (entity.amount !== Number(payment.amount_minor) || entity.currency !== payment.currency) {
      const { error } = await db.rpc("record_razorpay_webhook_event", { p_event_id: eventId, p_event_type: event.event, p_status: "rejected", p_payment_id: entity.id, p_order_id: entity.order_id, p_amount: entity.amount, p_currency: entity.currency, p_failure_reason: "payment_mismatch" });
      if (error) throw error;
      return { status: "rejected" };
    }
    if (event.event === "payment.captured" && !["created", "pending", "authorized", "captured"].includes(payment.status)) {
      const { error } = await db.rpc("record_razorpay_webhook_event", { p_event_id: eventId, p_event_type: event.event, p_status: "rejected", p_payment_id: entity.id, p_order_id: entity.order_id, p_amount: entity.amount, p_currency: entity.currency, p_failure_reason: "payment_state_mismatch" });
      if (error) throw error;
      return { status: "rejected" };
    }
    if (payment.status === "captured" && payment.provider_payment_id !== entity.id) {
      const { error } = await db.rpc("record_razorpay_webhook_event", { p_event_id: eventId, p_event_type: event.event, p_status: "rejected", p_payment_id: entity.id, p_order_id: entity.order_id, p_amount: entity.amount, p_currency: entity.currency, p_failure_reason: "payment_state_mismatch" });
      if (error) throw error;
      return { status: "rejected" };
    }
    const args = { p_event_id: eventId, p_event_type: event.event, p_status: "processed", p_payment_id: entity.id, p_order_id: entity.order_id, p_amount: entity.amount, p_currency: entity.currency, p_failure_reason: event.event === "payment.failed" ? String(entity.error_description || entity.error_reason || "Payment failed").slice(0, 240) : null };
    const { data, error } = await db.rpc("process_razorpay_webhook_event", { ...args, p_payment_record_id: payment.id, p_payment_method: typeof entity.method === "string" ? entity.method.slice(0, 40) : null, p_paid_at: entity.created_at ? new Date(entity.created_at * 1000).toISOString() : new Date().toISOString(), p_customer_id: typeof entity.customer_id === "string" ? entity.customer_id : null });
    if (error) {
      logger.error("Razorpay webhook processing failed", { request_id: requestId, event_id: eventId, event_type: event.event, code: safeErrorCode(error) });
      throw error;
    }
    const result = typeof data === "string" ? JSON.parse(data) : data;
    if (!result?.duplicate && !result?.rejected && !result?.already_processed && event.event === "payment.captured" && payment.status !== "captured") {
      try { await createPaymentNotification(db, payment, "captured", eventId); }
      catch (notificationError) { logger.error("Payment notification could not be recorded", { request_id: requestId, code: safeErrorCode(notificationError) }); }
    }
    if (!result?.duplicate && !result?.rejected && !result?.already_processed && event.event === "payment.failed" && ["created", "pending", "authorized"].includes(payment.status)) {
      try { await createPaymentNotification(db, payment, "failed", eventId); }
      catch (notificationError) { logger.error("Payment failure notification could not be recorded", { request_id: requestId, code: safeErrorCode(notificationError) }); }
    }
    return { status: result?.duplicate ? "duplicate" : "processed", paymentReference: payment.id };
  };
  return { process };
};

const createPaymentNotification = async (db, payment, status, eventId) => {
  const { data: users, error: usersError } = await db.from("users").select("id").eq("tenant_id", payment.tenant_id).eq("is_active", "active");
  if (usersError) throw usersError;
  if (!users?.length) return;
  const success = status === "captured";
  const { error } = await db.from("notifications").upsert(users.map(({ id }) => ({ recipient_type: "restaurant_user", recipient_user_id: id, notification_type: success ? "subscription.payment_succeeded" : "subscription.payment_failed", title: success ? "Subscription updated" : "Payment failed", message: success ? "Your restaurant subscription has been updated successfully." : "Your subscription payment could not be completed. You can retry from billing.", related_resource_type: "payment", related_resource_id: payment.id, action_url: "/subscription", metadata: { plan_id: String(payment.plan_id) }, idempotency_key: success ? `subscription-payment:${payment.id}` : `subscription-payment-failed:${eventId}` })), { onConflict: "recipient_type,recipient_user_id,idempotency_key", ignoreDuplicates: true });
  if (error) throw error;
};
