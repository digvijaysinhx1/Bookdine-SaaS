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
import { createRateLimit } from "./middlewares/rateLimit.middleware.js";
import { randomUUID } from "node:crypto";
import razorpayWebhookRoutes from "./routes/razorpayWebhook.routes.js";
import onboardingRoutes from "./routes/onboarding.routes.js";

const app = express();
const proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
app.set("trust proxy", Number.isSafeInteger(proxyHops) && proxyHops > 0 ? proxyHops : false);

app.use((req, res, next) => {
  req.requestId = randomUUID();
  // Capture before mounted routers strip their prefix from req.url/req.path.
  // Keep query values out of logs while retaining the externally requested path.
  const requestPath = req.originalUrl.split("?", 1)[0];
  res.setHeader("X-Request-Id", req.requestId);
  const startedAt = Date.now();
  res.on("finish", () => console.info(JSON.stringify({
    event: "http_request", request_id: req.requestId, method: req.method,
    path: requestPath, status: res.statusCode, duration_ms: Date.now() - startedAt,
  })));
  next();
});

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});

app.use((req, res, next) => {
  const configured = (process.env.CORS_ORIGIN || (process.env.NODE_ENV === "production" ? "" : "http://localhost:5173"))
    .split(",").map((value) => value.trim()).filter(Boolean);
  const origin = req.headers.origin;
  if (origin && configured.includes(origin)) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Vary", "Origin");
  } else if (origin && process.env.NODE_ENV !== "production" && configured.length === 0) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Vary", "Origin");
  }
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.header(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );

  if (req.method === "OPTIONS" && (!origin || configured.includes(origin) || process.env.NODE_ENV !== "production")) {
    return res.sendStatus(204);
  }
  if (origin && process.env.NODE_ENV === "production" && !configured.includes(origin)) return next(new HttpError(403, "Origin is not allowed", "CORS_ORIGIN_DENIED"));

  return next();
});

// This route must run before JSON parsing so signature checks use the exact bytes
// Razorpay sent. The raw parser is scoped to this endpoint only.
app.use("/api/webhooks/razorpay", express.raw({ type: "application/json", limit: "64kb" }), razorpayWebhookRoutes);
app.use(express.json({ limit: "100kb", strict: true }));

app.get("/health", (req, res) => res.status(200).json({ status: "ok", request_id: req.requestId }));

app.use("/api/auth", createRateLimit({ name: "auth", limit: 30, window: "15 m", key: (req) => req.ip }), authRoutes);
app.use(
  "/api/onboarding",
  authMiddleware,
  roleMiddleware(RESTAURANT_ROLES),
  tenantMiddleware,
  createRateLimit({
    name: "onboarding-mutations",
    limit: 60,
    window: "15 m",
    key: (req) => `${req.user.tenant_id}:${req.user.id}`,
    paths: ["/restaurant", "/hours", "/settings", "/complete"],
  }),
  onboardingRoutes,
);
app.use("/api/platform-admin", createRateLimit({ name: "platform-auth", limit: 20, window: "15 m", key: (req) => req.ip, paths: ["/login", "/refresh"] }), platformAdminRoutes);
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
