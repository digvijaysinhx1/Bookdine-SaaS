import { supabaseAdmin } from "../db/index.js";
import * as availabilityService from "./availability.service.js";
import { badRequest, conflict, HttpError } from "../utils/httpError.js";
import { refreshExpiredReservations } from "./reservationStatus.service.js";
import { buildReservationInsertPayload } from "./reservationPayload.js";
import { toDatabaseReservationStatus } from "../utils/reservationStatus.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { assertFeatureEnabled, assertLimitAllowsIncrement, getMonthlyReservationUsage } from "./entitlement.service.js";

const RESERVATION_DURATION_MINUTES = 90;
const CANCELLATION_WINDOW_MINUTES = 60;
const GRACE_PERIOD_MINUTES = 10;
const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "SEATED", "pending", "confirmed", "seated"];
const TERMINAL_STATUSES = ["COMPLETED", "NO_SHOW", "CANCELLED"];
const RESERVATION_COLUMNS = [
  "id",
  "customer_reference",
  "table_id",
  "customer_name",
  "customer_phone",
  "customer_email",
  "guests",
  "reservation_date",
  "start_time",
  "end_time",
  "status",
  "source",
  "special_note",
  "created_by",
  "created_at",
  "updated_at",
  "tenant_tables!inner(tenant_id, table_number)",
].join(", ");

const requireTenant = (tenant_id) => {
  if (!tenant_id) {
    throw new HttpError(
      401,
      "Authenticated user is missing tenant context",
      "TENANT_REQUIRED"
    );
  }
};

const notFound = () =>
  new HttpError(404, "Reservation was not found", "RESERVATION_NOT_FOUND");

const parseDateParts = (date) => date.split("-").map(Number);

const toMinutes = (time) => {
  const [hours, minutes] = String(time).slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
};

const formatTime = (minutes) => {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mins = String(minutes % 60).padStart(2, "0");
  return `${hours}:${mins}`;
};

const auditReservation = (reservation) => ({
  guest_name: reservation.customer_name,
  guests: reservation.guests,
  date: reservation.reservation_date,
  slot: String(reservation.start_time || "").slice(0, 5),
  end_time: String(reservation.end_time || "").slice(0, 5),
  status: String(reservation.status || "").toLowerCase(),
  source: reservation.source,
  table_number: reservation.tenant_tables?.table_number || reservation.tenant_tables?.[0]?.table_number || null,
  special_note_present: Boolean(reservation.special_note),
});

const formatLocalDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getMaximumSuitableCapacity = (guests) => (guests === 1 ? 4 : guests * 2);

const dateTimeFromSlot = (date, slot) => {
  const [year, month, day] = parseDateParts(date);
  const minutes = toMinutes(slot);

  return new Date(
    year,
    month - 1,
    day,
    Math.floor(minutes / 60),
    minutes % 60,
    0,
    0
  );
};

const addMinutes = (date, minutes) =>
  new Date(date.getTime() + minutes * 60 * 1000);

const buildReservationDateTime = (reservation, field) => {
  const time = field === "start" ? reservation.start_time : reservation.end_time;
  return dateTimeFromSlot(reservation.reservation_date, time).toISOString();
};

export const assertCustomerManagementWindow = ({ actorType, reservation, now = new Date() }) => {
  if (actorType !== "customer") return;
  const updateClosesAt = addMinutes(new Date(buildReservationDateTime(reservation, "start")), -CANCELLATION_WINDOW_MINUTES);
  if (now > updateClosesAt) {
    throw conflict("Reservations can only be updated up to 1 hour before reservation time", "UPDATE_WINDOW_CLOSED");
  }
};

export const isSuitableTableForParty = (table, guests) =>
  Boolean(table && table.status === "available" && table.capacity >= guests && table.capacity < getMaximumSuitableCapacity(guests));

export const assertTableAssignmentAvailable = ({ table, guests, overlaps = [] }) => {
  if (!isSuitableTableForParty(table, guests)) throw badRequest("Selected table cannot accommodate this party", "INVALID_TABLE_ASSIGNMENT");
  if (overlaps.some((item) => String(item.table_id) === String(table.id))) {
    throw conflict("Selected table is already assigned during this reservation", "TABLE_UNAVAILABLE");
  }
};

export const normalizeReservation = (reservation) => ({
  id: reservation.id,
  guest_name: reservation.customer_name,
  phone_number: reservation.customer_phone,
  email: reservation.customer_email,
  guests: reservation.guests,
  date: reservation.reservation_date,
  slot: String(reservation.start_time || "").slice(0, 5),
  reservation_start: buildReservationDateTime(reservation, "start"),
  reservation_end: buildReservationDateTime(reservation, "end"),
  table_number: reservation.tenant_tables?.table_number || reservation.tenant_tables?.[0]?.table_number || null,
  source: reservation.source,
  status: String(reservation.status || "").toUpperCase(),
  special_notes: reservation.special_note,
});

export const validateReservationFilters = (filters = {}) => {
  if (filters.status && !new Set(["PENDING", "CONFIRMED", "SEATED", "COMPLETED", "CANCELLED", "NO_SHOW"]).has(String(filters.status).toUpperCase())) {
    throw badRequest("status is not supported", "INVALID_STATUS_FILTER");
  }
  if (filters.date) {
    const value = String(filters.date);
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const parsed = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
    if (!match || parsed.getUTCFullYear() !== Number(match[1]) || parsed.getUTCMonth() !== Number(match[2]) - 1 || parsed.getUTCDate() !== Number(match[3])) {
      throw badRequest("date must be a valid YYYY-MM-DD calendar date", "INVALID_DATE");
    }
  }
  if (filters.source && !new Set(["online", "walk_in"]).has(String(filters.source))) {
    throw badRequest("source must be online or walk_in", "INVALID_SOURCE_FILTER");
  }
  if (filters.sort && !new Set(["earliest", "latest", "recently_created", "oldest_created"]).has(String(filters.sort))) throw badRequest("sort is not supported", "INVALID_SORT");
  if (filters.guests && (!Number.isInteger(Number(filters.guests)) || Number(filters.guests) < 1)) throw badRequest("guests must be a positive integer", "INVALID_GUEST_COUNT");
  if (filters.search != null && String(filters.search).length > 120) {
    throw badRequest("search must be 120 characters or fewer", "INVALID_SEARCH");
  }
  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(filters.page_size, 10) || 50));
  return { page, pageSize };
};

const isDuplicateReservationError = (error) =>
  error?.code === "23505" ||
  error?.code === "23P01" ||
  error?.message?.includes("reservations_unique_active_slot") ||
  error?.message?.includes("reservations_no_active_table_overlap");

const assertAvailableSlot = async ({ tenant_id, date, guests, slot, source, excludeReservationId }) => {
  const slots = await availabilityService.getTimeSlots({ tenant_id, date, guests, source, excludeReservationId });
  const selectedSlot = slots.slots.find((candidate) => candidate.time === slot);

  if (!selectedSlot) {
    throw badRequest("slot is not valid for this date", "INVALID_SLOT");
  }

  if (!selectedSlot.is_available) {
    throw conflict("slot is no longer available", "SLOT_UNAVAILABLE");
  }
};

const getTables = async ({ tenant_id, guests }) => {
  const { data, error } = await supabaseAdmin
    .from("tenant_tables")
    .select("id, capacity")
    .eq("tenant_id", tenant_id)
    .eq("status", "available")
    .gte("capacity", guests)
    .lt("capacity", getMaximumSuitableCapacity(guests))
    .order("capacity", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.length) {
    throw conflict("No available tables can seat this party size", "NO_AVAILABLE_TABLES");
  }

  return data;
};

const getOverlappingReservations = async ({ tenant_id, reservation_start, reservation_end, excludeReservationId }) => {
  const date = formatLocalDate(reservation_start);
  const startMinutes = reservation_start.getHours() * 60 + reservation_start.getMinutes();
  const endMinutes = reservation_end.getHours() * 60 + reservation_end.getMinutes();

  let query = supabaseAdmin
    .from("reservations")
    .select("id, table_id, guests, reservation_date, start_time, end_time, status, tenant_tables!inner(tenant_id)")
    .eq("tenant_tables.tenant_id", tenant_id)
    .eq("reservation_date", date)
    .lt("start_time", formatTime(endMinutes))
    .gt("end_time", formatTime(startMinutes))
    .in("status", ACTIVE_STATUSES);
  if (excludeReservationId != null) query = query.neq("id", excludeReservationId);
  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return data || [];
};

const assignTable = async ({ tenant_id, guests, reservation_start, reservation_end, excludeReservationId }) => {
  const tables = await getTables({ tenant_id, guests });
  const reservations = await getOverlappingReservations({
    tenant_id,
    reservation_start,
    reservation_end,
    excludeReservationId,
  });
  const unavailableTableIds = new Set(
    reservations.map((reservation) => reservation.table_id).filter(Boolean)
  );
  const table = tables.find((candidate) => !unavailableTableIds.has(candidate.id));

  if (!table) {
    throw conflict("slot is no longer available", "SLOT_UNAVAILABLE");
  }

  return table.id;
};

const reservationQueryForTenant = (tenant_id) =>
  supabaseAdmin
    .from("reservations")
    .select(RESERVATION_COLUMNS)
    .eq("tenant_tables.tenant_id", tenant_id);

const getReservationById = async ({ tenant_id, id }) => {
  requireTenant(tenant_id);

  const { data, error } = await reservationQueryForTenant(tenant_id)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw notFound();
  }

  return data;
};

export const getReservations = async ({ tenant_id, filters = {} } = {}) => {
  requireTenant(tenant_id);
  const { page, pageSize } = validateReservationFilters(filters);
  await refreshExpiredReservations({ tenant_id, date: filters.date });

  let query = reservationQueryForTenant(tenant_id)
    .order("reservation_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (filters.sort === "latest") query = reservationQueryForTenant(tenant_id).order("reservation_date", { ascending: false }).order("start_time", { ascending: false });
  if (filters.sort === "recently_created") query = reservationQueryForTenant(tenant_id).order("created_at", { ascending: false });
  if (filters.sort === "oldest_created") query = reservationQueryForTenant(tenant_id).order("created_at", { ascending: true });

  if (filters.status) {
    const status = String(filters.status);
    query = query.in("status", [status.toUpperCase(), status.toLowerCase()]);
  }

  if (filters.date) {
    query = query.eq("reservation_date", filters.date);
  }

  if (filters.source) {
    query = query.eq("source", filters.source);
  }
  if (filters.guests) query = query.eq("guests", Number(filters.guests));
  if (filters.table) {
    const table = String(filters.table).trim();
    if (table) query = query.eq("tenant_tables.table_number", table);
  }

  if (filters.search) {
    const search = String(filters.search).replace(/[(),]/g, " ").trim();
    if (search) {
      const pattern = `%${search}%`;
      const clauses = [`customer_name.ilike.${pattern}`, `customer_phone.ilike.${pattern}`, `customer_email.ilike.${pattern}`];
      if (/^\d+$/.test(search)) clauses.push(`id.eq.${search}`);
      query = query.or(clauses.join(","));
    }
  }

  const from = (page - 1) * pageSize;
  query = query.range(from, from + pageSize - 1);

  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  return (data || []).map(normalizeReservation);
};

export const getReservation = async ({ tenant_id, id, includeCustomerReference = false } = {}) => {
  await refreshExpiredReservations({ tenant_id });
  const reservation = await getReservationById({ tenant_id, id });
  return { ...normalizeReservation(reservation), ...(includeCustomerReference ? { booking_reference: reservation.customer_reference } : {}) };
};

export const createReservation = async ({ tenant_id, user_id, reservation, source = "dashboard", includeCustomerReference = false } = {}) => {
  requireTenant(tenant_id);

  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "reservation_management" });
  const currentUsage = await getMonthlyReservationUsage({ tenantId: tenant_id });
  await assertLimitAllowsIncrement({ tenantId: tenant_id, entitlementKey: "max_monthly_reservations", currentUsage });

  await assertAvailableSlot({
    tenant_id,
    date: reservation.date,
    guests: reservation.guests,
    slot: reservation.slot,
    source,
  });

  const reservationStart = dateTimeFromSlot(reservation.date, reservation.slot);
  const reservationEnd = addMinutes(reservationStart, RESERVATION_DURATION_MINUTES);
  const tableId = await assignTable({
    tenant_id,
    guests: reservation.guests,
    reservation_start: reservationStart,
    reservation_end: reservationEnd,
  });

  const payload = buildReservationInsertPayload({
    tableId,
    userId: user_id,
    reservation,
    source,
    endTime: formatTime(toMinutes(reservation.slot) + RESERVATION_DURATION_MINUTES),
  });

  const { data, error } = await supabaseAdmin
    .from("reservations")
    .insert(payload)
    .select(RESERVATION_COLUMNS)
    .single();

  if (error) {
    if (isDuplicateReservationError(error)) {
      throw conflict("slot is no longer available", "SLOT_UNAVAILABLE");
    }

    if (error.code === "P0001") throw new HttpError(403, "Reservation capacity could not be increased under the current subscription", error.message);

    throw new Error(error.message);
  }

  const result = { ...normalizeReservation(data), ...(includeCustomerReference ? { booking_reference: data.customer_reference } : {}) };
  await emitDomainEvent({
    tenantId: tenant_id,
    actorType: user_id ? "restaurant_user" : "customer",
    actorId: user_id || null,
    action: "reservation.created",
    operation: "CREATE",
    resourceType: "reservation",
    resourceId: data.id,
    after: auditReservation(data),
    reservationEmail: data,
    notification: {
      type: "reservation.created",
      title: "New reservation",
      message: `${data.customer_name} booked a table for ${data.guests} ${data.guests === 1 ? "person" : "people"} at ${String(data.start_time).slice(0, 5)}.`,
      actionUrl: "/dashboard/reservations",
    },
  });
  return result;
};

const VALID_TRANSITIONS = {
  CONFIRMED: new Set(["SEATED", "NO_SHOW"]),
  SEATED: new Set(["COMPLETED"]),
};

const assertStatusTransition = (currentStatus, nextStatus, reservation) => {
  if (TERMINAL_STATUSES.includes(currentStatus)) {
    throw conflict("Terminal reservations cannot change status", "INVALID_STATUS_FLOW");
  }

  if (!VALID_TRANSITIONS[currentStatus]?.has(nextStatus)) {
    throw conflict(
      `Cannot change reservation status from ${currentStatus} to ${nextStatus}`,
      "INVALID_STATUS_FLOW"
    );
  }

  if (nextStatus === "NO_SHOW") {
    const graceEndsAt = addMinutes(
      new Date(buildReservationDateTime(reservation, "start")),
      GRACE_PERIOD_MINUTES
    );

    if (new Date() < graceEndsAt) {
      throw conflict(
        "Reservation cannot be marked NO_SHOW before the 10 minute grace period ends",
        "GRACE_PERIOD_ACTIVE"
      );
    }
  }
};

const updateReservationById = async ({ id, status, expectedStatus }) => {
  let query = supabaseAdmin
    .from("reservations")
    .update({ status: toDatabaseReservationStatus(status) })
    .eq("id", id);
  if (expectedStatus) query = query.eq("status", expectedStatus);
  const { data, error } = await query.select("id").maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return Boolean(data);
};

export const updateReservationStatus = async ({ tenant_id, user_id, actorType = "restaurant_user", id, status } = {}) => {
  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "reservation_management" });
  await refreshExpiredReservations({ tenant_id });
  const nextStatus = String(status).toUpperCase();
  const reservation = await getReservationById({ tenant_id, id });
  const currentStatus = String(reservation.status || "").toUpperCase();

  assertStatusTransition(currentStatus, nextStatus, reservation);
  await updateReservationById({ id, status: nextStatus });

  const updatedReservation = await getReservationById({ tenant_id, id });
  const previous = auditReservation(reservation);
  const after = auditReservation(updatedReservation);
  await emitDomainEvent({
    tenantId: tenant_id, actorType, actorId: user_id, action: "reservation.status_changed", operation: "UPDATE",
    resourceType: "reservation", resourceId: id, before: previous, after,
    notification: { type: "reservation.status_changed", title: "Reservation status updated", message: `Reservation for ${after.guest_name} is now ${after.status.replaceAll("_", " ")}.`, actionUrl: "/dashboard/reservations" },
  });
  if (["completed", "cancelled", "no_show"].includes(after.status) && previous.table_number) {
    await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: user_id, action: "reservation.table_released", operation: "UPDATE", resourceType: "table", resourceId: updatedReservation.table_id, before: { status: "reserved" }, after: { status: "available" }, notification: { type: "table.available", title: "Table available again", message: `Table ${previous.table_number} is available after the reservation ended.`, actionUrl: "/dashboard/tables" } });
  }
  return normalizeReservation(updatedReservation);
};

export const cancelReservation = async ({ tenant_id, user_id, actorType = "restaurant_user", id } = {}) => {
  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "reservation_management" });
  await refreshExpiredReservations({ tenant_id });
  const reservation = await getReservationById({ tenant_id, id });
  const currentStatus = String(reservation.status || "").toUpperCase();

  if (currentStatus !== "CONFIRMED") {
    throw conflict("Only confirmed reservations can be cancelled", "INVALID_STATUS_FLOW");
  }

  if (actorType === "customer" && new Date() > addMinutes(
    new Date(buildReservationDateTime(reservation, "start")),
    -CANCELLATION_WINDOW_MINUTES
  )) {
    throw conflict(
      "Reservations can only be cancelled up to 1 hour before reservation time",
      "CANCELLATION_WINDOW_CLOSED"
    );
  }

  const didCancel = await updateReservationById({ id, status: "CANCELLED", expectedStatus: reservation.status });
  if (!didCancel) {
    const latest = await getReservationById({ tenant_id, id });
    if (String(latest.status).toUpperCase() === "CANCELLED") return normalizeReservation(latest);
    throw conflict("Reservation has changed. Refresh and try again.", "RESERVATION_CHANGED");
  }

  const updatedReservation = await getReservationById({ tenant_id, id });
  const previous = auditReservation(reservation);
  const after = auditReservation(updatedReservation);
  await emitDomainEvent({ tenantId: tenant_id, actorType, actorId: user_id, action: "reservation.cancelled", operation: "UPDATE", resourceType: "reservation", resourceId: id, before: previous, after, metadata: { actor_source: actorType === "customer" ? "customer_management" : "restaurant_dashboard" }, reservationEmail: updatedReservation, notification: { type: "reservation.cancelled", title: "Reservation cancelled", message: `${actorType === "customer" ? "Customer cancelled" : "The reservation"} for ${after.guest_name} at ${after.slot}.`, actionUrl: "/dashboard/reservations" } });
  if (previous.table_number) await emitDomainEvent({ tenantId: tenant_id, actorType, actorId: user_id, action: "reservation.table_released", operation: "UPDATE", resourceType: "table", resourceId: reservation.table_id, before: { status: "reserved" }, after: { status: "available" }, notification: { type: "table.available", title: "Table available again", message: `Table ${previous.table_number} is available after the reservation was cancelled.`, actionUrl: "/dashboard/tables" } });
  return normalizeReservation(updatedReservation);
};

export const editReservation = async ({ tenant_id, user_id, actorType = "restaurant_user", id, reservation, table_id } = {}) => {
  requireTenant(tenant_id);
  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "reservation_management" });
  const current = await getReservationById({ tenant_id, id });
  const currentStatus = String(current.status || "").toUpperCase();
  if (!new Set(["PENDING", "CONFIRMED"]).has(currentStatus)) {
    throw conflict("Only upcoming reservations can be edited", "INVALID_STATUS_FLOW");
  }
  assertCustomerManagementWindow({ actorType, reservation: current });

  const date = reservation.date ?? current.reservation_date;
  const slot = reservation.slot ?? String(current.start_time).slice(0, 5);
  const guests = reservation.guests ?? current.guests;
  const start = dateTimeFromSlot(date, slot);
  const end = addMinutes(start, RESERVATION_DURATION_MINUTES);
  await assertAvailableSlot({ tenant_id, date, guests, slot, source: "dashboard", excludeReservationId: id });

  let assignedTableId = current.table_id;
  const requestedDifferentTable = table_id != null && String(table_id) !== String(current.table_id);
  if (requestedDifferentTable) {
    const { data: table, error } = await supabaseAdmin.from("tenant_tables").select("id, capacity, status").eq("tenant_id", tenant_id).eq("id", table_id).maybeSingle();
    if (error) throw new Error(error.message);
    const overlaps = await getOverlappingReservations({ tenant_id, reservation_start: start, reservation_end: end, excludeReservationId: id });
    assertTableAssignmentAvailable({ table, guests, overlaps });
    assignedTableId = table.id;
  } else {
    const { data: currentTable, error } = current.table_id == null
      ? { data: null, error: null }
      : await supabaseAdmin.from("tenant_tables").select("id, capacity, status").eq("tenant_id", tenant_id).eq("id", current.table_id).maybeSingle();
    if (error) throw new Error(error.message);
    const overlaps = await getOverlappingReservations({ tenant_id, reservation_start: start, reservation_end: end, excludeReservationId: id });
    const currentTableIsFree = isSuitableTableForParty(currentTable, guests) && !overlaps.some((item) => String(item.table_id) === String(currentTable.id));
    if (table_id === null || !currentTableIsFree) {
      assignedTableId = await assignTable({ tenant_id, guests, reservation_start: start, reservation_end: end, excludeReservationId: id });
    } else {
      assignedTableId = currentTable.id;
    }
  }

  const values = {
    table_id: assignedTableId,
    reservation_date: date,
    start_time: slot,
    end_time: formatTime(toMinutes(slot) + RESERVATION_DURATION_MINUTES),
    guests,
  };
  if (reservation.guest_name != null) values.customer_name = reservation.guest_name;
  if (reservation.phone_number != null) values.customer_phone = reservation.phone_number;
  if (reservation.email != null) values.customer_email = reservation.email;
  if (reservation.special_notes !== undefined) values.special_note = reservation.special_notes;
  let updateQuery = supabaseAdmin.from("reservations").update(values).eq("id", id).eq("status", current.status);
  if (current.updated_at) updateQuery = updateQuery.eq("updated_at", current.updated_at);
  const { data: saved, error } = await updateQuery.select("id").maybeSingle();
  if (error) {
    if (isDuplicateReservationError(error)) throw conflict("slot is no longer available", "SLOT_UNAVAILABLE");
    if (error.code === "P0001") throw new HttpError(403, "Reservation capacity could not be increased under the current subscription", error.message);
    throw new Error(error.message);
  }
  if (!saved) throw conflict("Reservation changed while you were editing it. Refresh and review the latest details.", "RESERVATION_CHANGED");
  const updatedReservation = await getReservationById({ tenant_id, id });
  const before = auditReservation(current);
  const after = auditReservation(updatedReservation);
  const changedFields = [];
  if (reservation.guest_name != null && reservation.guest_name !== current.customer_name) changedFields.push("guest_name");
  if (reservation.date != null && reservation.date !== current.reservation_date) changedFields.push("date");
  if (reservation.slot != null && reservation.slot !== String(current.start_time).slice(0, 5)) changedFields.push("time");
  if (reservation.guests != null && reservation.guests !== current.guests) changedFields.push("guests");
  if (reservation.phone_number != null && reservation.phone_number !== current.customer_phone) changedFields.push("phone_number");
  if (reservation.email != null && reservation.email !== current.customer_email) changedFields.push("email");
  if (reservation.special_notes !== undefined && reservation.special_notes !== current.special_note) changedFields.push("special_notes");
  if (JSON.stringify(before) !== JSON.stringify(after) || changedFields.length) {
    await emitDomainEvent({ tenantId: tenant_id, actorType, actorId: user_id, action: "reservation.updated", operation: "UPDATE", resourceType: "reservation", resourceId: id, before, after, reservationEmail: updatedReservation, metadata: { changed_fields: changedFields, actor_source: actorType === "customer" ? "customer_management" : "restaurant_dashboard" }, notification: { type: "reservation.updated", title: "Reservation updated", message: `${actorType === "customer" ? "Customer updated" : "Reservation"} for ${after.guest_name} to ${after.date} at ${after.slot}.`, actionUrl: "/dashboard/reservations" } });
  }
  return normalizeReservation(updatedReservation);
};

export const findCustomerReservation = async ({ tenant_id, reference, email, phone_number }) => {
  requireTenant(tenant_id);
  const { data, error } = await supabaseAdmin.from("reservations").select(RESERVATION_COLUMNS)
    .eq("customer_reference", reference).eq("customer_email", email).eq("customer_phone", phone_number)
    .eq("tenant_tables.tenant_id", tenant_id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
};

export const findCustomerReservationByReferenceAndPhone = async ({ tenant_id, reference, phone_number }) => {
  requireTenant(tenant_id);
  const { data, error } = await supabaseAdmin.from("reservations").select(RESERVATION_COLUMNS)
    .eq("customer_reference", reference)
    .eq("tenant_tables.tenant_id", tenant_id).maybeSingle();
  if (error) throw new Error(error.message);
  // Older reservations created from the dashboard may store punctuation or
  // spaces in the phone field. Match the E.164 number after removing only
  // common display characters, while preserving the country code and digits.
  const canonicalPhone = (value) => typeof value === "string"
    ? value.replace(/[\s().-]/g, "")
    : "";
  return data && canonicalPhone(data.customer_phone) === canonicalPhone(phone_number)
    ? data
    : null;
};
