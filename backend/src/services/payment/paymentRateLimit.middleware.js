import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { HttpError } from "../../utils/httpError.js";

const createRedisLimiter = () => {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
  return new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10, "10 m"), prefix: "bookdine:payments:verification", analytics: false });
};

const redisLimiter = createRedisLimiter();
const localBuckets = new Map();

export const paymentVerificationRateLimit = async (req, res, next) => {
  const identifier = String(req.user?.id || req.ip || "unknown");
  try {
    if (redisLimiter) {
      const result = await redisLimiter.limit(identifier);
      if (!result.success) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil(((result.reset || Date.now() + 60_000) - Date.now()) / 1000))));
        return next(new HttpError(429, "Too many payment verification attempts. Try again shortly.", "PAYMENT_RATE_LIMITED"));
      }
    } else {
      if (process.env.NODE_ENV === "production") return next(new HttpError(503, "Payment verification is temporarily unavailable", "PAYMENT_RATE_LIMIT_UNAVAILABLE"));
      const windowMs = 10 * 60 * 1000;
      const now = Date.now();
      const bucket = localBuckets.get(identifier);
      if (!bucket || bucket.resetAt <= now) localBuckets.set(identifier, { count: 1, resetAt: now + windowMs });
      else if (bucket.count >= 10) return next(new HttpError(429, "Too many payment verification attempts. Try again shortly.", "PAYMENT_RATE_LIMITED"));
      else bucket.count += 1;
      if (localBuckets.size > 5000) for (const [key, value] of localBuckets) if (value.resetAt <= now) localBuckets.delete(key);
    }
    return next();
  } catch {
    return next(new HttpError(503, "Payment verification is temporarily unavailable", "PAYMENT_RATE_LIMIT_UNAVAILABLE"));
  }
};
