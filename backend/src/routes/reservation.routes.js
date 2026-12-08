import express from "express";
import * as reservationController from "../controllers/reservation.controller.js";
import { createRateLimit } from "../middlewares/rateLimit.middleware.js";
import {
  validateReservationCreate,
  validateReservationId,
  validateReservationStatus,
  validateReservationUpdate,
} from "../validators/reservation.validator.js";

const router = express.Router();
const reservationMutationLimit = createRateLimit({ name: "reservation-mutations", limit: 20, window: "10 m", key: (req) => `${req.user?.tenant_id || "tenant"}:${req.user?.id || req.ip}` });

router.get("/", reservationController.getReservations);
router.get("/:id", validateReservationId, reservationController.getReservation);
router.post("/", reservationMutationLimit, validateReservationCreate, reservationController.createReservation);
router.put("/:id", reservationMutationLimit, validateReservationId, validateReservationUpdate, reservationController.editReservation);
router.put(
  "/:id/status",
  reservationMutationLimit,
  validateReservationId,
  validateReservationStatus,
  reservationController.updateReservationStatus
);
router.post(
  "/:id/cancel",
  reservationMutationLimit,
  validateReservationId,
  reservationController.cancelReservation
);

export default router;
