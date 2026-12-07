import type { NextFunction, Request, Response } from "express";

/**
 * Small in-memory fixed-window rate limiter (no Redis needed for
 * this project's scale). State is per-process: restarting the
 * server resets the counters, which is acceptable for a
 * single-instance deployment.
 */

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** Buckets are keyed by `${keyPrefix}:${clientIp}`. */
  keyPrefix: string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets: Map<string, Bucket> = new Map();

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_RATE_LIMIT_MAX = 10;

export function resetRateLimits(): void {
  buckets.clear();
}

function pruneExpiredBuckets(now: number): void {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function rateLimit(
  options: RateLimitOptions,
): (request: Request, response: Response, next: NextFunction) => void {
  if (!Number.isInteger(options.max) || options.max < 1) {
    throw new RangeError(`max must be a positive integer, got ${options.max}`);
  }
  if (!Number.isInteger(options.windowMs) || options.windowMs < 1) {
    throw new RangeError(
      `windowMs must be a positive integer, got ${options.windowMs}`,
    );
  }

  return (request: Request, response: Response, next: NextFunction): void => {
    const now: number = Date.now();
    if (buckets.size > 10000) {
      pruneExpiredBuckets(now);
    }

    const clientIp: string =
      request.ip ?? request.socket.remoteAddress ?? "unknown";
    const key: string = `${options.keyPrefix}:${clientIp}`;

    let bucket: Bucket | undefined = buckets.get(key);
    if (bucket === undefined || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > options.max) {
      const retryAfterSeconds: number = Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000),
      );
      response.setHeader("Retry-After", String(retryAfterSeconds));
      response
        .status(429)
        .json({ error: "Too many requests, please try again later" });
      return;
    }

    next();
  };
}

/** Brute-force guard for credential endpoints (register/login). */
export const authRegisterRateLimiter: ReturnType<typeof rateLimit> =
  rateLimit({
    windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
    max: AUTH_RATE_LIMIT_MAX,
    keyPrefix: "auth-register",
  });

export const authLoginRateLimiter: ReturnType<typeof rateLimit> = rateLimit({
  windowMs: AUTH_RATE_LIMIT_WINDOW_MS,
  max: AUTH_RATE_LIMIT_MAX,
  keyPrefix: "auth-login",
});
