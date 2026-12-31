import { describe, it, expect, beforeEach } from "vitest";
import {
  checkRateLimit,
  clearAllRateLimits,
  getClientIp,
  resetRateLimit,
} from "./rate-limit";

beforeEach(() => {
  clearAllRateLimits();
});

describe("checkRateLimit", () => {
  it("allows attempts up to the limit and blocks subsequent ones with retryAfterSeconds", () => {
    const windowMs = 60_000;
    const start = 1_000_000;

    expect(checkRateLimit("k1", 3, windowMs, start)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit("k1", 3, windowMs, start + 1_000)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit("k1", 3, windowMs, start + 2_000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });

    const blocked = checkRateLimit("k1", 3, windowMs, start + 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(50);
  });

  it("resets the bucket once the window expires", () => {
    const windowMs = 10_000;
    const start = 1_000_000;

    expect(checkRateLimit("k1", 1, windowMs, start).allowed).toBe(true);
    expect(checkRateLimit("k1", 1, windowMs, start + 5_000).allowed).toBe(false);
    expect(checkRateLimit("k1", 1, windowMs, start + 10_000).allowed).toBe(true);
  });

  it("isolates distinct keys and resets only the targeted key", () => {
    expect(checkRateLimit("k1", 1, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit("k2", 1, 60_000, 1000).allowed).toBe(true);
    expect(checkRateLimit("k1", 1, 60_000, 1001).allowed).toBe(false);

    resetRateLimit("k1");
    expect(checkRateLimit("k1", 1, 60_000, 1002).allowed).toBe(true);
    expect(checkRateLimit("k2", 1, 60_000, 1002).allowed).toBe(false);
  });
});

describe("getClientIp", () => {
  it("prefers the first hop in x-forwarded-for, falls back to x-real-ip, then unknown", () => {
    expect(
      getClientIp(new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" }))
    ).toBe("203.0.113.10");
    expect(getClientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe(
      "198.51.100.4"
    );
    expect(getClientIp(new Headers())).toBe("unknown");
  });
});
