import { apiClient } from "../utils/apiClient.js";

export const getOnboardingStatus = (token) => apiClient("/onboarding/status", { token });
export const saveRestaurant = (token, body) => apiClient("/onboarding/restaurant", { token, method: "PUT", body });
export const saveHours = (token, hours) => apiClient("/onboarding/hours", { token, method: "PUT", body: { hours } });
export const saveBookingSettings = (token, body) => apiClient("/onboarding/settings", { token, method: "PUT", body });
export const completeOnboarding = (token) => apiClient("/onboarding/complete", { token, method: "POST", body: {} });
