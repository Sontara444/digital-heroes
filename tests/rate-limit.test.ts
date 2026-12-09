import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MemoryRateLimitStore,
  checkCooldown,
  enforceRateLimit,
  getClientIp,
  markCooldown,
  resetRateLimitStore,
} from "@/lib/security/rate-limit";
import { isOwnedStoragePath, rejectOversizedBody } from "@/lib/security/request-guards";

function makeRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/test", { method: "POST", headers });
}

const opts = { bucket: "test", limit: 3, windowMs: 60_000 };

describe("enforceRateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    resetRateLimitStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows requests up to the limit", async () => {
    const req = makeRequest({ "x-forwarded-for": "1.1.1.1" });
    for (let i = 0; i < opts.limit; i++) {
      expect(await enforceRateLimit(req, opts)).toBeNull();
    }
  });

  it("blocks after the limit with 429, Retry-After and X-RateLimit headers", async () => {
    const req = makeRequest({ "x-forwarded-for": "1.1.1.1" });
    for (let i = 0; i < opts.limit; i++) await enforceRateLimit(req, opts);

    const res = await enforceRateLimit(req, opts);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(429);
    const retryAfter = Number(res!.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(res!.headers.get("X-RateLimit-Limit")).toBe("3");
    expect(res!.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(Number(res!.headers.get("X-RateLimit-Reset"))).toBeGreaterThan(
      Date.now() / 1000,
    );
    const body = await res!.json();
    expect(body.error).toMatch(/too many requests/i);
  });

  it("resets after the window elapses", async () => {
    const req = makeRequest({ "x-forwarded-for": "1.1.1.1" });
    for (let i = 0; i < opts.limit; i++) await enforceRateLimit(req, opts);
    expect((await enforceRateLimit(req, opts))?.status).toBe(429);

    vi.advanceTimersByTime(opts.windowMs);

    for (let i = 0; i < opts.limit; i++) {
      expect(await enforceRateLimit(req, opts)).toBeNull();
    }
    expect((await enforceRateLimit(req, opts))?.status).toBe(429);
  });

  it("allows another request once Retry-After has passed", async () => {
    const req = makeRequest({ "x-forwarded-for": "1.1.1.1" });
    for (let i = 0; i < opts.limit; i++) await enforceRateLimit(req, opts);
    const res = await enforceRateLimit(req, opts);
    const retryAfter = Number(res!.headers.get("Retry-After"));

    vi.advanceTimersByTime(retryAfter * 1000);
    expect(await enforceRateLimit(req, opts)).toBeNull();
  });

  it("keeps buckets and IPs separate", async () => {
    const a = makeRequest({ "x-forwarded-for": "1.1.1.1" });
    const b = makeRequest({ "x-forwarded-for": "2.2.2.2" });
    for (let i = 0; i < opts.limit; i++) await enforceRateLimit(a, opts);
    expect((await enforceRateLimit(a, opts))?.status).toBe(429);

    // Different IP, same bucket
    expect(await enforceRateLimit(b, opts)).toBeNull();
    // Same IP, different bucket
    expect(await enforceRateLimit(a, { ...opts, bucket: "other" })).toBeNull();
  });
});

describe("getClientIp", () => {
  it("uses the first x-forwarded-for entry", () => {
    expect(
      getClientIp(makeRequest({ "x-forwarded-for": " 203.0.113.5 , 10.0.0.1, 10.0.0.2" })),
    ).toBe("203.0.113.5");
  });

  it("falls back to x-real-ip, then 'unknown'", () => {
    expect(getClientIp(makeRequest({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
    expect(getClientIp(makeRequest())).toBe("unknown");
  });

  it("shares one bucket between requests from the same forwarded client", async () => {
    resetRateLimitStore();
    const o = { bucket: "xff", limit: 1, windowMs: 60_000 };
    expect(await enforceRateLimit(makeRequest({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" }), o)).toBeNull();
    expect(
      (await enforceRateLimit(makeRequest({ "x-forwarded-for": "9.9.9.9, 10.0.0.2" }), o))?.status,
    ).toBe(429);
  });
});

describe("MemoryRateLimitStore", () => {
  it("prunes fully refilled entries", () => {
    const store = new MemoryRateLimitStore();
    store.consume("a", 5, 1_000, 0);
    store.consume("b", 5, 1_000, 0);
    expect(store.size).toBe(2);
    store.prune(1_000);
    expect(store.size).toBe(0);
  });

  it("caps the number of tracked keys", () => {
    const store = new MemoryRateLimitStore(100);
    for (let i = 0; i < 500; i++) store.consume(`k${i}`, 5, 60_000, 1);
    expect(store.size).toBeLessThanOrEqual(100);
  });

  it("refills limit=1 bucket reliably at exact windowMs without IEEE-754 drift", () => {
    const store = new MemoryRateLimitStore();
    expect(store.consume("k", 1, 60_000, 0).allowed).toBe(true);
    expect(store.consume("k", 1, 60_000, 1234).allowed).toBe(false);
    expect(store.consume("k", 1, 60_000, 31_777).allowed).toBe(false);
    expect(store.consume("k", 1, 60_000, 60_000).allowed).toBe(true);
  });
});

describe("non-consuming cooldown tracker", () => {
  beforeEach(() => resetRateLimitStore());

  it("counts down accurately without extending expiry and unlocks cleanly at expiry", () => {
    markCooldown("otp:a@example.com", 60_000, 1_000);
    expect(checkCooldown("otp:a@example.com", 2_000)).toMatchObject({
      active: true,
      retryAfterSeconds: 59,
    });
    expect(checkCooldown("otp:a@example.com", 45_500)).toMatchObject({
      active: true,
      retryAfterSeconds: 16,
    });
    expect(checkCooldown("otp:a@example.com", 61_000)).toMatchObject({
      active: false,
      retryAfterSeconds: 0,
    });
  });
});

describe("request guards", () => {
  it("rejects bodies whose Content-Length exceeds the limit", () => {
    expect(rejectOversizedBody(makeRequest({ "content-length": "2000" }), 1000)?.status).toBe(413);
    expect(rejectOversizedBody(makeRequest({ "content-length": "500" }), 1000)).toBeNull();
    expect(rejectOversizedBody(makeRequest(), 1000)).toBeNull();
  });

  it("only accepts storage paths inside the caller's folder", () => {
    expect(isOwnedStoragePath("user-1/logos/a.png", "user-1")).toBe(true);
    expect(isOwnedStoragePath("user-2/a.png", "user-1")).toBe(false);
    expect(isOwnedStoragePath("user-1/../user-2/a.png", "user-1")).toBe(false);
    expect(isOwnedStoragePath(undefined, "user-1")).toBe(false);
  });
});
