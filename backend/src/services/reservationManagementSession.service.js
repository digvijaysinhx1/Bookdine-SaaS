import { createHash, randomBytes } from "node:crypto";
import { Redis } from "@upstash/redis";
import { HttpError } from "../utils/httpError.js";

export const MANAGEMENT_SESSION_TTL_SECONDS = 30 * 60;
const digest = (value) => createHash("sha256").update(String(value)).digest("hex");
const memory = new Map();
let redis;
const getRedis = () => {
  if (redis) return redis;
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
  return redis;
};

export const createManagementSession = async ({ tenantId, reservationId, phoneNumber }) => {
  const token = randomBytes(32).toString("base64url");
  const value = { tenantId: String(tenantId), reservationId: String(reservationId), phoneHash: digest(phoneNumber) };
  try {
    const store = getRedis();
    if (store) await store.set(`bookdine:reservation:manage:session:${digest(token)}`, value, { ex: MANAGEMENT_SESSION_TTL_SECONDS });
    else if (process.env.NODE_ENV === "production") throw new Error("Redis unavailable");
    else memory.set(digest(token), { ...value, expiresAt: Date.now() + MANAGEMENT_SESSION_TTL_SECONDS * 1000 });
  } catch {
    throw new HttpError(503, "Reservation management is temporarily unavailable", "MANAGEMENT_SESSION_UNAVAILABLE");
  }
  return { token, expires_in: MANAGEMENT_SESSION_TTL_SECONDS };
};

export const getManagementSession = async (token) => {
  if (typeof token !== "string" || token.length < 40 || token.length > 100) throw new HttpError(401, "Reservation management session is invalid or expired", "MANAGEMENT_SESSION_EXPIRED");
  try {
    const store = getRedis();
    let value;
    if (store) {
      value = await store.get(`bookdine:reservation:manage:session:${digest(token)}`);
      if (typeof value === "string") value = JSON.parse(value);
    } else if (process.env.NODE_ENV !== "production") {
      value = memory.get(digest(token));
      if (value?.expiresAt <= Date.now()) { memory.delete(digest(token)); value = null; }
    } else throw new Error("Redis unavailable");
    if (!value) throw new HttpError(401, "Reservation management session is invalid or expired", "MANAGEMENT_SESSION_EXPIRED");
    return value;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "Reservation management is temporarily unavailable", "MANAGEMENT_SESSION_UNAVAILABLE");
  }
};

export const revokeManagementSession = async (token) => {
  const key = digest(token);
  try {
    const store = getRedis();
    if (store) await store.del(`bookdine:reservation:manage:session:${key}`);
    else memory.delete(key);
  } catch { /* Expiry still bounds the session if Redis is briefly unavailable. */ }
};
