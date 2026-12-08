import * as service from "../services/onboarding.service.js";

const wrap = (handler) => async (req, res, next) => {
  try { res.status(200).json({ success: true, data: await handler(req) }); }
  catch (error) { next(error); }
};

export const status = wrap((req) => service.status({ tenantId: req.tenant_id, userId: req.user.id }));
export const restaurant = wrap((req) => service.updateRestaurant({ tenantId: req.tenant_id, userId: req.user.id, restaurant: req.body }));
export const hours = wrap((req) => service.updateHours({ tenantId: req.tenant_id, userId: req.user.id, hours: req.body.hours }));
export const settings = wrap((req) => service.updateSettings({ tenantId: req.tenant_id, userId: req.user.id, settings: req.body }));
export const complete = wrap((req) => service.complete({ tenantId: req.tenant_id, userId: req.user.id }));
