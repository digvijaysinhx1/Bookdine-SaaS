import { apiClient } from "../utils/apiClient.js";

export const getSubscription = (token) => apiClient("/subscription", { token });
export const getEntitlements = (token) => apiClient("/subscription/entitlements", { token });
export const getSubscriptionUsage = (token) => apiClient("/subscription/usage", { token });
export const getPaymentHistory = (token, page = 1) => apiClient(`/subscription/payments?page=${page}&page_size=10`, { token });
export const getSubscriptionHistory = (token, page = 1) => apiClient(`/subscription/history?page=${page}&page_size=10`, { token });
export const getPublicPlans = () => apiClient("/public/plans", { skipAuthFailure: true });
export const createSubscriptionCheckout = (token, body) => apiClient("/subscription/checkout", { token, method: "POST", body });
export const verifySubscriptionPayment = (token, body) => apiClient("/subscription/payments/verify", { token, method: "POST", body });
