import { supabaseAdmin } from "../db/index.js";
import { toDatabaseReservationStatus } from "../utils/reservationStatus.js";
import { emitDomainEvent } from "./domainEvents.service.js";

const GRACE_PERIOD_MINUTES = 10;
const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "SEATED", "pending", "confirmed", "seated"];

const toMinutes = (time) => {
  const [hours, minutes] = String(time).slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
};

const dateTimeFromSlot = (date, slot) => {
  const [year, month, day] = String(date).split("-").map(Number);
  const minutes = toMinutes(slot);

  return new Date(year, month - 1, day, Math.floor(minutes / 60), minutes % 60, 0, 0);
};

const addMinutes = (date, minutes) =>
  new Date(date.getTime() + minutes * 60 * 1000);

const getFinalStatus = (reservation, now) => {
  const status = String(reservation.status || "").toUpperCase();
  const start = dateTimeFromSlot(reservation.reservation_date, reservation.start_time);
  const end = dateTimeFromSlot(reservation.reservation_date, reservation.end_time);

  if (status === "SEATED" && now >= end) {
    return "COMPLETED";
  }

  if ((status === "PENDING" || status === "CONFIRMED") && now >= addMinutes(start, GRACE_PERIOD_MINUTES)) {
    return "no_show";
  }

  return null;
};

const updateReservationStatus = async ({ reservation, tenantId, status }) => {
  const { error } = await supabaseAdmin
    .from("reservations")
    .update({ status: toDatabaseReservationStatus(status) })
    .eq("id", reservation.id);

  if (error) {
    throw new Error(error.message);
  }
  await emitDomainEvent({ tenantId, actorType: "system", action: "reservation.status_changed", operation: "SYSTEM", resourceType: "reservation", resourceId: reservation.id, before: { status: String(reservation.status).toLowerCase() }, after: { status: String(status).toLowerCase() }, notification: { type: "reservation.status_changed", title: "Reservation status updated", message: `${reservation.customer_name ? `Reservation for ${reservation.customer_name}` : "A reservation"} was marked ${String(status).toLowerCase().replaceAll("_", " ")}.`, actionUrl: "/dashboard/reservations" } });
  if (["completed", "no_show"].includes(String(status).toLowerCase()) && reservation.tenant_tables?.table_number) await emitDomainEvent({ tenantId, actorType: "system", action: "reservation.table_released", operation: "SYSTEM", resourceType: "table", resourceId: reservation.table_id, before: { status: "reserved" }, after: { status: "available" }, notification: { type: "table.available", title: "Table available again", message: `Table ${reservation.tenant_tables.table_number} is available after the reservation ended.`, actionUrl: "/dashboard/tables" } });
};

export const refreshExpiredReservations = async ({ tenant_id, date } = {}) => {
  if (!tenant_id) {
    return;
  }

  let query = supabaseAdmin
    .from("reservations")
    .select("id, customer_name, table_id, reservation_date, start_time, end_time, status, tenant_tables!inner(tenant_id,table_number)")
    .eq("tenant_tables.tenant_id", tenant_id)
    .in("status", ACTIVE_STATUSES);

  if (date) {
    query = query.eq("reservation_date", date);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  const now = new Date();
  const updates = (data || [])
    .map((reservation) => ({
      reservation,
      tenantId: reservation.tenant_tables.tenant_id,
      status: getFinalStatus(reservation, now),
    }))
    .filter((reservation) => reservation.status);

  for (const update of updates) {
    await updateReservationStatus(update);
  }
};
