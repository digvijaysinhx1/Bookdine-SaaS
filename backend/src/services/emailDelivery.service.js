import { createHash } from "node:crypto";
import { supabaseAdmin } from "../db/index.js";
import { sendTransactionalEmail } from "./emailProvider.service.js";
import { renderReservationEmail } from "./emailTemplates/reservationEmails.js";

const MAX_ATTEMPTS = 8;
const BATCH_SIZE = 10;
const digest = (value) => createHash("sha256").update(String(value)).digest("hex");

export const createEmailDeliveryService = ({ db = supabaseAdmin, send = sendTransactionalEmail, logger = console } = {}) => {
  const enqueue = async ({ tenantId, eventKey, template, recipient, data }) => {
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return;
    const idempotencyKey = digest(`${eventKey}:${template}:${recipient.toLowerCase()}`);
    const { error } = await db.from("email_deliveries").upsert({
      tenant_id: tenantId,
      idempotency_key: idempotencyKey,
      recipient: recipient.toLowerCase(),
      template,
      payload: data,
    }, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (error) throw error;
  };

  const processBatch = async () => {
    const { data: deliveries, error } = await db.rpc("claim_email_deliveries", {
      p_batch_size: BATCH_SIZE,
      p_max_attempts: MAX_ATTEMPTS,
    });
    if (error) throw error;
    await Promise.all((deliveries || []).map(async (delivery) => {
      try {
        const rendered = renderReservationEmail({ template: delivery.template, data: delivery.payload });
        const providerResult = await send({
          to: delivery.recipient,
          ...rendered,
          idempotencyKey: delivery.idempotency_key,
        });
        const { error: updateError } = await db.from("email_deliveries").update({
          status: "sent", sent_at: new Date().toISOString(), provider_message_id: providerResult?.id || null,
          last_error_code: null, leased_until: null,
        }).eq("id", delivery.id);
        if (updateError) throw updateError;
      } catch (error) {
        const retryable = error?.retryable !== false;
        const exhausted = Number(delivery.attempts) >= MAX_ATTEMPTS;
        const status = retryable && !exhausted ? "pending" : "failed";
        const delaySeconds = Math.min(3600, 30 * (2 ** Math.max(0, Number(delivery.attempts) - 1)));
        const { error: updateError } = await db.from("email_deliveries").update({
          status,
          next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
          leased_until: null,
          last_error_code: String(error?.code || error?.name || "EMAIL_DELIVERY_FAILED").slice(0, 80),
        }).eq("id", delivery.id);
        if (updateError) logger.error("Could not update email delivery state", { deliveryId: delivery.id, code: updateError.code || "EMAIL_STATE_UPDATE_FAILED" });
        logger.error("Transactional email delivery failed", { deliveryId: delivery.id, template: delivery.template, retrying: status === "pending", code: error?.code || error?.name || "EMAIL_DELIVERY_FAILED" });
      }
    }));
    return deliveries?.length || 0;
  };

  return { enqueue, processBatch };
};

const deliveryService = createEmailDeliveryService();
export const enqueueEmailDelivery = deliveryService.enqueue;
export const processEmailDeliveryBatch = deliveryService.processBatch;

export const startEmailDeliveryWorker = ({ intervalMs = 15_000, setIntervalFn = setInterval } = {}) => {
  let active = false;
  const poll = async () => {
    if (active) return;
    active = true;
    try {
      for (let batch = 0; batch < 5; batch += 1) {
        if ((await processEmailDeliveryBatch()) < BATCH_SIZE) break;
      }
    } catch (error) {
      console.error("Could not process transactional email outbox", { code: error?.code || error?.name || "EMAIL_OUTBOX_FAILED" });
    } finally { active = false; }
  };
  void poll();
  return setIntervalFn(() => { void poll(); }, intervalMs);
};
