import * as service from "../services/auditLog.service.js";

export const tenantList = async (req, res, next) => {
  try { res.json({ success: true, data: await service.getTenantAuditLogs({ tenantId: req.tenant_id, user: req.user, page: req.query.page, page_size: req.query.page_size }) }); }
  catch (error) { next(error); }
};
export const platformList = async (req, res, next) => {
  try { res.json({ success: true, data: await service.getPlatformAuditLogs({ filters: req.query, actorId: req.platformAdmin.id }) }); }
  catch (error) { next(error); }
};
export const platformRestaurants = async (req, res, next) => {
  try { res.json({ success: true, data: await service.getPlatformAuditRestaurants({ search: req.query.search }) }); }
  catch (error) { next(error); }
};
