import express from "express";
import authRoutes from "./routes/auth.routes.js";
import availabilityRoutes from "./routes/availability.routes.js";
import reservationRoutes from "./routes/reservation.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import tableRoutes from "./routes/tables.routes.js";
import widgetRoutes from "./routes/widget.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import staffRoutes from "./routes/staff.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import platformAdminRoutes from "./routes/platformAdmin.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import auditLogRoutes from "./routes/auditLog.routes.js";
import subscriptionRoutes from "./routes/subscription.routes.js";
import authMiddleware from "./middlewares/auth.middleware.js";
import roleMiddleware from "./middlewares/role.middleware.js";
import tenantMiddleware from "./middlewares/tenant.middleware.js";
import errorMiddleware from "./middlewares/error.middleware.js";
import { RESTAURANT_ROLES, ROLES } from "./config/roles.js";
import { HttpError } from "./utils/httpError.js";

const app = express();

app.use((req, res, next) => {
  const origin = process.env.CORS_ORIGIN || "http://localhost:5173";
  res.header("Access-Control-Allow-Origin", origin);
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.header(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  return next();
});

app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/platform-admin", platformAdminRoutes);
app.use("/api/public", widgetRoutes);

app.use(
  "/api/subscription",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  subscriptionRoutes
);

app.use(
  "/api",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  availabilityRoutes
);

app.use(
  "/api/dashboard",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  dashboardRoutes
);

app.use(
  "/api/analytics",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  analyticsRoutes
);

app.use(
  "/api/reservations",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  reservationRoutes
);

app.use(
  "/api/settings",
  authMiddleware,
  roleMiddleware([ROLES.RESTAURANT_ADMIN]),
  tenantMiddleware,
  settingsRoutes
);

app.use(
  "/api/staff",
  authMiddleware,
  roleMiddleware([ROLES.RESTAURANT_ADMIN]),
  tenantMiddleware,
  staffRoutes
);

app.use(
  "/api/notifications",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  notificationRoutes
);

app.use(
  "/api/audit-logs",
  authMiddleware,
  roleMiddleware([ROLES.RESTAURANT_ADMIN]),
  tenantMiddleware,
  auditLogRoutes
);

app.use(
  "/api/tables",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  tableRoutes
);

app.use((req, res, next) => {
  next(new HttpError(404, "Route not found", "ROUTE_NOT_FOUND"));
});

app.use(errorMiddleware);

export default app;
