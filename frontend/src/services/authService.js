import { AUTH_ENDPOINTS } from "../constants/api.js";
import { apiClient } from "../utils/apiClient.js";

export const login = async ({ email, password, rememberMe = false }) => {
  const response = await apiClient(AUTH_ENDPOINTS.login, {
    method: "POST",
    body: { email, password, remember_me: rememberMe },
    skipAuthFailure: true,
  });

  return response.data;
};

export const register = async (body) => {
  const response = await apiClient(AUTH_ENDPOINTS.register, { method: "POST", body, skipAuthFailure: true });
  return response.data;
};

export const logout = async (token, refreshToken) => {
  if (!token) {
    return { message: "Logged out successfully." };
  }

  try {
    const response = await apiClient(AUTH_ENDPOINTS.logout, {
      method: "POST",
      token,
      body: { refresh_token: refreshToken },
      skipAuthFailure: true,
    });
    return response.data;
  } catch {
    return { message: "Logged out locally." };
  }
};

export const refresh = async (refreshToken, accessToken) => {
  const response = await apiClient("/auth/refresh", { method: "POST", body: { refresh_token: refreshToken, access_token: accessToken }, skipAuthFailure: true });
  return response.data;
};
