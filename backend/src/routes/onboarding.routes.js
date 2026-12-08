import express from "express";
import * as controller from "../controllers/onboarding.controller.js";
import roleMiddleware from "../middlewares/role.middleware.js";
import { ROLES } from "../config/roles.js";

const router = express.Router();
const ownerOnly = roleMiddleware([ROLES.RESTAURANT_ADMIN]);
router.get("/status", controller.status);
router.put("/restaurant", ownerOnly, controller.restaurant);
router.put("/hours", ownerOnly, controller.hours);
router.put("/settings", ownerOnly, controller.settings);
router.post("/complete", ownerOnly, controller.complete);
export default router;
