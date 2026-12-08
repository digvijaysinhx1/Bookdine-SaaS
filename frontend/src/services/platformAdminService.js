import { apiClient } from "../utils/apiClient.js";

let refreshAdminSession = null;
let adminAuthFailureHandler = null;
export const setPlatformAdminRefreshHandler = (handler) => { refreshAdminSession = handler; };
export const setPlatformAdminAuthFailureHandler = (handler) => { adminAuthFailureHandler = handler; };

export const platformAdminRequest = async (path, token, options = {}) => {
  const request = (requestToken) => apiClient(`/platform-admin${path}`, { ...options, token: requestToken, skipAuthFailure: true });
  try { return await request(token); }
  catch (error) {
    if (["ACCOUNT_INACTIVE", "PLATFORM_ADMIN_REQUIRED", "INVALID_TOKEN", "INVALID_TOKEN_CLAIMS"].includes(error.code)) adminAuthFailureHandler?.(error.code);
    if (error.code !== "TOKEN_EXPIRED" || !token || !refreshAdminSession || path === "/refresh" || path === "/login") throw error;
    const nextToken = await refreshAdminSession(token);
    if (!nextToken) throw error;
    return request(nextToken);
  }
};

export const loginPlatformAdmin = (credentials) =>
  platformAdminRequest("/login", undefined, { method: "POST", body: credentials, skipAuthFailure: true });

export const refreshPlatformAdmin = ({ refresh_token, access_token }) =>
  apiClient("/platform-admin/refresh", { method: "POST", body: { refresh_token, access_token }, skipAuthFailure: true });

export const logoutPlatformAdmin = (refresh_token) =>
  apiClient("/platform-admin/logout", { method: "POST", body: { refresh_token }, skipAuthFailure: true });

export const getPlatformBillingSummary = (token, filters = {}) => platformAdminRequest(`/billing/summary?${new URLSearchParams(filters)}`, token);
export const getPlatformBillingPayments = (token, filters = {}) => platformAdminRequest(`/billing/payments?${new URLSearchParams(filters)}`, token);
export const getPlatformBillingActivity = (token, filters = {}) => platformAdminRequest(`/billing/activity?${new URLSearchParams(filters)}`, token);
