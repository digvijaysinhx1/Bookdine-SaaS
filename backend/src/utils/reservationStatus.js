const VALID_RESERVATION_STATUSES = new Set([
  "pending",
  "confirmed",
  "completed",
  "seated",
  "cancelled",
  "no_show",
]);

export const toDatabaseReservationStatus = (status) => {
  const value = String(status || "").trim().toLowerCase();
  if (!VALID_RESERVATION_STATUSES.has(value)) {
    throw new Error(`Unsupported reservation status: ${value || "(empty)"}`);
  }
  return value;
};
