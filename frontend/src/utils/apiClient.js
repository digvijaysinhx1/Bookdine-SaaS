import { API_BASE_URL } from "../constants/api.js";
import { ApiError } from "./errorMapper.js";

let authFailureHandler = null;
let authTokenProvider = null;

export const setAuthFailureHandler = (handler) => {
  authFailureHandler = handler;
};

export const setAuthTokenProvider = (provider) => { authTokenProvider = provider; };

const AUTH_FAILURE_CODES = new Set([
  "TOKEN_EXPIRED",
  "INVALID_TOKEN",
  "STALE_TOKEN",
  "USER_NOT_FOUND",
  "INVALID_TOKEN_TYPE",
  "INVALID_TOKEN_CLAIMS",
  "SESSION_MAX_AGE_EXCEEDED",
  "INVALID_SESSION_CLAIMS",
]);

const buildUrl = (endpoint) => {
  const base = API_BASE_URL.replace(/\/$/, "");
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  return `${base}${path}`;
};

export const apiClient = async (
  endpoint,
  { method = "GET", body, token, headers = {}, skipAuthFailure = false } = {}
) => {
  const requestHeaders = {
    "Content-Type": "application/json",
    ...headers,
  };

  const currentToken = token && authTokenProvider ? await authTokenProvider(token) : token;
  if (currentToken) {
    requestHeaders.Authorization = `Bearer ${currentToken}`;
  }

  const sendRequest = async () => {
    try {
      return await fetch(buildUrl(endpoint), {
        method,
        headers: requestHeaders,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError("Network request failed", {
        isNetworkError: true,
        code: "NETWORK_ERROR",
      });
    }
  };
  const readPayload = async (response) => {
    try { return await response.json(); }
    catch { return null; }
  };

  let response = await sendRequest();
  let payload = await readPayload(response);

  if (!skipAuthFailure && response.status === 401 && payload?.error?.code === "TOKEN_EXPIRED" && currentToken && authTokenProvider) {
    const refreshedToken = await authTokenProvider(currentToken);
    if (refreshedToken && refreshedToken !== currentToken) {
      requestHeaders.Authorization = `Bearer ${refreshedToken}`;
      response = await sendRequest();
      payload = await readPayload(response);
    }
  }

  if (!response.ok) {
    const code = payload?.error?.code;
    const message = payload?.error?.message || "Request failed";

    if (
      !skipAuthFailure &&
      response.status === 401 &&
      code &&
      AUTH_FAILURE_CODES.has(code) &&
      typeof authFailureHandler === "function"
    ) {
      authFailureHandler(code);
    }

    throw new ApiError(message, {
      status: response.status,
      code,
    });
  }

  return payload;
};
