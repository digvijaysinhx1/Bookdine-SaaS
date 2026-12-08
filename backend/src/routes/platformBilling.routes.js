import express from "express";
import * as controller from "../controllers/platformBilling.controller.js";

const router = express.Router();
router.get("/summary", controller.summary);
router.get("/payments", controller.payments);
router.get("/activity", controller.activity);
export default router;
