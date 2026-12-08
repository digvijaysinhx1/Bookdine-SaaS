import { apiClient } from "../utils/apiClient.js";

export const getWidgetRestaurant = async (slug) =>
  (await apiClient(`/public/restaurants/${encodeURIComponent(slug)}`)).data;
export const getWidgetSlots = async (slug, { date, guests }) => {
  const query = new URLSearchParams({ date, guests: String(guests) });
  return (
    await apiClient(
      `/public/restaurants/${encodeURIComponent(slug)}/slots?${query}`,
    )
  ).data;
};
export const requestWidgetOtp = async (slug, { email, phone_number }) =>
  (
    await apiClient(`/public/restaurants/${encodeURIComponent(slug)}/otp`, {
      method: "POST",
      body: { email, phone_number },
    })
  ).data;
export const createWidgetBooking = async (slug, data) =>
  (
    await apiClient(
      `/public/restaurants/${encodeURIComponent(slug)}/bookings`,
      { method: "POST", body: data },
    )
  ).data;
export const requestManagementOtp = async (slug, data) =>
  (
    await apiClient(
      `/public/restaurants/${encodeURIComponent(slug)}/manage/otp`,
      { method: "POST", body: data },
    )
  ).data;
export const manageReservation = async (slug, data) =>
  (
    await apiClient(`/public/restaurants/${encodeURIComponent(slug)}/manage`, {
      method: "POST",
      body: data,
    })
  ).data;

export const verifyManagementOtp = async (slug, data) => (await apiClient(`/public/restaurants/${encodeURIComponent(slug)}/manage/verify`, { method: "POST", body: data })).data;
export const getManagedReservation = async (slug, token) => (await apiClient(`/public/restaurants/${encodeURIComponent(slug)}/manage`, { token })).data;
export const updateManagedReservation = async (slug, token, reservation) => (await apiClient(`/public/restaurants/${encodeURIComponent(slug)}/manage`, { method: "PATCH", token, body: { reservation } })).data;
export const cancelManagedReservation = async (slug, token) => (await apiClient(`/public/restaurants/${encodeURIComponent(slug)}/manage`, { method: "DELETE", token })).data;
export const revokeManagementSession = async (slug, token) => apiClient(`/public/restaurants/${encodeURIComponent(slug)}/manage/revoke`, { method: "POST", token });
