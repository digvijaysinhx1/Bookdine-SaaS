import { supabaseAdmin } from "../db/index.js";
import { conflict, HttpError } from "../utils/httpError.js";
import { emitDomainEvent } from "./domainEvents.service.js";
import { assertFeatureEnabled, assertLimitAllowsIncrement } from "./entitlement.service.js";

const TABLE_COLUMNS = [
  "id",
  "table_number",
  "capacity",
  "status",
].join(", ");

const DB_TABLE = "tenant_tables";
const DEFAULT_LOCATION = "Indoor";

const toDbStatus = (table = {}) => {
  if (typeof table.is_active === "boolean") {
    return table.is_active ? "available" : "inactive";
  }

  const status = String(table.status || "").toLowerCase();

  if (status === "inactive") {
    return "inactive";
  }

  if (["available", "occupied", "reserved"].includes(status)) {
    return status;
  }

  return "available";
};

const toApiStatus = (status) => (status === "inactive" ? "Inactive" : "Active");

const normalizeTable = (table) => ({
  id: table.id,
  table_number: table.table_number,
  capacity: table.capacity,
  location: DEFAULT_LOCATION,
  is_active: table.status !== "inactive",
  availability_status: table.status,
  status: toApiStatus(table.status),
});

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
  new HttpError(404, "Table was not found", "TABLE_NOT_FOUND");

const requireUser = (user_id) => {
  if (!user_id) {
    throw new HttpError(
      401,
      "Authenticated user is missing user context",
      "USER_REQUIRED"
    );
  }
};

const isDuplicateTableNumberError = (error) =>
  error?.code === "23505" ||
  error?.message?.toLowerCase().includes("uq_tenant_table_number") ||
  error?.message?.toLowerCase().includes("duplicate key");

const throwIfDuplicateTableNumber = async ({
  tenant_id,
  table_number,
  excludeId,
} = {}) => {
  if (!table_number) {
    return;
  }

  let query = supabaseAdmin
    .from(DB_TABLE)
    .select("id")
    .eq("tenant_id", tenant_id)
    .eq("table_number", table_number)
    .limit(1);

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(error.message);
  }

  if (data?.length) {
    throw conflict(
      "Table number already exists for this restaurant",
      "DUPLICATE_TABLE_NUMBER"
    );
  }
};

const getTableById = async ({ id, tenant_id }) => {
  const { data, error } = await supabaseAdmin
    .from(DB_TABLE)
    .select(TABLE_COLUMNS)
    .eq("id", id)
    .eq("tenant_id", tenant_id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw notFound();
  }

  return data;
};

export const getTables = async ({ tenant_id } = {}) => {
  requireTenant(tenant_id);

  const { data, error } = await supabaseAdmin
    .from(DB_TABLE)
    .select(TABLE_COLUMNS)
    .eq("tenant_id", tenant_id)
    .order("table_number", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return data.map(normalizeTable);
};

export const createTable = async ({ tenant_id, user_id, table } = {}) => {
  requireTenant(tenant_id);
  requireUser(user_id);

  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "table_management" });
  const { count, error: usageError } = await supabaseAdmin.from(DB_TABLE).select("id", { count: "exact", head: true }).eq("tenant_id", tenant_id);
  if (usageError) throw new Error(usageError.message);
  await assertLimitAllowsIncrement({ tenantId: tenant_id, entitlementKey: "max_tables", currentUsage: count || 0 });

  await throwIfDuplicateTableNumber({
    tenant_id,
    table_number: table.table_number,
  });

  const { data, error } = await supabaseAdmin
    .from(DB_TABLE)
    .insert({
      tenant_id,
      table_number: table.table_number,
      capacity: table.capacity,
      status: toDbStatus(table),
      created_by: user_id,
    })
    .select(TABLE_COLUMNS)
    .single();

  if (error) {
    if (isDuplicateTableNumberError(error)) {
      throw conflict(
        "Table number already exists for this restaurant",
        "DUPLICATE_TABLE_NUMBER"
      );
    }

    if (error.code === "P0001") throw new HttpError(403, "Table capacity could not be increased under the current subscription", error.message);

    throw new Error(error.message);
  }

  const result = normalizeTable(data);
  await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: user_id, action: "table.created", operation: "CREATE", resourceType: "table", resourceId: data.id, after: { table_number: data.table_number, capacity: data.capacity, status: data.status } });
  return result;
};

export const updateTable = async ({ id, tenant_id, user_id, table } = {}) => {
  requireTenant(tenant_id);
  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "table_management" });
  const beforeRow = await getTableById({ id, tenant_id });

  if (table.table_number) {
    await throwIfDuplicateTableNumber({
      tenant_id,
      table_number: table.table_number,
      excludeId: id,
    });
  }

  const updatePayload = {
    ...(table.table_number ? { table_number: table.table_number } : {}),
    ...(table.capacity ? { capacity: table.capacity } : {}),
    ...(
      Object.prototype.hasOwnProperty.call(table, "status") ||
      Object.prototype.hasOwnProperty.call(table, "is_active")
        ? { status: toDbStatus(table) }
        : {}
    ),
  };

  if (!Object.keys(updatePayload).length) {
    return normalizeTable(await getTableById({ id, tenant_id }));
  }

  const { data, error } = await supabaseAdmin
    .from(DB_TABLE)
    .update(updatePayload)
    .eq("id", id)
    .eq("tenant_id", tenant_id)
    .select(TABLE_COLUMNS)
    .maybeSingle();

  if (error) {
    if (isDuplicateTableNumberError(error)) {
      throw conflict(
        "Table number already exists for this restaurant",
        "DUPLICATE_TABLE_NUMBER"
      );
    }

    throw new Error(error.message);
  }

  if (!data) {
    throw notFound();
  }

  const before = { table_number: beforeRow.table_number, capacity: beforeRow.capacity, status: beforeRow.status };
  const after = { table_number: data.table_number, capacity: data.capacity, status: data.status };
  if (JSON.stringify(before) !== JSON.stringify(after)) await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: user_id, action: "table.updated", operation: "UPDATE", resourceType: "table", resourceId: data.id, before, after });
  return normalizeTable(data);
};

export const deleteTable = async ({ id, tenant_id, user_id } = {}) => {
  requireTenant(tenant_id);
  await assertFeatureEnabled({ tenantId: tenant_id, entitlementKey: "table_management" });
  const beforeRow = await getTableById({ id, tenant_id });

  const { data, error } = await supabaseAdmin
    .from(DB_TABLE)
    .delete()
    .eq("id", id)
    .eq("tenant_id", tenant_id)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw notFound();
  }

  await emitDomainEvent({ tenantId: tenant_id, actorType: "restaurant_user", actorId: user_id, action: "table.deleted", operation: "DELETE", resourceType: "table", resourceId: data.id, before: { table_number: beforeRow.table_number, capacity: beforeRow.capacity, status: beforeRow.status } });
  return data;
};
