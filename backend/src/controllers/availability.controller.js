import * as availabilityService from "../services/availability.service.js";
import { assertFeatureEnabled } from "../services/entitlement.service.js";

export const getAvailability = async (req, res, next) => {
  try {
    await assertFeatureEnabled({ tenantId: req.tenant_id, entitlementKey: "availability_engine" });
    const availability = await availabilityService.getAvailability({
      tenant_id: req.tenant_id,
      date: req.query.date,
      guests: req.query.guests,
      source: req.query.source,
    });

    res.status(200).json({
      success: true,
      data: availability,
    });
  } catch (err) {
    next(err);
  }
};

export const getTimeSlots = async (req, res, next) => {
  try {
    await assertFeatureEnabled({ tenantId: req.tenant_id, entitlementKey: "availability_engine" });
    const slots = await availabilityService.getTimeSlots({
      tenant_id: req.tenant_id,
      date: req.query.date,
      guests: req.query.guests,
      source: req.query.source,
      excludeReservationId: req.query.exclude_reservation_id,
    });

    res.status(200).json({
      success: true,
      data: slots,
    });
  } catch (err) {
    next(err);
  }
};
