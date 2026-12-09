import { NextResponse } from "next/server";

/**
 * API Rate Limiting (token bucket, keyed by client IP + route bucket).
 *
 * IMPORTANT: the default store is IN-MEMORY, so limits are enforced PER SERVER
 * INSTANCE. On serverless / multi-instance deployments (Vercel, several Node
 * replicas) each instance keeps its own counters, and a cold start resets them.
 * For globally consistent limits, implement `RateLimitStore` on top of a shared
 * store (e.g. Upstash Redis / `@upstash/ratelimit`) and install it once at boot
 * with `setRateLimitStore(...)`. Route handlers do not need to change.
 *
 * Client IP comes from `x-forwarded-for` (first entry) or `x-real-ip`. These
 * headers are only trustworthy behind a proxy that overwrites them (Vercel,
 * Cloudflare, nginx with `real_ip`); otherwise a client can rotate them to
 * evade per-IP limits.
 */

export interface RateLimitOptions {
  /** Logical route bucket, e.g. "auth:login". Buckets never share counters. */
  bucket: string;
  /** Max requests allowed per window (also the burst capacity). */
  limit: number;
  /** Window length in milliseconds; the bucket fully refills over this period. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Milliseconds until another request will be allowed (0 when allowed). */
  retryAfterMs: number;
  /** Epoch ms at which the bucket will be completely refilled. */
  resetAt: number;
}

/** Pluggable backing store. Swap for a Redis/Upstash implementation in multi-instance deploys. */
export interface RateLimitStore {
  consume(
    key: string,
    limit: number,
    windowMs: number,
    now: number,
  ): RateLimitResult | Promise<RateLimitResult>;
}

interface BucketState {
  tokens: number;
  updatedAt: number;
  /** Time at which this bucket would be completely refilled (safe to drop afterwards). */
  fullAt: number;
}

const PRUNE_INTERVAL_MS = 60_000;
const DEFAULT_MAX_KEYS = 10_000;

/**
 * In-memory token bucket store. Each key holds `limit` tokens which refill
 * continuously at `limit / windowMs`. Stale (fully refilled) entries are pruned
 * periodically, and the map is hard-capped at `maxKeys` entries (oldest evicted
 * first) so memory cannot grow without bound under an IP-rotation flood.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, BucketState>();
  private lastPrune = 0;

  constructor(private readonly maxKeys = DEFAULT_MAX_KEYS) {}

  get size(): number {
    return this.buckets.size;
  }

  consume(key: string, limit: number, windowMs: number, now: number): RateLimitResult {
    this.maybePrune(now);

    const refillPerMs = limit / windowMs;
    const existing = this.buckets.get(key);
    let tokens = limit;
    if (existing) {
      const elapsed = Math.max(0, now - existing.updatedAt);
      tokens = Math.min(limit, existing.tokens + elapsed * refillPerMs);
    }

    // Account for IEEE-754 float rounding at exact window boundaries (e.g. 59999.9999 / 60000).
    const allowed = tokens + 1e-9 >= 1;
    if (allowed) {
      tokens = Math.max(0, Math.min(limit, tokens) - 1);
      const fullAt = now + Math.ceil((limit - tokens) / refillPerMs);
      this.buckets.delete(key);
      this.buckets.set(key, { tokens, updatedAt: now, fullAt });
      this.enforceCap(now);
    }

    return {
      allowed,
      limit,
      remaining: Math.max(0, Math.floor(tokens + 1e-9)),
      retryAfterMs: allowed ? 0 : Math.max(1, Math.ceil((1 - tokens) / refillPerMs)),
      resetAt: allowed
        ? now + Math.ceil((limit - tokens) / refillPerMs)
        : existing?.fullAt ?? now + windowMs,
    };
  }

  /** Drops entries that have fully refilled (equivalent to a fresh bucket). */
  prune(now: number): void {
    for (const [key, state] of this.buckets) {
      if (state.fullAt <= now) this.buckets.delete(key);
    }
    this.lastPrune = now;
  }

  clear(): void {
    this.buckets.clear();
    this.lastPrune = 0;
  }

  private maybePrune(now: number): void {
    if (now - this.lastPrune >= PRUNE_INTERVAL_MS) this.prune(now);
  }

  private enforceCap(now: number): void {
    if (this.buckets.size <= this.maxKeys) return;
    this.prune(now);
    for (const key of this.buckets.keys()) {
      if (this.buckets.size <= this.maxKeys) break;
      this.buckets.delete(key);
    }
  }
}

const globalState = globalThis as typeof globalThis & {
  __dhRateLimitStore?: RateLimitStore;
  __dhCooldownStore?: Map<string, number>;
};

function getDefaultStore(): RateLimitStore {
  if (!globalState.__dhRateLimitStore) {
    globalState.__dhRateLimitStore = new MemoryRateLimitStore();
  }
  return globalState.__dhRateLimitStore;
}

function getCooldownMap(): Map<string, number> {
  if (!globalState.__dhCooldownStore) {
    globalState.__dhCooldownStore = new Map<string, number>();
  }
  return globalState.__dhCooldownStore;
}

let customStore: RateLimitStore | null = null;

/** Installs a different backing store (e.g. Redis). Call once at startup. */
export function setRateLimitStore(next: RateLimitStore): void {
  customStore = next;
  globalState.__dhRateLimitStore = next;
}

/** Restores a fresh in-memory store and clears active cooldowns. Intended for tests. */
export function resetRateLimitStore(): void {
  const fresh = new MemoryRateLimitStore();
  customStore = null;
  globalState.__dhRateLimitStore = fresh;
  getCooldownMap().clear();
}

export interface CooldownCheckResult {
  active: boolean;
  retryAfterMs: number;
  retryAfterSeconds: number;
  expiresAt: number;
}

/**
 * Non-consuming cooldown check using exact epoch-ms expiration so checking an
 * active cooldown never extends it, and expired cooldowns clear deterministically.
 */
export function checkCooldown(key: string, now = Date.now()): CooldownCheckResult {
  const map = getCooldownMap();
  const expiresAt = map.get(key);
  if (!expiresAt) {
    return { active: false, retryAfterMs: 0, retryAfterSeconds: 0, expiresAt: 0 };
  }
  const remainingMs = expiresAt - now;
  if (remainingMs <= 0) {
    map.delete(key);
    return { active: false, retryAfterMs: 0, retryAfterSeconds: 0, expiresAt: 0 };
  }
  return {
    active: true,
    retryAfterMs: remainingMs,
    retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    expiresAt,
  };
}

/** Starts or updates a cooldown window ONLY when explicitly called (e.g. after OTP send succeeds). */
export function markCooldown(
  key: string,
  cooldownMs: number,
  now = Date.now(),
): number {
  const expiresAt = now + Math.max(0, cooldownMs);
  const map = getCooldownMap();
  map.set(key, expiresAt);
  if (map.size > DEFAULT_MAX_KEYS) {
    for (const [entryKey, entryExpiresAt] of map) {
      if (entryExpiresAt <= now || map.size > DEFAULT_MAX_KEYS) {
        map.delete(entryKey);
      }
      if (map.size <= DEFAULT_MAX_KEYS) break;
    }
  }
  return expiresAt;
}

/** Clears an explicit cooldown entry. */
export function clearCooldown(key: string): void {
  getCooldownMap().delete(key);
}

/** Builds a standardized HTTP 429 cooldown response with `Retry-After`. */
export function createCooldownResponse(
  retryAfterSeconds: number,
  message: string,
  expiresAtEpochMs?: number,
): NextResponse {
  const safeSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  const resetEpochSec = expiresAtEpochMs
    ? Math.ceil(expiresAtEpochMs / 1000)
    : Math.ceil((Date.now() + safeSeconds * 1000) / 1000);

  return NextResponse.json(
    {
      error: message,
      retryAfterSeconds: safeSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(safeSeconds),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(resetEpochSec),
      },
    },
  );
}

/** Extracts the client IP from proxy headers, falling back to "unknown". */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

/** Consumes one request from an explicit rate-limit key and returns the raw result. */
export async function checkRateLimitByKey(
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const activeStore = customStore ?? getDefaultStore();
  return activeStore.consume(key, options.limit, options.windowMs, Date.now());
}

/** Consumes one request from the caller's bucket and returns the raw result. */
export async function checkRateLimit(
  request: Request,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  return checkRateLimitByKey(`${options.bucket}:${getClientIp(request)}`, options);
}

/**
 * Shared key-based rate-limit guard returning a ready-to-send 429 response
 * (with `Retry-After` and JSON `retryAfterSeconds`) or `null` when allowed.
 */
export async function enforceRateLimitByKey(
  key: string,
  options: RateLimitOptions,
  formatError?: (retryAfterSeconds: number) => string,
): Promise<NextResponse | null> {
  const result = await checkRateLimitByKey(key, options);
  if (result.allowed) return null;

  const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
  return NextResponse.json(
    {
      error: formatError
        ? formatError(retryAfterSeconds)
        : "Too many requests. Please slow down and try again shortly.",
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
        "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
      },
    },
  );
}

/**
 * Route-handler guard. Returns a ready-to-send 429 response when the caller is
 * over the limit, or `null` when the request may proceed:
 *
 *   const limited = await enforceRateLimit(request, RATE_LIMITS.checkout);
 *   if (limited) return limited;
 */
export async function enforceRateLimit(
  request: Request,
  options: RateLimitOptions,
): Promise<NextResponse | null> {
  return enforceRateLimitByKey(`${options.bucket}:${getClientIp(request)}`, options);
}

const MINUTE = 60_000;

/** Central per-route limits (per client IP, per server instance). */
export const RATE_LIMITS = {
  authLogin: { bucket: "auth:login", limit: 10, windowMs: 5 * MINUTE },
  authSignup: { bucket: "auth:signup", limit: 5, windowMs: 60 * MINUTE },
  authResend: { bucket: "auth:resend", limit: 5, windowMs: 15 * MINUTE },
  authOtpSend: { bucket: "auth:otp-send", limit: 10, windowMs: 15 * MINUTE },
  authOtpSendEmail: { bucket: "auth:otp-send-email", limit: 8, windowMs: 15 * MINUTE },
  authOtpCooldown: { bucket: "auth:otp-cooldown", limit: 1, windowMs: MINUTE },
  authOtpVerify: { bucket: "auth:otp-verify", limit: 10, windowMs: 5 * MINUTE },
  authOtpVerifyEmail: { bucket: "auth:otp-verify-email", limit: 6, windowMs: 10 * MINUTE },
  checkout: { bucket: "checkout", limit: 10, windowMs: MINUTE },
  reorder: { bucket: "orders:reorder", limit: 10, windowMs: MINUTE },
  quotes: { bucket: "quotes", limit: 20, windowMs: MINUTE },
  assetsUpload: { bucket: "assets:upload", limit: 20, windowMs: MINUTE },
  designsWrite: { bucket: "designs:write", limit: 30, windowMs: MINUTE },
  designsRead: { bucket: "designs:read", limit: 60, windowMs: MINUTE },
  proofsCreate: { bucket: "proofs:create", limit: 20, windowMs: MINUTE },
  proofsAction: { bucket: "proofs:action", limit: 20, windowMs: MINUTE },
  pricingCalculate: { bucket: "pricing:calculate", limit: 120, windowMs: MINUTE },
  catalogue: { bucket: "catalogue", limit: 120, windowMs: MINUTE },
} satisfies Record<string, RateLimitOptions>;
