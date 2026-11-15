import { decodeJwtPayload } from "./jwt.js";

export const REMEMBER_ME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const isRememberMeSessionExpired = (accessToken, rememberMe, now = Date.now()) => {
  if (!rememberMe) return false;
  const claims = decodeJwtPayload(accessToken);
  const sessionStartedAt = Number(claims?.session_started_at) * 1000;
  if (claims?.remember_me !== true || !Number.isFinite(sessionStartedAt) || sessionStartedAt > now) return true;
  return now - sessionStartedAt >= REMEMBER_ME_MAX_AGE_MS;
};
