import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../../db/index.js";
import {
  badRequest,
  conflict,
  forbidden,
  HttpError,
} from "../../utils/httpError.js";
import { emitDomainEvent } from "../domainEvents.service.js";
import { createEntitlementService } from "../entitlement.service.js";
import { createRazorpayProvider } from "./razorpayProvider.js";

const fail = (error) => {
  if (error) throw new Error(error.message);
};
const notFound = () =>
  new HttpError(404, "Payment was not found", "PAYMENT_NOT_FOUND");
const isUuid = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
const safeProviderFailure = (logger, operation, error) =>
  logger.error("Razorpay operation failed", {
    operation,
    code: error?.code || error?.name || "PROVIDER_ERROR",
  });

export const createSubscriptionPaymentService = ({
  db = supabaseAdmin,
  providerFactory = () => createRazorpayProvider(),
  emit = emitDomainEvent,
  logger = console,
  now = () => new Date(),
} = {}) => {
  const entitlements = createEntitlementService({ db, now });
  const currentSubscription = async (tenantId) => {
    const { data, error } = await db
      .from("subscriptions")
      .select(
        "id,tenant_id,plan_id,status,billing_interval,provider_customer_reference,plans!inner(id,name,slug,is_active)",
      )
      .eq("tenant_id", tenantId)
      .in("status", ["trialing", "active", "past_due", "suspended"])
      .limit(2);
    fail(error);
    if (!data?.length)
      throw new HttpError(
        409,
        "There is no active subscription to change",
        "SUBSCRIPTION_NOT_FOUND",
      );
    if (data.length > 1)
      throw new HttpError(
        500,
        "Multiple current subscriptions are configured",
        "SUBSCRIPTION_CONFIGURATION_ERROR",
      );
    return data[0];
  };

  const validateCapacity = async (tenantId, targetPlanId) => {
    const [
      { data: planRows, error: planError },
      { data: overrides, error: overrideError },
      usage,
    ] = await Promise.all([
      db
        .from("plan_entitlements")
        .select("entitlement_key,value")
        .eq("plan_id", targetPlanId),
      db
        .from("tenant_entitlement_overrides")
        .select("entitlement_key,value")
        .eq("tenant_id", tenantId),
      entitlements.getUsage({ tenantId }),
    ]);
    fail(planError);
    fail(overrideError);
    const limits = new Map(
      (planRows || []).map(({ entitlement_key: key, value }) => [key, value]),
    );
    for (const item of overrides || [])
      limits.set(item.entitlement_key, item.value);
    const usageKeys = {
      max_tables: "current_tables",
      max_staff: "current_staff",
      max_locations: "current_locations",
      max_monthly_reservations: "monthly_reservations",
    };
    for (const [limitKey, usageKey] of Object.entries(usageKeys)) {
      const limit = limits.get(limitKey);
      const used = usage.current?.[usageKey];
      if (Number.isInteger(limit) && Number.isInteger(used) && used > limit) {
        throw conflict(
          "Current restaurant usage exceeds the selected plan capacity",
          "DOWNGRADE_REQUIRES_RESOLUTION",
        );
      }
    }
  };

  const assertPlanChangeAllowed = async ({
    tenantId,
    current,
    targetPlan,
    targetPrice,
  }) => {
    if (targetPlan.slug === "enterprise")
      throw forbidden(
        "Enterprise billing is managed by Bookdine",
        "ENTERPRISE_MANAGED_BILLING",
      );
    if (current.plans.slug === "enterprise")
      throw forbidden(
        "Enterprise billing and plan changes are managed by Bookdine",
        "ENTERPRISE_MANAGED_BILLING",
      );
    if (!targetPlan.is_active)
      throw conflict("Selected plan is not available", "PLAN_INACTIVE");
    if (current.plan_id === targetPlan.id) {
      const [{ data: tenant, error: tenantError }, { data: paidPayments, error: paymentError }] = await Promise.all([
        db.from("tenants").select("onboarding_completed").eq("id", tenantId).maybeSingle(),
        db.from("payments").select("id").eq("tenant_id", tenantId).eq("subscription_id", current.id).eq("status", "captured").limit(1),
      ]);
      fail(tenantError); fail(paymentError);
      if (current.status === "trialing" && tenant?.onboarding_completed === false && !paidPayments?.length) return;
      throw conflict("This plan is already active", "PLAN_ALREADY_ACTIVE");
    }
    if (targetPlan.slug === current.plans.slug) return;
    const { data: currentPricing, error } = await db
      .from("plan_pricing")
      .select("amount_minor,currency,is_custom")
      .eq("plan_id", current.plan_id)
      .eq("billing_interval", current.billing_interval)
      .eq("is_active", true)
      .maybeSingle();
    fail(error);
    if (
      currentPricing &&
      !currentPricing.is_custom &&
      Number(targetPrice.amount_minor) <= Number(currentPricing.amount_minor)
    ) {
      throw conflict(
        "Downgrades are not available through checkout. Contact Bookdine to change to a lower plan.",
        "DOWNGRADE_REQUIRES_MANAGED_CHANGE",
      );
    }
    await validateCapacity(tenantId, targetPlan.id);
  };

  const createCheckout = async ({
    tenantId,
    actorId,
    planSlug,
    billingInterval,
    checkoutRequestId,
  }) => {
    if (!tenantId || !actorId)
      throw forbidden("Restaurant access is required", "ROLE_FORBIDDEN");
    if (
      typeof planSlug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(planSlug)
    )
      throw badRequest("plan_slug is invalid", "INVALID_PLAN");
    if (!["monthly", "yearly"].includes(billingInterval))
      throw badRequest(
        "billing_interval must be monthly or yearly",
        "INVALID_BILLING_INTERVAL",
      );
    if (!isUuid(checkoutRequestId))
      throw badRequest(
        "checkout_request_id must be a UUID",
        "INVALID_CHECKOUT_REQUEST_ID",
      );
    const current = await currentSubscription(tenantId);
    const { data: plan, error: planError } = await db
      .from("plans")
      .select("id,name,slug,is_active")
      .eq("slug", planSlug)
      .maybeSingle();
    fail(planError);
    if (!plan) throw new HttpError(404, "Plan was not found", "PLAN_NOT_FOUND");
    if (plan.slug === "enterprise")
      throw forbidden(
        "Enterprise billing is managed by Bookdine",
        "ENTERPRISE_MANAGED_BILLING",
      );
    const { data: pricing, error: priceError } = await db
      .from("plan_pricing")
      .select(
        "amount_minor,currency,is_custom,is_active,provider_price_reference",
      )
      .eq("plan_id", plan.id)
      .eq("billing_interval", billingInterval)
      .maybeSingle();
    fail(priceError);
    if (!pricing?.is_active)
      throw conflict(
        "Pricing is not available for the selected plan",
        "PRICING_UNAVAILABLE",
      );
    if (
      pricing.is_custom ||
      pricing.amount_minor == null ||
      !Number.isSafeInteger(Number(pricing.amount_minor)) ||
      Number(pricing.amount_minor) <= 0
    )
      throw conflict(
        "Pricing is not available for self-service checkout",
        "PRICING_UNAVAILABLE",
      );
    if (pricing.currency !== "INR")
      throw conflict(
        "This currency is not supported by online checkout",
        "CURRENCY_NOT_SUPPORTED",
      );
    await assertPlanChangeAllowed({
      tenantId,
      current,
      targetPlan: plan,
      targetPrice: pricing,
    });

    const existing = await db
      .from("payments")
      .select(
        "id,provider_order_id,amount_minor,currency,status,plan_id,billing_interval",
      )
      .eq("tenant_id", tenantId)
      .eq("checkout_request_id", checkoutRequestId)
      .maybeSingle();
    fail(existing.error);
    const provider = providerFactory();
    if (existing.data?.provider_order_id && existing.data.status !== "failed") {
      return {
        key_id: provider.keyId,
        order_id: existing.data.provider_order_id,
        amount: existing.data.amount_minor,
        currency: existing.data.currency,
        payment_reference: existing.data.id,
        plan: { name: plan.name, slug: plan.slug },
        billing_interval: existing.data.billing_interval,
      };
    }
    const pendingQuery = await db
      .from("payments")
      .select(
        "id,provider_order_id,amount_minor,currency,status,billing_interval",
      )
      .eq("tenant_id", tenantId)
      .eq("subscription_id", current.id)
      .eq("plan_id", plan.id)
      .eq("billing_interval", billingInterval)
      .in("status", ["created", "pending", "authorized"])
      .limit(1)
      .maybeSingle();
    fail(pendingQuery.error);
    if (pendingQuery.data?.provider_order_id) {
      return {
        key_id: provider.keyId,
        order_id: pendingQuery.data.provider_order_id,
        amount: pendingQuery.data.amount_minor,
        currency: pendingQuery.data.currency,
        payment_reference: pendingQuery.data.id,
        plan: { name: plan.name, slug: plan.slug },
        billing_interval: pendingQuery.data.billing_interval,
      };
    }
    if (pendingQuery.data)
      throw conflict(
        "Checkout is already being prepared. Retry shortly.",
        "CHECKOUT_IN_PROGRESS",
      );

    const paymentId = existing.data?.id || randomUUID();
    if (!existing.data) {
      const { error: insertError } = await db.from("payments").insert({
        id: paymentId,
        tenant_id: tenantId,
        subscription_id: current.id,
        amount: Number(pricing.amount_minor) / 100,
        amount_minor: Number(pricing.amount_minor),
        currency: pricing.currency,
        provider: "razorpay",
        status: "created",
        payment_type: "upgrade",
        plan_id: plan.id,
        billing_interval: billingInterval,
        checkout_request_id: checkoutRequestId,
        initiated_by_user_id: actorId,
        description: `${plan.name} ${billingInterval} subscription`,
        metadata: { mode: provider.mode },
      });
      if (insertError?.code === "23505") {
        const { data: raced, error } = await db
          .from("payments")
          .select(
            "id,provider_order_id,amount_minor,currency,status,billing_interval",
          )
          .eq("tenant_id", tenantId)
          .eq("checkout_request_id", checkoutRequestId)
          .maybeSingle();
        fail(error);
        if (raced?.provider_order_id)
          return {
            key_id: provider.keyId,
            order_id: raced.provider_order_id,
            amount: raced.amount_minor,
            currency: raced.currency,
            payment_reference: raced.id,
            plan: { name: plan.name, slug: plan.slug },
            billing_interval: raced.billing_interval,
          };
        throw conflict(
          "Checkout is already being prepared. Retry shortly.",
          "CHECKOUT_IN_PROGRESS",
        );
      }
      fail(insertError);
      await emit({
        actorType: "restaurant_user",
        actorId,
        tenantId,
        action: "billing.checkout.initiated",
        operation: "CREATE",
        resourceType: "payment",
        resourceId: paymentId,
        after: {
          plan_slug: plan.slug,
          billing_interval: billingInterval,
          amount_minor: pricing.amount_minor,
          currency: pricing.currency,
          provider: "razorpay",
        },
      });
    }
    try {
      const receipt = `bd_${paymentId.replaceAll("-", "")}`;
      let order;
      try {
        order = await provider.createOrder({
          amount: Number(pricing.amount_minor),
          currency: pricing.currency,
          receipt,
          notes: {
            bookdine_payment_id: paymentId,
            plan_slug: plan.slug,
            billing_interval: billingInterval,
          },
        });
      } catch (providerError) {
        // Razorpay treats receipt as an idempotency reference; recover an order created before a network retry.
        const matches = await provider.findOrdersByReceipt?.(receipt);
        order = matches?.items?.[0];
        if (!order) throw providerError;
      }
      if (
        !order?.id ||
        Number(order.amount) !== Number(pricing.amount_minor) ||
        order.currency !== pricing.currency
      )
        throw new Error(
          "Provider order response did not match requested amount",
        );
      const { error: updateError } = await db
        .from("payments")
        .update({ provider_order_id: order.id, status: "pending" })
        .eq("id", paymentId)
        .eq("tenant_id", tenantId);
      fail(updateError);
      return {
        key_id: provider.keyId,
        order_id: order.id,
        amount: Number(pricing.amount_minor),
        currency: pricing.currency,
        payment_reference: paymentId,
        plan: { name: plan.name, slug: plan.slug },
        billing_interval: billingInterval,
      };
    } catch (error) {
      safeProviderFailure(logger, "create_order", error);
      throw new HttpError(
        502,
        "Checkout could not be started. Please retry.",
        "CHECKOUT_CREATION_FAILED",
      );
    }
  };

  const verifyCheckout = async ({
    tenantId,
    actorId,
    orderId,
    paymentId,
    signature,
  }) => {
    if (!tenantId || !actorId)
      throw forbidden("Restaurant access is required", "ROLE_FORBIDDEN");
    if (
      typeof orderId !== "string" ||
      typeof paymentId !== "string" ||
      typeof signature !== "string" ||
      !/^[A-Za-z0-9_-]{8,100}$/.test(orderId) ||
      !/^[A-Za-z0-9_-]{8,100}$/.test(paymentId) ||
      !/^[a-f0-9]{64}$/i.test(signature)
    )
      throw badRequest(
        "Payment verification details are invalid",
        "INVALID_PAYMENT_RESULT",
      );
    const { data: record, error } = await db
      .from("payments")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("provider", "razorpay")
      .eq("provider_order_id", orderId)
      .maybeSingle();
    fail(error);
    if (!record) throw notFound();
    if (record.status === "captured") {
      if (record.provider_payment_id !== paymentId)
        throw conflict(
          "This checkout was already completed with another payment",
          "PAYMENT_ALREADY_PROCESSED",
        );
      return {
        status: "captured",
        already_processed: true,
        payment_reference: record.id,
      };
    }
    const provider = providerFactory();
    const auditFailure = (reason) =>
      emit({
        actorType: "restaurant_user",
        actorId,
        tenantId,
        action: "billing.payment.verification_failed",
        operation: "UPDATE",
        resourceType: "payment",
        resourceId: record.id,
        after: { reason, provider_order_id: orderId },
      });
    let validSignature = false;
    try {
      validSignature = provider.verifyPayment(orderId, paymentId, signature);
    } catch (providerError) {
      safeProviderFailure(logger, "verify_signature", providerError);
    }
    if (!validSignature) {
      await auditFailure("signature_mismatch");
      throw new HttpError(
        400,
        "Payment could not be verified",
        "PAYMENT_SIGNATURE_INVALID",
      );
    }
    let order;
    let payment;
    let orderPayments;
    try {
      [order, payment, orderPayments] = await Promise.all([
        provider.fetchOrder(orderId),
        provider.fetchPayment(paymentId),
        provider.fetchOrderPayments(orderId),
      ]);
    } catch (providerError) {
      safeProviderFailure(logger, "fetch_payment", providerError);
      throw new HttpError(
        503,
        "Payment verification is temporarily unavailable. You can safely retry.",
        "PAYMENT_VERIFICATION_UNAVAILABLE",
      );
    }
    const attachedPayment = orderPayments?.items?.some(
      (item) => item.id === paymentId,
    );
    if (
      order.id !== record.provider_order_id ||
      payment.id !== paymentId ||
      payment.order_id !== record.provider_order_id ||
      !attachedPayment
    ) {
      await auditFailure("order_or_payment_mismatch");
      throw new HttpError(
        400,
        "Payment does not belong to this checkout",
        "PAYMENT_ORDER_MISMATCH",
      );
    }
    if (
      Number(order.amount) !== Number(record.amount_minor) ||
      Number(payment.amount) !== Number(record.amount_minor)
    ) {
      await auditFailure("amount_mismatch");
      throw new HttpError(
        400,
        "Payment amount does not match this checkout",
        "PAYMENT_AMOUNT_MISMATCH",
      );
    }
    if (
      order.currency !== record.currency ||
      payment.currency !== record.currency
    ) {
      await auditFailure("currency_mismatch");
      throw new HttpError(
        400,
        "Payment currency does not match this checkout",
        "PAYMENT_CURRENCY_MISMATCH",
      );
    }
    if (payment.status !== "captured" || order.status !== "paid") {
      if (payment.status === "failed") {
        await db
          .from("payments")
          .update({
            failure_reason: String(
              payment.error_description || "Provider payment failed",
            ).slice(0, 240),
          })
          .eq("id", record.id)
          .eq("tenant_id", tenantId);
        await emit({
          actorType: "restaurant_user",
          actorId,
          tenantId,
          action: "billing.payment.attempt_failed",
          operation: "UPDATE",
          resourceType: "payment",
          resourceId: record.id,
          after: {
            provider_order_id: orderId,
            provider_payment_id: paymentId,
            attempt_status: "failed",
          },
        });
        return {
          status: "failed",
          already_processed: false,
          payment_reference: record.id,
        };
      }
      return {
        status: payment.status === "authorized" ? "authorized" : "pending",
        already_processed: false,
        payment_reference: record.id,
      };
    }
    let result;
    try {
      const { data, error: rpcError } = await db.rpc(
        "complete_razorpay_subscription_payment",
        {
          p_payment_id: record.id,
          p_provider_payment_id: payment.id,
          p_payment_method: payment.method || null,
          p_paid_at: payment.created_at
            ? new Date(payment.created_at * 1000).toISOString()
            : now().toISOString(),
          p_customer_id: payment.customer_id || null,
        },
      );
      fail(rpcError);
      result = typeof data === "string" ? JSON.parse(data) : data;
    } catch (databaseError) {
      logger.error("Verified payment could not be committed to Bookdine", {
        code: databaseError?.code || databaseError?.name || "DATABASE_ERROR",
        paymentReference: record.id,
      });
      await emit({
        actorType: "restaurant_user",
        actorId,
        tenantId,
        action: "billing.payment.reconciliation_pending",
        operation: "UPDATE",
        resourceType: "payment",
        resourceId: record.id,
        after: {
          reason: "database_commit_pending",
          provider_order_id: orderId,
        },
      });
      throw new HttpError(
        503,
        "Payment was received and is being reconciled. Refresh or retry verification shortly.",
        "PAYMENT_RECONCILIATION_PENDING",
      );
    }
    if (!result?.already_processed) {
      try {
        await createSuccessNotifications({
          db,
          tenantId,
          paymentReference: record.id,
          planId: record.plan_id,
        });
      } catch (notificationError) {
        logger.error("Payment notification could not be recorded", {
          code:
            notificationError?.code ||
            notificationError?.name ||
            "NOTIFICATION_ERROR",
        });
      }
    }
    return {
      status: "captured",
      already_processed: Boolean(result?.already_processed),
      payment_reference: record.id,
    };
  };

  return { createCheckout, verifyCheckout };
};

const createSuccessNotifications = async ({
  db,
  tenantId,
  paymentReference,
  planId,
}) => {
  const { data: recipients, error: recipientsError } = await db
    .from("users")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("is_active", "active");
  fail(recipientsError);
  if (!recipients?.length) return;
  const { error } = await db.from("notifications").upsert(
    recipients.map(({ id }) => ({
      recipient_type: "restaurant_user",
      recipient_user_id: id,
      notification_type: "subscription.payment_succeeded",
      title: "Subscription updated",
      message: "Your restaurant subscription has been updated successfully.",
      related_resource_type: "payment",
      related_resource_id: paymentReference,
      action_url: "/subscription",
      metadata: { plan_id: String(planId) },
      idempotency_key: `subscription-payment:${paymentReference}`,
    })),
    {
      onConflict: "recipient_type,recipient_user_id,idempotency_key",
      ignoreDuplicates: true,
    },
  );
  if (error) throw error;
};
