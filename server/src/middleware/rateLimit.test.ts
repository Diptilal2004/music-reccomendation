import { describe, expect, it } from "vitest";
import type { NextFunction, Request, Response } from "express";

import {
  rateLimit,
  resetRateLimits,
  type RateLimitOptions,
} from "./rateLimit.js";

interface FakeResponse {
  headers: Record<string, string>;
  statusCode: number;
  body: unknown;
  setHeader: (name: string, value: string) => void;
  status: (code: number) => FakeResponse;
  json: (payload: unknown) => FakeResponse;
}

function makeResponse(): FakeResponse {
  const response: FakeResponse = {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader: (name: string, value: string): void => {
      response.headers[name] = value;
    },
    status: (code: number): FakeResponse => {
      response.statusCode = code;
      return response;
    },
    json: (payload: unknown): FakeResponse => {
      response.body = payload;
      return response;
    },
  };
  return response;
}

function makeRequest(ip: string): Request {
  return {
    ip,
    socket: { remoteAddress: ip },
  } as unknown as Request;
}

describe("rateLimit middleware", () => {
  it("allows up to max requests, then responds 429 with Retry-After", () => {
    resetRateLimits();
    const limiter: ReturnType<typeof rateLimit> = rateLimit({
      windowMs: 60_000,
      max: 2,
      keyPrefix: "unit-test-a",
    });
    let nextCalls = 0;
    const next: NextFunction = (): void => {
      nextCalls += 1;
    };

    const first: FakeResponse = makeResponse();
    limiter(makeRequest("1.2.3.4"), first as unknown as Response, next);
    const second: FakeResponse = makeResponse();
    limiter(makeRequest("1.2.3.4"), second as unknown as Response, next);
    const third: FakeResponse = makeResponse();
    limiter(makeRequest("1.2.3.4"), third as unknown as Response, next);

    expect(nextCalls).toBe(2);
    expect(third.statusCode).toBe(429);
    expect(third.body).toEqual({
      error: "Too many requests, please try again later",
    });
    expect(Number(third.headers["Retry-After"])).toBeGreaterThan(0);
  });

  it("tracks buckets per client IP and resets with resetRateLimits", () => {
    resetRateLimits();
    const limiter: ReturnType<typeof rateLimit> = rateLimit({
      windowMs: 60_000,
      max: 1,
      keyPrefix: "unit-test-b",
    });
    let nextCalls = 0;
    const next: NextFunction = (): void => {
      nextCalls += 1;
    };

    limiter(makeRequest("10.0.0.1"), makeResponse() as unknown as Response, next);
    limiter(makeRequest("10.0.0.2"), makeResponse() as unknown as Response, next);
    expect(nextCalls).toBe(2);

    // Same IP again is blocked...
    const blocked: FakeResponse = makeResponse();
    limiter(makeRequest("10.0.0.1"), blocked as unknown as Response, next);
    expect(blocked.statusCode).toBe(429);

    // ...until the store is reset.
    resetRateLimits();
    const afterReset: FakeResponse = makeResponse();
    limiter(makeRequest("10.0.0.1"), afterReset as unknown as Response, next);
    expect(nextCalls).toBe(3);
  });

  it("rejects invalid limiter options", () => {
    const invalid: RateLimitOptions[] = [
      { windowMs: 0, max: 1, keyPrefix: "x" },
      { windowMs: 1000, max: 0, keyPrefix: "x" },
    ];
    for (const options of invalid) {
      expect(() => rateLimit(options)).toThrow(RangeError);
    }
  });
});
