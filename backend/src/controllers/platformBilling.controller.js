import * as service from "../services/platformBilling.service.js";

const wrap = (fn) => async (req, res, next) => {
  try { res.json({ success: true, data: await fn(req) }); }
  catch (error) { next(error); }
};

export const summary = wrap((req) => service.getPlatformBillingSummary({ from: req.query.from, to: req.query.to }));
export const payments = wrap((req) => service.listPlatformBillingPayments(req.query));
export const activity = wrap((req) => service.listPlatformSubscriptionActivity(req.query));
