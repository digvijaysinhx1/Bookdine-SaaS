import * as service from "../services/subscription.service.js";
import { createSubscriptionPaymentService } from "../services/payment/subscriptionPayment.service.js";

const paymentService = createSubscriptionPaymentService();

const wrap = (fn) => async (req, res, next) => {
  try {
    res.json({ success: true, data: await fn(req) });
  } catch (error) {
    next(error);
  }
};
export const current = wrap((req) =>
  service.getTenantSubscription({ tenantId: req.tenant_id }),
);
export const entitlements = wrap((req) =>
  service.getEffectiveEntitlements({ tenantId: req.tenant_id }),
);
export const usage = wrap((req) =>
  service.getUsage({ tenantId: req.tenant_id }),
);
export const paymentHistory = wrap((req) => service.listPaymentHistory({ tenantId: req.tenant_id, page: req.query.page, pageSize: req.query.page_size, status: req.query.status, from: req.query.from, to: req.query.to }));
export const subscriptionHistory = wrap((req) => service.listSubscriptionHistory({ tenantId: req.tenant_id, page: req.query.page, pageSize: req.query.page_size }));
export const createCheckout = wrap((req) =>
  paymentService.createCheckout({
    tenantId: req.tenant_id,
    actorId: req.user.id,
    planSlug: req.body.plan_slug,
    billingInterval: req.body.billing_interval,
    checkoutRequestId: req.body.checkout_request_id,
  }),
);
export const verifyPayment = wrap((req) =>
  paymentService.verifyCheckout({
    tenantId: req.tenant_id,
    actorId: req.user.id,
    orderId: req.body.razorpay_order_id,
    paymentId: req.body.razorpay_payment_id,
    signature: req.body.razorpay_signature,
  }),
);
export const publicPlans = wrap(() => service.getPlans());

export const plans = wrap(() => service.listPlans());
export const platformSubscriptionList = wrap((req) =>
  service.listPlatformSubscriptions({
    search: req.query.search,
    plan: req.query.plan,
    status: req.query.status,
    enterprise: req.query.enterprise === "true",
    page: req.query.page,
    pageSize: req.query.page_size,
  }),
);
export const platformSubscriptionBySlug = wrap((req) =>
  service.getPlatformSubscriptionBySlug(req.params.slug),
);
export const platformPaymentHistory = wrap(async (req) => service.listPaymentHistory({ tenantId: await service.resolveTenantIdBySlug(req.params.slug), page: req.query.page, pageSize: req.query.page_size, status: req.query.status, from: req.query.from, to: req.query.to }));
export const plan = wrap((req) =>
  service.getPlan({ planId: req.params.planId }),
);
export const createPlan = wrap((req) =>
  service.createPlan({ actorId: req.platformAdmin.id, plan: req.body }),
);
export const updatePlan = wrap((req) =>
  service.updatePlan({
    actorId: req.platformAdmin.id,
    planId: req.params.planId,
    changes: req.body,
  }),
);
export const pricing = wrap((req) =>
  service.setPricing({
    actorId: req.platformAdmin.id,
    planId: req.params.planId,
    billingInterval: req.body.billing_interval,
    amountMinor: req.body.amount_minor,
    currency: req.body.currency,
    isCustom: req.body.is_custom,
    isActive: req.body.is_active,
    providerPriceReference: req.body.provider_price_reference,
  }),
);
export const planEntitlement = wrap((req) =>
  service.setPlanEntitlement({
    actorId: req.platformAdmin.id,
    planId: req.params.planId,
    entitlementKey: req.params.entitlementKey,
    value: req.body.value,
  }),
);
export const tenant = wrap((req) =>
  service.getPlatformSubscription({ tenantId: req.params.tenantId }),
);
export const assign = wrap((req) =>
  service.assignPlan({
    actorId: req.platformAdmin.id,
    tenantId: req.params.tenantId,
    planSlug: req.body.plan_slug,
    status: req.body.status,
    billingInterval: req.body.billing_interval,
    currentPeriodStart: req.body.current_period_start,
    currentPeriodEnd: req.body.current_period_end,
    agreedPriceAmountMinor: req.body.agreed_price_amount_minor,
    agreedPriceCurrency: req.body.agreed_price_currency,
  }),
);
export const state = wrap((req) =>
  service.updateSubscriptionState({
    actorId: req.platformAdmin.id,
    tenantId: req.params.tenantId,
    subscriptionId: req.params.subscriptionId,
    status: req.body.status,
  }),
);
export const subscriptionPricing = wrap((req) =>
  service.setSubscriptionPricing({
    actorId: req.platformAdmin.id,
    tenantId: req.params.tenantId,
    subscriptionId: req.params.subscriptionId,
    amountMinor: req.body.amount_minor,
    currency: req.body.currency,
  }),
);
export const override = wrap((req) =>
  service.setTenantOverride({
    actorId: req.platformAdmin.id,
    tenantId: req.params.tenantId,
    entitlementKey: req.params.entitlementKey,
    value: req.body.value,
  }),
);
export const removeOverride = wrap((req) =>
  service.removeTenantOverride({
    actorId: req.platformAdmin.id,
    tenantId: req.params.tenantId,
    entitlementKey: req.params.entitlementKey,
  }),
);
export const resetOverride = wrap((req) =>
  service.removeTenantOverride({
    actorId: req.platformAdmin.id,
    tenantId: req.params.tenantId,
    entitlementKey: req.params.entitlementKey,
    reset: true,
  }),
);
export const assignBySlug = wrap(async (req) =>
  service.assignPlan({
    actorId: req.platformAdmin.id,
    tenantId: await service.resolveTenantIdBySlug(req.params.slug),
    planSlug: req.body.plan_slug,
    status: req.body.status,
    billingInterval: req.body.billing_interval,
    currentPeriodStart: req.body.current_period_start,
    currentPeriodEnd: req.body.current_period_end,
    agreedPriceAmountMinor: req.body.agreed_price_amount_minor,
    agreedPriceCurrency: req.body.agreed_price_currency,
  }),
);
export const stateBySlug = wrap(async (req) =>
  service.updateSubscriptionState({
    actorId: req.platformAdmin.id,
    tenantId: await service.resolveTenantIdBySlug(req.params.slug),
    subscriptionId: req.body.subscription_id,
    status: req.body.status,
  }),
);
export const pricingBySlug = wrap(async (req) =>
  service.setSubscriptionPricing({
    actorId: req.platformAdmin.id,
    tenantId: await service.resolveTenantIdBySlug(req.params.slug),
    subscriptionId: req.body.subscription_id,
    amountMinor: req.body.amount_minor,
    currency: req.body.currency,
  }),
);
export const overrideBySlug = wrap(async (req) =>
  service.setTenantOverride({
    actorId: req.platformAdmin.id,
    tenantId: await service.resolveTenantIdBySlug(req.params.slug),
    entitlementKey: req.params.entitlementKey,
    value: req.body.value,
  }),
);
export const removeOverrideBySlug = wrap(async (req) =>
  service.removeTenantOverride({
    actorId: req.platformAdmin.id,
    tenantId: await service.resolveTenantIdBySlug(req.params.slug),
    entitlementKey: req.params.entitlementKey,
  }),
);
export const resetOverrideBySlug = wrap(async (req) =>
  service.removeTenantOverride({
    actorId: req.platformAdmin.id,
    tenantId: await service.resolveTenantIdBySlug(req.params.slug),
    entitlementKey: req.params.entitlementKey,
    reset: true,
  }),
);
