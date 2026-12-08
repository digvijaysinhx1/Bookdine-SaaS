import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { HttpError } from "../utils/httpError.js";
import { createHash } from "node:crypto";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;
const limiters = new Map();
const buckets = new Map();
const durationMs = (value) => {
  const match = String(value)
    .trim()
    .match(/^(\d+)\s*(s|m|h|d)$/i);
  if (!match) return 60_000;
  return (
    Number(match[1]) *
    { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2].toLowerCase()]
  );
};

export const createRateLimit = ({ name, limit, window, key, paths }) => {
  if (!limiters.has(name) && redis) {
    limiters.set(
      name,
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, window),
        prefix: `bookdine:api:${name}`,
        analytics: false,
      }),
    );
  }
  return async (req, res, next) => {
    if (paths && !paths.includes(req.path)) return next();
    const rawIdentifier = String(key(req) || "unknown");
    const identifier = createHash("sha256").update(rawIdentifier).digest("hex");
    try {
      const limiter = limiters.get(name);
      let success;
      if (limiter) {
        ({ success } = await limiter.limit(identifier));
      } else {
        if (process.env.NODE_ENV === "production")
          throw new Error("rate limit storage unavailable");
        const now = Date.now();
        const bucketKey = `${name}:${identifier}`;
        let bucket = buckets.get(bucketKey);
        if (!bucket || bucket.resetAt <= now)
          bucket = { count: 0, resetAt: now + durationMs(window) };
        bucket.count += 1;
        buckets.set(bucketKey, bucket);
        if (buckets.size > 5000)
          for (const [storedKey, value] of buckets)
            if (value.resetAt <= now) buckets.delete(storedKey);
        success = bucket.count <= limit;
      }
      if (!success) {
        res.setHeader(
          "Retry-After",
          String(Math.ceil(durationMs(window) / 1000)),
        );
        res.setHeader("RateLimit-Limit", String(limit));
        res.setHeader(
          "RateLimit-Reset",
          String(Math.ceil(durationMs(window) / 1000)),
        );
        return next(
          new HttpError(
            429,
            "Too many requests. Try again shortly.",
            "RATE_LIMITED",
          ),
        );
      }
      return next();
    } catch {
      return next(
        new HttpError(
          503,
          "Request protection is temporarily unavailable",
          "RATE_LIMIT_UNAVAILABLE",
        ),
      );
    }
  };
};
