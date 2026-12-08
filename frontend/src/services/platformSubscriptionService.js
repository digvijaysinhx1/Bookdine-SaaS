import { platformAdminRequest } from "./platformAdminService.js";

const base = "/subscriptions";
const segment = (value) => encodeURIComponent(value);
export const listPlatformSubscriptions = (token, query) => platformAdminRequest(`${base}?${new URLSearchParams(query)}`, token);
export const getPlatformSubscription = (token, slug) => platformAdminRequest(`${base}/slug/${segment(slug)}`, token);
export const getPlatformPaymentHistory = (token, slug, page = 1, filters = {}) => platformAdminRequest(`${base}/slug/${segment(slug)}/payments?${new URLSearchParams({ page: String(page), page_size: "10", ...filters })}`, token);
export const getPlatformPlans = (token) => platformAdminRequest(`${base}/plans`, token);
export const assignPlatformPlan = (token, slug, body) => platformAdminRequest(`${base}/slug/${segment(slug)}/plan`, token, { method: "PUT", body });
export const updatePlatformStatus = (token, slug, body) => platformAdminRequest(`${base}/slug/${segment(slug)}/status`, token, { method: "PATCH", body });
export const updateEnterprisePricing = (token, slug, body) => platformAdminRequest(`${base}/slug/${segment(slug)}/pricing`, token, { method: "PUT", body });
export const saveTenantEntitlement = (token, slug, key, value) => platformAdminRequest(`${base}/slug/${segment(slug)}/entitlements/${segment(key)}`, token, { method: "PUT", body: { value } });
export const removeTenantEntitlement = (token, slug, key) => platformAdminRequest(`${base}/slug/${segment(slug)}/entitlements/${segment(key)}`, token, { method: "DELETE" });
export const resetTenantEntitlement = (token, slug, key) => platformAdminRequest(`${base}/slug/${segment(slug)}/entitlements/${segment(key)}/reset`, token, { method: "POST", body: {} });
export const savePlanIdentity = (token, id, body) => platformAdminRequest(`${base}/plans/${segment(id)}`, token, { method: "PATCH", body });
export const savePlanPricing = (token, id, body) => platformAdminRequest(`${base}/plans/${segment(id)}/pricing`, token, { method: "PUT", body });
export const savePlanEntitlement = (token, id, key, value) => platformAdminRequest(`${base}/plans/${segment(id)}/entitlements/${segment(key)}`, token, { method: "PUT", body: { value } });
