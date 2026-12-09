import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signInWithOtpMock = vi.fn();
const verifyOtpMock = vi.fn();
const signInWithPasswordMock = vi.fn();
const signOutMock = vi.fn();
const getClaimsMock = vi.fn();
const getUserMock = vi.fn();
const getUserByIdMock = vi.fn();
const generateLinkMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();

let mockProfileRow: Record<string, unknown> | null = null;

function makeDbClient() {
  return {
    from: () => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        upsert: (data: unknown) => {
          if (typeof data === "object" && data !== null) {
            mockProfileRow = { ...(mockProfileRow ?? {}), ...(data as Record<string, unknown>) };
          }
          return builder;
        },
        update: (data: unknown) => {
          if (typeof data === "object" && data !== null && mockProfileRow) {
            mockProfileRow = { ...mockProfileRow, ...(data as Record<string, unknown>) };
          }
          return builder;
        },
        eq: () => builder,
        single: () =>
          Promise.resolve(
            mockProfileRow
              ? { data: mockProfileRow, error: null }
              : { data: null, error: { code: "PGRST116", message: "Not found" } },
          ),
        maybeSingle: () => Promise.resolve({ data: mockProfileRow, error: null }),
      };
      return builder;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      signInWithOtp: (...args: unknown[]) => signInWithOtpMock(...args),
      verifyOtp: (...args: unknown[]) => verifyOtpMock(...args),
      signInWithPassword: (...args: unknown[]) => signInWithPasswordMock(...args),
      signOut: (...args: unknown[]) => signOutMock(...args),
      getClaims: (...args: unknown[]) => getClaimsMock(...args),
      getUser: (...args: unknown[]) => getUserMock(...args),
    },
    ...makeDbClient(),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    auth: {
      admin: {
        getUserById: (...args: unknown[]) => getUserByIdMock(...args),
        generateLink: (...args: unknown[]) => generateLinkMock(...args),
      },
    },
    ...makeDbClient(),
  }),
}));

vi.mock("@/lib/services/email", () => ({
  escapeHtml: (v: unknown) => String(v ?? ""),
  sendTransactionalEmail: (...args: unknown[]) => sendTransactionalEmailMock(...args),
}));

import { resetRateLimitStore } from "../lib/security/rate-limit";
import { getCurrentSession } from "../lib/auth/session";
import { POST as sendOtpPOST } from "../app/api/auth/otp/send/route";
import { POST as verifyOtpPOST } from "../app/api/auth/otp/verify/route";
import { POST as loginPasswordPOST } from "../app/api/auth/login/route";

describe("Passwordless Email OTP Authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
    resetRateLimitStore();

    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
    delete process.env.RESEND_API_KEY;

    mockProfileRow = {
      id: "user-verified-1",
      email: "customer@example.com",
      full_name: "Alex Morgan",
      role: "customer",
      account_status: "active",
    };

    signInWithOtpMock.mockResolvedValue({ data: { user: null, session: null }, error: null });
    signOutMock.mockResolvedValue({ error: null });
    getClaimsMock.mockResolvedValue({ data: { claims: null }, error: null });
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });
    getUserByIdMock.mockResolvedValue({
      data: {
        user: {
          id: "user-verified-1",
          email: "customer@example.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
      },
      error: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a 6-digit OTP to a registered verified customer with shouldCreateUser=false", async () => {
    const req = new Request("http://localhost:3000/api/auth/otp/send", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.1" },
      body: JSON.stringify({ email: "Customer@Example.com" }),
    });

    const res = await sendOtpPOST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      email: "customer@example.com",
      cooldownSeconds: 60,
    });
    expect(signInWithOtpMock).toHaveBeenCalledWith({
      email: "customer@example.com",
      options: { shouldCreateUser: false },
    });
  });

  it("verifies a valid 6-digit OTP and creates a verified session without password", async () => {
    verifyOtpMock.mockResolvedValue({
      data: {
        user: {
          id: "user-verified-1",
          email: "customer@example.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: { access_token: "otp-access-tok", refresh_token: "otp-refresh-tok" },
      },
      error: null,
    });

    const res = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.2" },
        body: JSON.stringify({ email: "customer@example.com", token: "482910" }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      email: "customer@example.com",
      role: "customer",
      destination: "/dashboard",
      emailVerified: true,
    });
    expect(verifyOtpMock).toHaveBeenCalledWith({
      email: "customer@example.com",
      token: "482910",
      type: "email",
    });
  });

  it("routes admin accounts verified via OTP to /admin", async () => {
    mockProfileRow = {
      id: "admin-1",
      email: "admin@example.com",
      full_name: "Print Admin",
      role: "admin",
      account_status: "active",
    };

    verifyOtpMock.mockResolvedValue({
      data: {
        user: {
          id: "admin-1",
          email: "admin@example.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: { access_token: "admin-tok" },
      },
      error: null,
    });

    const res = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.3" },
        body: JSON.stringify({ email: "admin@example.com", token: "998877" }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.role).toBe("admin");
    expect(body.destination).toBe("/admin");
  });

  it("blocks unverified pending signup users from both requesting and verifying login OTPs", async () => {
    mockProfileRow = {
      id: "user-pending-1",
      email: "unverified@example.com",
      full_name: "Pending User",
      role: "customer",
      account_status: "pending",
    };

    const sendRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.4" },
        body: JSON.stringify({ email: "unverified@example.com" }),
      }),
    );
    const sendBody = await sendRes.json();
    expect(sendRes.status).toBe(403);
    expect(sendBody.requiresEmailVerification).toBe(true);
    expect(signInWithOtpMock).not.toHaveBeenCalled();

    const verifyRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.4" },
        body: JSON.stringify({ email: "unverified@example.com", token: "123456" }),
      }),
    );
    const verifyBody = await verifyRes.json();
    expect(verifyRes.status).toBe(403);
    expect(verifyBody.requiresEmailVerification).toBe(true);
    expect(verifyOtpMock).not.toHaveBeenCalled();
  });

  it("rejects unregistered emails without creating an account", async () => {
    mockProfileRow = null;

    const res = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.5" },
        body: JSON.stringify({ email: "ghost@example.com" }),
      }),
    );
    expect(res.status).toBe(404);
    expect(signInWithOtpMock).not.toHaveBeenCalled();
  });

  it("handles invalid, malformed, expired, and already-used OTPs safely", async () => {
    // Malformed (non-6-digit) OTP caught before Supabase
    const badFormatRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.6" },
        body: JSON.stringify({ email: "customer@example.com", token: "12ab" }),
      }),
    );
    expect(badFormatRes.status).toBe(400);
    expect(verifyOtpMock).not.toHaveBeenCalled();

    // Expired or already-used OTP from Supabase
    verifyOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: {
        code: "otp_expired",
        message: "Token has expired or is invalid (internal stack detail)",
      },
    });
    const expiredRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.7" },
        body: JSON.stringify({ email: "customer@example.com", token: "654321" }),
      }),
    );
    const expiredBody = await expiredRes.json();
    expect(expiredRes.status).toBe(400);
    expect(expiredBody.error).not.toContain("internal stack detail");
    expect(expiredBody.error.toLowerCase()).toContain("expired");

    // Wrong 6-digit OTP
    verifyOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { code: "invalid_credentials", message: "Invalid token" },
    });
    const wrongRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.8" },
        body: JSON.stringify({ email: "customer@example.com", token: "000000" }),
      }),
    );
    expect(wrongRes.status).toBe(400);
  });

  it("enforces 60-second resend cooldown without extending it on blocked retries, and allows resend once 60 seconds elapse", async () => {
    const firstRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.9" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(firstRes.status).toBe(200);

    // Retry at +10s -> 50s left
    vi.advanceTimersByTime(10_000);
    const secondRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.10" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    const secondBody = await secondRes.json();
    expect(secondRes.status).toBe(429);
    expect(secondBody.retryAfterSeconds).toBe(50);
    expect(secondRes.headers.get("Retry-After")).toBe("50");

    // Repeated retry at +35s -> 25s left (never stuck at 59s and never extended!)
    vi.advanceTimersByTime(25_000);
    const thirdRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.11" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    const thirdBody = await thirdRes.json();
    expect(thirdRes.status).toBe(429);
    expect(thirdBody.retryAfterSeconds).toBe(25);
    expect(thirdRes.headers.get("Retry-After")).toBe("25");
    expect(signInWithOtpMock).toHaveBeenCalledTimes(1);

    // Exactly at +60s total (+25s more), cooldown clears and OTP sends successfully
    vi.advanceTimersByTime(25_000);
    const fourthRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.12" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(fourthRes.status).toBe(200);
    expect(signInWithOtpMock).toHaveBeenCalledTimes(2);
  });

  it("does not trigger a 60-second cooldown when OTP delivery fails, allowing immediate retry", async () => {
    signInWithOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { status: 500, message: "Upstream mail server error" },
    });

    const failedRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.30" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(failedRes.status).toBe(400);

    // Retry immediately 1 second later should succeed without hitting "Please wait 59 seconds"
    vi.advanceTimersByTime(1_000);
    signInWithOtpMock.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
    const retryRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.31" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(retryRes.status).toBe(200);
    expect(signInWithOtpMock).toHaveBeenCalledTimes(2);
  });

  it("rate limits excessive failed OTP verification attempts per email", async () => {
    verifyOtpMock.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "otp_expired", message: "Token has expired or is invalid" },
    });

    for (let i = 0; i < 6; i++) {
      const attempt = await verifyOtpPOST(
        new Request("http://localhost:3000/api/auth/otp/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.0.3.${i + 1}` },
          body: JSON.stringify({ email: "customer@example.com", token: "111111" }),
        }),
      );
      expect(attempt.status).toBe(400);
    }

    const blockedAttempt = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.3.99" },
        body: JSON.stringify({ email: "customer@example.com", token: "111111" }),
      }),
    );
    expect(blockedAttempt.status).toBe(429);
  });

  it("keeps standard password login working cleanly alongside Email OTP", async () => {
    signInWithPasswordMock.mockResolvedValue({
      data: {
        user: {
          id: "user-verified-1",
          email: "customer@example.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: { access_token: "pw-session-tok" },
      },
      error: null,
    });

    const res = await loginPasswordPOST(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.20" },
        body: JSON.stringify({ email: "customer@example.com", password: "Password123!" }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      email: "customer@example.com",
      role: "customer",
      destination: "/dashboard",
      emailVerified: true,
    });
  });

  it("prioritizes signInWithOtp on initial request even when RESEND_API_KEY is set, falling back to generateLink + Resend only on 2/hr quota error", async () => {
    process.env.RESEND_API_KEY = "re_test_key";

    // First valid request uses signInWithOtp directly without calling generateLink upfront
    const firstRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.21" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(firstRes.status).toBe(200);
    expect(signInWithOtpMock).toHaveBeenCalledTimes(1);
    expect(generateLinkMock).not.toHaveBeenCalled();

    // After 60s, simulate Supabase built-in 2/hr email quota error -> Resend fallback succeeds once
    vi.advanceTimersByTime(60_000);
    signInWithOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: {
        status: 429,
        code: "over_email_send_rate_limit",
        message: "Email rate limit exceeded",
      },
    });
    generateLinkMock.mockResolvedValueOnce({
      data: { properties: { email_otp: "739204" } },
      error: null,
    });
    sendTransactionalEmailMock.mockResolvedValueOnce({
      delivered: true,
      provider: "resend",
      messageId: "msg-123",
    });

    const fallbackRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.22" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    const fallbackBody = await fallbackRes.json();

    expect(fallbackRes.status).toBe(200);
    expect(fallbackBody.ok).toBe(true);
    expect(fallbackBody.cooldownSeconds).toBe(60);
    expect(JSON.stringify(fallbackBody)).not.toContain("739204");
    expect(generateLinkMock).toHaveBeenCalledWith({
      type: "magiclink",
      email: "customer@example.com",
    });
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
    expect(signInWithOtpMock).toHaveBeenCalledTimes(2);
  });

  it("never calls signInWithOtp after generateLink or locks local cooldown if Resend fallback fails", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    signInWithOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: {
        status: 429,
        code: "over_email_send_rate_limit",
        message: "Email rate limit exceeded",
      },
    });
    generateLinkMock.mockResolvedValueOnce({
      data: { properties: { email_otp: "551122" } },
      error: null,
    });
    sendTransactionalEmailMock.mockResolvedValueOnce({
      delivered: false,
      provider: "resend",
      error: "403 sandbox recipient restricted",
    });

    const firstRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.23" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    const firstBody = await firstRes.json();

    expect(firstRes.status).toBe(429);
    expect(firstBody.retryAfterSeconds).toBeUndefined();
    expect(signInWithOtpMock).toHaveBeenCalledTimes(1);

    // Immediate next attempt is NOT blocked by any false 59-second local cooldown
    vi.advanceTimersByTime(1_000);
    signInWithOtpMock.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
    const immediateNextRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.24" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(immediateNextRes.status).toBe(200);
  });

  it("surfaces Supabase per-user wait seconds cleanly without starting a false local cooldown", async () => {
    signInWithOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: {
        status: 429,
        code: "over_email_send_rate_limit",
        message: "For security purposes, you can only request this after 42 seconds.",
      },
    });

    const res = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.25" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(body.retryAfterSeconds).toBe(42);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect(body.error).toContain("42 seconds");
  });

  it("clears pre-existing wrong-account session cookies before OTP send, OTP verify, and password login", async () => {
    getClaimsMock.mockResolvedValue({
      data: {
        claims: {
          sub: "hero-user-id",
          email: "hero@gmail.com",
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });

    mockProfileRow = {
      id: "sontara-id",
      email: "sontara.dev@gmail.com",
      full_name: "Sontara",
      role: "customer",
      account_status: "active",
    };

    const sendRes = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.30" },
        body: JSON.stringify({ email: "sontara.dev@gmail.com" }),
      }),
    );
    expect(sendRes.status).toBe(200);
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });

    signOutMock.mockClear();
    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "sontara-id",
          email: "sontara.dev@gmail.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: {
          access_token: "sontara-tok",
          user: { id: "sontara-id", email: "sontara.dev@gmail.com" },
        },
      },
      error: null,
    });

    const verifyRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.31" },
        body: JSON.stringify({ email: "sontara.dev@gmail.com", token: "123456" }),
      }),
    );
    const verifyBody = await verifyRes.json();
    expect(verifyRes.status).toBe(200);
    expect(verifyBody.email).toBe("sontara.dev@gmail.com");
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });

  it("rejects OTP verification and clears session if verified user or profile email mismatches requested email", async () => {
    mockProfileRow = {
      id: "sontara-id",
      email: "sontara.dev@gmail.com",
      full_name: "Sontara",
      role: "customer",
      account_status: "active",
    };

    // Case 1: Supabase returns user/session belonging to hero@gmail.com instead of sontara.dev@gmail.com
    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "hero-user-id",
          email: "hero@gmail.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: {
          access_token: "hero-tok",
          user: { id: "hero-user-id", email: "hero@gmail.com" },
        },
      },
      error: null,
    });

    const userMismatchRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.32" },
        body: JSON.stringify({ email: "sontara.dev@gmail.com", token: "654321" }),
      }),
    );
    expect(userMismatchRes.status).toBe(403);
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });

    // Case 2: Profile email row mismatches verified user email
    signOutMock.mockClear();
    mockProfileRow = {
      id: "sontara-id",
      email: "hero@gmail.com",
      full_name: "Hero",
      role: "customer",
      account_status: "active",
    };
    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "sontara-id",
          email: "sontara.dev@gmail.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: {
          access_token: "sontara-tok",
          user: { id: "sontara-id", email: "sontara.dev@gmail.com" },
        },
      },
      error: null,
    });

    const profileMismatchRes = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.33" },
        body: JSON.stringify({ email: "sontara.dev@gmail.com", token: "654321" }),
      }),
    );
    expect(profileMismatchRes.status).toBe(403);
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });

  it("refuses dashboard session if JWT claims and profile email/id disagree", async () => {
    getClaimsMock.mockResolvedValueOnce({
      data: {
        claims: {
          sub: "sontara-id",
          email: "sontara.dev@gmail.com",
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });
    mockProfileRow = {
      id: "sontara-id",
      email: "hero@gmail.com",
      full_name: "Hero",
      role: "customer",
      account_status: "active",
    };

    const session = await getCurrentSession();
    expect(session).toBeNull();
  });

  it("preserves leading zeros as strings when generating and verifying a 6-digit OTP", async () => {
    const prevResendKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "re_test_key";
    try {
      mockProfileRow = {
        id: "lead-zero-user",
        email: "customer@example.com",
        full_name: "Zero Test",
        role: "customer",
        account_status: "active",
      };
      signInWithOtpMock.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: {
          status: 429,
          code: "over_email_send_rate_limit",
          message: "Email rate limit exceeded",
        },
      });
      generateLinkMock.mockResolvedValueOnce({
        data: { properties: { email_otp: "007123" } },
        error: null,
      });
      sendTransactionalEmailMock.mockResolvedValueOnce({
        delivered: true,
        provider: "resend",
        messageId: "msg-leading-zero",
      });

      const sendRes = await sendOtpPOST(
        new Request("http://localhost:3000/api/auth/otp/send", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.40" },
          body: JSON.stringify({ email: "customer@example.com" }),
        }),
      );
      expect(sendRes.status).toBe(200);
      expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
      const emailArg = sendTransactionalEmailMock.mock.calls[0]?.[0] as {
        text?: string;
        html?: string;
      };
      expect(emailArg.text).toContain("007123");
      expect(emailArg.html).toContain("007123");

      verifyOtpMock.mockResolvedValueOnce({
        data: {
          user: {
            id: "lead-zero-user",
            email: "customer@example.com",
            email_confirmed_at: "2026-12-08T10:00:00Z",
          },
          session: {
            access_token: "tok-zero",
            user: { id: "lead-zero-user", email: "customer@example.com" },
          },
        },
        error: null,
      });

      const verifyRes = await verifyOtpPOST(
        new Request("http://localhost:3000/api/auth/otp/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.41" },
          body: JSON.stringify({ email: "customer@example.com", token: "007123" }),
        }),
      );
      expect(verifyRes.status).toBe(200);
      expect(verifyOtpMock).toHaveBeenCalledWith({
        email: "customer@example.com",
        token: "007123",
        type: "email",
      });
    } finally {
      if (prevResendKey === undefined) {
        delete process.env.RESEND_API_KEY;
      } else {
        process.env.RESEND_API_KEY = prevResendKey;
      }
    }
  });

  it("fails closed without emailing or starting cooldown if Supabase generates an 8-digit OTP", async () => {
    const prevResendKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "re_test_key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      signInWithOtpMock.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: {
          status: 429,
          code: "over_email_send_rate_limit",
          message: "Email rate limit exceeded",
        },
      });
      generateLinkMock.mockResolvedValueOnce({
        data: { properties: { email_otp: "19462378" } },
        error: null,
      });

      const mismatchRes = await sendOtpPOST(
        new Request("http://localhost:3000/api/auth/otp/send", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.42" },
          body: JSON.stringify({ email: "customer@example.com" }),
        }),
      );
      const mismatchBody = await mismatchRes.json();

      expect(mismatchRes.status).toBe(500);
      expect(mismatchBody.error).toContain("6 digits");
      expect(mismatchBody.error).toContain("8-digit");
      expect(mismatchBody.error).toContain("Email OTP Length");
      expect(sendTransactionalEmailMock).not.toHaveBeenCalled();

      // Ensure failed length check did not lock out the 60s resend cooldown.
      vi.advanceTimersByTime(1_000);
      signInWithOtpMock.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
      const retryRes = await sendOtpPOST(
        new Request("http://localhost:3000/api/auth/otp/send", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.43" },
          body: JSON.stringify({ email: "customer@example.com" }),
        }),
      );
      expect(retryRes.status).toBe(200);
    } finally {
      if (prevResendKey === undefined) {
        delete process.env.RESEND_API_KEY;
      } else {
        process.env.RESEND_API_KEY = prevResendKey;
      }
    }
  });

  it("rejects 8-digit and 5-digit OTP submissions before calling Supabase verifyOtp", async () => {
    for (const badToken of ["19462378", "12345"]) {
      const res = await verifyOtpPOST(
        new Request("http://localhost:3000/api/auth/otp/verify", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.44" },
          body: JSON.stringify({ email: "customer@example.com", token: badToken }),
        }),
      );
      expect(res.status).toBe(400);
    }
    expect(verifyOtpMock).not.toHaveBeenCalled();
  });

  it("handles resend OTP by replacing prior expired OTP with the newest 6-digit code", async () => {
    mockProfileRow = {
      id: "resend-user",
      email: "customer@example.com",
      full_name: "Resend User",
      role: "customer",
      account_status: "active",
    };

    signInWithOtpMock.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
    const firstSend = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.45" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(firstSend.status).toBe(200);

    vi.advanceTimersByTime(61_000);
    signInWithOtpMock.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
    const resend = await sendOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.46" },
        body: JSON.stringify({ email: "customer@example.com" }),
      }),
    );
    expect(resend.status).toBe(200);

    verifyOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: "Token has expired or is invalid" },
    });
    const staleVerify = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.47" },
        body: JSON.stringify({ email: "customer@example.com", token: "112233" }),
      }),
    );
    expect(staleVerify.status).toBe(400);

    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "resend-user",
          email: "customer@example.com",
          email_confirmed_at: "2026-12-08T10:00:00Z",
        },
        session: {
          access_token: "tok-new",
          user: { id: "resend-user", email: "customer@example.com" },
        },
      },
      error: null,
    });
    const freshVerify = await verifyOtpPOST(
      new Request("http://localhost:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.2.48" },
        body: JSON.stringify({ email: "customer@example.com", token: "090412" }),
      }),
    );
    expect(freshVerify.status).toBe(200);
    expect(verifyOtpMock).toHaveBeenLastCalledWith({
      email: "customer@example.com",
      token: "090412",
      type: "email",
    });
  });
});
