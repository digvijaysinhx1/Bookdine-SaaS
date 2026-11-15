import { apiClient } from "../utils/apiClient.js";

export const getAnalyticsOverview = async (token, filters = {}) => {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value != null && value !== ""));
  const response = await apiClient(`/analytics/overview?${params.toString()}`, { token });
  return response.data;
};
