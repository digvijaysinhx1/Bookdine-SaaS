import express from "express";
import * as controller from "../controllers/notification.controller.js";
const router = express.Router();
router.get("/", controller.list);
router.get("/unread-count", controller.unreadCount);
router.post("/read-all", controller.markAllRead);
router.post("/:id/read", controller.markRead);
export default router;
