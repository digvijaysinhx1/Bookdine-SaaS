import { getAnalytics } from "../services/analytics.service.js";
import { assertFeatureEnabled, getEffectiveEntitlement } from "../services/entitlement.service.js";

export const getAnalyticsOverview = async (req, res, next) => {
  try {
    await assertFeatureEnabled({ tenantId: req.tenant_id, entitlementKey: "basic_analytics" });
    const analytics = await getAnalytics({ tenant_id: req.tenant_id, query: req.query });
    const advanced = await getEffectiveEntitlement({ tenantId: req.tenant_id, entitlementKey: "advanced_analytics" });
    const data = advanced.value === true ? { ...analytics, advanced_analytics: true } : {
      overview: analytics.overview,
      range: analytics.range,
      advanced_analytics: false,
    };
    res.status(200).json({ success: true, data });
  } catch (error) { next(error); }
};
