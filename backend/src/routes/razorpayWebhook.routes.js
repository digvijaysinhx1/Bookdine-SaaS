import express from "express";
import { createRateLimit } from "../middlewares/rateLimit.middleware.js";
import { receive } from "../controllers/razorpayWebhook.controller.js";

const router = express.Router();
router.post("/", createRateLimit({ name: "razorpay-webhook", limit: 120, window: "1 m", key: (req) => req.ip }), receive);
export default router;
