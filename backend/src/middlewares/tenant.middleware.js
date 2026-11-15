import { forbidden, unauthorized } from "../utils/httpError.js";
import { supabaseAdmin } from "../db/index.js";

const getRequestedTenantIds = (req) => {
  const tenantIds = [
    req.params?.tenant_id,
    req.params?.tenantId,
    req.query?.tenant_id,
    req.query?.tenantId,
    req.body?.tenant_id,
    req.body?.tenantId,
    req.headers["x-tenant-id"],
  ];

  return tenantIds.filter((tenantId) => tenantId != null && tenantId !== "");
};

export const createTenantMiddleware = (db = supabaseAdmin) => async (req, res, next) => {
  const userTenantId = req.user?.tenant_id;

  if (!userTenantId) {
    return next(unauthorized("Authenticated user is missing tenant context", "TENANT_REQUIRED"));
  }

  const requestedTenantIds = getRequestedTenantIds(req);
  const hasCrossTenantRequest = requestedTenantIds.some(
    (tenantId) => String(tenantId) !== String(userTenantId)
  );

  if (hasCrossTenantRequest) {
    return next(forbidden("Cross-tenant access is forbidden", "TENANT_FORBIDDEN"));
  }

  try {
    const { data: tenant, error } = await db.from("tenants").select("is_active").eq("id", userTenantId).maybeSingle();
    if (error) throw error;
    if (!tenant || String(tenant.is_active).toLowerCase() !== "active") return next(forbidden("Restaurant account is inactive", "TENANT_INACTIVE"));
    req.tenant_id = userTenantId;
  } catch (error) { return next(error); }

  return next();
};
export default createTenantMiddleware();
