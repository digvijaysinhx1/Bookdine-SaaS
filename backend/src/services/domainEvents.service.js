import { createHash } from "node:crypto";
import { supabaseAdmin } from "../db/index.js";
import { createReservationEmailData } from "./emailTemplates/reservationEmails.js";
import { enqueueEmailDelivery } from "./emailDelivery.service.js";
import { getEffectiveEntitlement } from "./entitlement.service.js";

const safeSnapshot = (value) => value && typeof value === "object" ? value : null;

export const createEventIdempotencyKey = ({ event, resourceType, resourceId, before, after }) => {
  const signature = JSON.stringify({ before: safeSnapshot(before), after: safeSnapshot(after) });
  const digest = createHash("sha256").update(signature).digest("hex").slice(0, 24);
  return `${event}:${resourceType}:${resourceId}:${digest}`;
};

const logSideEffectFailure = (kind, error, event, logger = console) => {
  logger.error(`Could not record ${kind} for ${event.action}`, {
    code: error?.code || error?.name || "SIDE_EFFECT_FAILED",
  });
};

export const createDomainEventService = ({ db = supabaseAdmin, enqueueEmail = enqueueEmailDelivery, logger = console, emailConfirmationEnabled = db === supabaseAdmin ? async (tenantId) => (await getEffectiveEntitlement({ tenantId, entitlementKey: "email_confirmation" })).value === true : async () => true } = {}) => {
  const recordAudit = async (event) => {
    const action = event.operation || (event.actorType === "system" ? "SYSTEM" : "UPDATE");
    const payload = {
      tenant_id: event.tenantId || null,
      user_id: event.actorType === "restaurant_user" ? event.actorId || null : null,
      actor_platform_admin_id: event.actorType === "platform_admin" ? event.actorId || null : null,
      actor_type: event.actorType || "system",
      action,
      event_action: event.action,
      entity_type: event.resourceType,
      entity_id_uuid: /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(String(event.resourceId || "")) ? event.resourceId : null,
      entity_id_bigint: /^\d+$/.test(String(event.resourceId || "")) ? Number(event.resourceId) : null,
      resource_type: event.resourceType,
      resource_id: event.resourceId == null ? null : String(event.resourceId),
      old_values: safeSnapshot(event.before),
      new_values: safeSnapshot(event.after),
      before_data: safeSnapshot(event.before),
      after_data: safeSnapshot(event.after),
      metadata: event.metadata || {},
    };
    const { error } = await db.from("audit_logs").insert(payload);
    if (error) throw error;
  };

  const createNotification = async (recipientType, recipientId, event) => {
    if (!recipientId || !event.notification) return;
    const idempotencyKey = createEventIdempotencyKey({
      event: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      before: event.before,
      after: event.after,
    });
    const { error } = await db.from("notifications").upsert({
      recipient_type: recipientType,
      recipient_user_id: recipientId,
      notification_type: event.notification.type,
      title: event.notification.title,
      message: event.notification.message,
      related_resource_type: event.resourceType || null,
      related_resource_id: event.resourceId == null ? null : String(event.resourceId),
      action_url: event.notification.actionUrl || null,
      metadata: event.notification.metadata || {},
      idempotency_key: idempotencyKey,
    }, { onConflict: "recipient_type,recipient_user_id,idempotency_key", ignoreDuplicates: true });
    if (error) throw error;
  };

  const notifyRestaurant = async (tenantId, event) => {
    if (!tenantId || !event.notification) return;
    const { data: recipients, error } = await db.from("users").select("id").eq("tenant_id", tenantId).eq("is_active", "active");
    if (error) throw error;
    const results = await Promise.allSettled((recipients || []).map(({ id }) => createNotification("restaurant_user", id, event)));
    for (const result of results) if (result.status === "rejected") logSideEffectFailure("notification", result.reason, event);
  };

  const notifyPlatformAdmins = async (event) => {
    if (!event.notification) return;
    const { data: recipients, error } = await db.from("platform_admins").select("id").eq("is_active", true);
    if (error) throw error;
    const results = await Promise.allSettled((recipients || []).map(({ id }) => createNotification("platform_admin", id, event)));
    for (const result of results) if (result.status === "rejected") logSideEffectFailure("notification", result.reason, event);
  };

  const queueReservationEmails = async (event) => {
    if (!event.reservationEmail || !event.tenantId || !["reservation.created", "reservation.updated", "reservation.cancelled"].includes(event.action)) return;
    const { data: restaurant, error } = await db.from("tenants")
      .select("id,name,slug,email,phone,address,email_confirmation")
      .eq("id", event.tenantId).maybeSingle();
    if (error) throw error;
    if (!restaurant) return;
    const reservation = event.reservationEmail;
    const emailData = createReservationEmailData({ reservation, restaurant, publicAppUrl: process.env.PUBLIC_APP_URL });
    const eventKey = createEventIdempotencyKey({ event: event.action, resourceType: "reservation", resourceId: event.resourceId, before: event.before, after: event.after });
    const customerTemplate = ({
      "reservation.created": "reservation.confirmed",
      "reservation.updated": "reservation.updated",
      "reservation.cancelled": "reservation.cancelled",
    })[event.action];
    let planEmailEnabled = false;
    try { planEmailEnabled = await emailConfirmationEnabled(event.tenantId); }
    catch (emailEntitlementError) { logSideEffectFailure("email entitlement lookup", emailEntitlementError, event, logger); }
    const customerConfirmationEnabled = planEmailEnabled && (event.action !== "reservation.created" || restaurant.email_confirmation !== false);
    if (customerConfirmationEnabled && reservation.customer_email) {
      await enqueueEmail({ tenantId: event.tenantId, eventKey, template: customerTemplate, recipient: reservation.customer_email, data: emailData });
    }
    const restaurantTemplate = ({
      "reservation.created": "restaurant.reservation.created",
      "reservation.updated": "restaurant.reservation.updated",
      "reservation.cancelled": "restaurant.reservation.cancelled",
    })[event.action];
    // tenants.email is the owner contact set during restaurant registration. No staff recipients are opted in today.
    if (restaurant.email) await enqueueEmail({ tenantId: event.tenantId, eventKey, template: restaurantTemplate, recipient: restaurant.email, data: emailData });
  };

  const emit = async (event) => {
    try { await recordAudit(event); }
    catch (error) { logSideEffectFailure("audit log", error, event, logger); }
    try {
      if (event.notifyPlatformAdmins) await notifyPlatformAdmins(event);
      else await notifyRestaurant(event.tenantId, event);
    } catch (error) { logSideEffectFailure("notification", error, event, logger); }
    try { await queueReservationEmails(event); }
    catch (error) { logSideEffectFailure("email delivery enqueue", error, event, logger); }
  };

  return { emit };
};

const domainEvents = createDomainEventService();
export const emitDomainEvent = domainEvents.emit;
