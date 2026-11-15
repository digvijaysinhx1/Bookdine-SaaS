import jwt from "jsonwebtoken";
import { supabaseAdmin } from "../db/index.js";
import { forbidden, unauthorized } from "../utils/httpError.js";

const issuer = process.env.JWT_ISSUER || "bookdine-api";
export const createPlatformAdminMiddleware = (db = supabaseAdmin) => async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw unauthorized("Bearer access token is required", "TOKEN_REQUIRED");
    let decoded;
    try {
      decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET, { issuer, audience: "bookdine-platform-admin" });
    } catch (tokenError) {
      // A correctly signed restaurant access token is authenticated, but has no
      // platform audience. Return forbidden for tenant users instead of treating
      // their valid session as an invalid credential.
      if (tokenError.name === "JsonWebTokenError") {
        const verified = jwt.verify(header.slice(7), process.env.JWT_SECRET, { issuer });
        if (verified.token_type === "access") throw forbidden("Platform administrator access is required", "PLATFORM_ADMIN_REQUIRED");
      }
      throw tokenError;
    }
    if (decoded.token_type !== "platform_admin_access" || !decoded.sub) throw unauthorized("Invalid admin token", "INVALID_TOKEN_CLAIMS");
    const { data: admin, error } = await db.from("platform_admins").select("id,is_active").eq("id", decoded.sub).maybeSingle();
    if (error) throw error;
    if (!admin) throw forbidden("Platform administrator access is required", "PLATFORM_ADMIN_REQUIRED");
    if (!admin.is_active) throw forbidden("Account is inactive", "ACCOUNT_INACTIVE");
    req.platformAdmin = { id: admin.id };
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") return next(unauthorized("Access token has expired", "TOKEN_EXPIRED"));
    if (["JsonWebTokenError", "NotBeforeError"].includes(error.name)) return next(unauthorized("Invalid access token", "INVALID_TOKEN"));
    next(error);
  }
};
export const requirePlatformAdmin = createPlatformAdminMiddleware();
