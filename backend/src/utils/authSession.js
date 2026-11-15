import jwt from "jsonwebtoken";
import { unauthorized } from "./httpError.js";

export const REMEMBER_ME_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export const assertRememberMeSessionAge = (claims, now = Date.now()) => {
  const sessionStartedAt = Number(claims.session_started_at ?? claims.iat);
  if (!Number.isFinite(sessionStartedAt) || sessionStartedAt > Math.floor(now / 1000)) {
    throw unauthorized("The login session is invalid. Please sign in again.", "INVALID_SESSION_CLAIMS");
  }
  if (claims.remember_me === true && Math.floor(now / 1000) - sessionStartedAt >= REMEMBER_ME_MAX_AGE_SECONDS) {
    throw unauthorized("Your persistent login has expired. Please sign in again.", "SESSION_MAX_AGE_EXCEEDED");
  }
  return { rememberMe: claims.remember_me === true, sessionStartedAt };
};

export const createAuthSessionClaims = ({ userId, role, rememberMe = false, sessionStartedAt = Math.floor(Date.now() / 1000) }) => ({
  sub: String(userId),
  user_id: userId,
  role,
  token_type: "access",
  remember_me: rememberMe === true,
  session_started_at: sessionStartedAt,
});

export const readRefreshSessionClaims = ({ accessToken, secret = process.env.JWT_SECRET, issuer = process.env.JWT_ISSUER || "bookdine-api", audience = process.env.JWT_AUDIENCE || "bookdine-restaurant", now = Date.now() } = {}) => {
  let claims;
  try {
    claims = jwt.verify(accessToken, secret, { issuer, audience, ignoreExpiration: true });
  } catch {
    throw unauthorized("The login session is invalid. Please sign in again.", "INVALID_REFRESH_SESSION");
  }
  if (claims.token_type !== "access" || !claims.sub) {
    throw unauthorized("The login session is invalid. Please sign in again.", "INVALID_REFRESH_SESSION");
  }
  if (typeof claims.remember_me !== "boolean" || !Number.isFinite(Number(claims.session_started_at))) {
    throw unauthorized("The login session is invalid. Please sign in again.", "INVALID_REFRESH_SESSION");
  }
  return { ...assertRememberMeSessionAge(claims, now), userId: String(claims.sub) };
};
