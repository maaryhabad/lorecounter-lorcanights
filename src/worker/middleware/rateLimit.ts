import type { MiddlewareHandler } from "hono";

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function rateLimit(options: {
  keyPrefix: string;
  maxRequests: number;
  windowMs: number;
}): MiddlewareHandler {
  return async (c, next) => {
    const ip =
      c.req.header("cf-connecting-ip") ??
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
      "local";
    const bucketKey = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const existing = buckets.get(bucketKey);

    if (!existing || existing.resetAt <= now) {
      buckets.set(bucketKey, { count: 1, resetAt: now + options.windowMs });
      await next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      c.header("Retry-After", String(retryAfterSec));
      return c.json(
        {
          error: "Too many requests",
          retryAfterSeconds: retryAfterSec,
        },
        429,
      );
    }

    existing.count += 1;
    await next();
  };
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
