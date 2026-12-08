import { beforeEach, describe, expect, it, vi } from "vitest";

const signUpMock = vi.fn();
const signInWithPasswordMock = vi.fn();
const signOutMock = vi.fn();
const resendMock = vi.fn();
const verifyOtpMock = vi.fn();
const exchangeCodeForSessionMock = vi.fn();
const getUserMock = vi.fn();
const getClaimsMock = vi.fn();
const getSessionMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();

const profileUpdates: Array<{ table: string; op: string; data: unknown }> = [];
let mockProfileRow: Record<string, unknown> | null = {
  id: "user-1",
  email: "newuser@example.com",
  full_name: "Alex Morgan",
  phone: null,
  role: "customer",
  organization_id: null,
  account_status: "pending",
  created_at: "2026-12-08T10:00:00Z",
  updated_at: "2026-12-08T10:00:00Z",
};

function makeDbClient() {
  return {
    from: (table: string) => {
      let currentOp = "select";
      let payload: unknown = null;
      const builder: Record<string, unknown> = {
        select: () => builder,
        upsert: (data: unknown) => {
          currentOp = "upsert";
          payload = data;
          profileUpdates.push({ table, op: "upsert", data });
          if (table === "profiles" && typeof data === "object" && data !== null) {
            mockProfileRow = {
              ...(mockProfileRow ?? {}),
              ...(data as Record<string, unknown>),
            };
          }
          return builder;
        },
        update: (data: unknown) => {
          currentOp = "update";
          payload = data;
          profileUpdates.push({ table, op: "update", data });
          if (table === "profiles" && typeof data === "object" && data !== null && mockProfileRow) {
            mockProfileRow = {
              ...mockProfileRow,
              ...(data as Record<string, unknown>),
            };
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
        maybeSingle: () =>
          Promise.resolve({ data: mockProfileRow, error: null }),
        then: (
          onFulfilled: (v: unknown) => unknown,
          onRejected?: (r: unknown) => unknown,
        ) =>
          Promise.resolve({
            data: currentOp === "select" ? (mockProfileRow ? [mockProfileRow] : []) : payload,
            error: null,
          }).then(onFulfilled, onRejected),
      };
      return builder;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      signUp: (...args: unknown[]) => signUpMock(...args),
      signInWithPassword: (...args: unknown[]) => signInWithPasswordMock(...args),
      signOut: (...args: unknown[]) => signOutMock(...args),
      resend: (...args: unknown[]) => resendMock(...args),
      verifyOtp: (...args: unknown[]) => verifyOtpMock(...args),
      exchangeCodeForSession: (...args: unknown[]) => exchangeCodeForSessionMock(...args),
      getUser: (...args: unknown[]) => getUserMock(...args),
      getClaims: (...args: unknown[]) => getClaimsMock(...args),
      getSession: (...args: unknown[]) => getSessionMock(...args),
    },
    ...makeDbClient(),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => makeDbClient(),
}));

vi.mock("@/lib/services/email", () => ({
  escapeHtml: (v: unknown) => String(v ?? ""),
  sendTransactionalEmail: (...args: unknown[]) => sendTransactionalEmailMock(...args),
}));

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

import {
  buildEmailVerificationRedirectUrl,
  getSafeRedirectPath,
  resolveAppOrigin,
} from "../lib/auth/redirect-url";
import { resetRateLimitStore } from "../lib/security/rate-limit";
import {
  getAuthorizedApiSession,
  requireAuthenticatedUser,
} from "../lib/auth/session";
import { POST as signupPOST } from "../app/api/auth/signup/route";
import { POST as loginPOST } from "../app/api/auth/login/route";
import { POST as resendPOST } from "../app/api/auth/resend-verification/route";
import { GET as callbackGET } from "../app/auth/callback/route";

describe("Auth Redirect URL Helper", () => {
  it("builds local and reverse-proxied production callback URLs safely", () => {
    const localReq = new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
    });
    expect(resolveAppOrigin(localReq)).toBe("http://localhost:3000");
    expect(buildEmailVerificationRedirectUrl(localReq, "/checkout")).toBe(
      "http://localhost:3000/auth/callback?next=%2Fcheckout",
    );

    const prodReq = new Request("http://127.0.0.1:3000/api/auth/signup", {
      method: "POST",
      headers: {
        "x-forwarded-host": "digitalheroes.vercel.app",
        "x-forwarded-proto": "https",
      },
    });
    expect(resolveAppOrigin(prodReq)).toBe("https://digitalheroes.vercel.app");
    expect(buildEmailVerificationRedirectUrl(prodReq)).toBe(
      "https://digitalheroes.vercel.app/auth/callback",
    );
  });

  it("blocks external or protocol-relative redirect paths", () => {
    expect(getSafeRedirectPath("//evil.example/steal", "/dashboard")).toBe("/dashboard");
    expect(getSafeRedirectPath("https://evil.example", "/dashboard")).toBe("/dashboard");
    expect(getSafeRedirectPath("/checkout?designId=1", "/dashboard")).toBe(
      "/checkout?designId=1",
    );
  });
});

describe("Email Verification Flow (Signup, Login Guard, Resend & Callback)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    profileUpdates.length = 0;
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";

    mockProfileRow = {
      id: "user-1",
      email: "newuser@example.com",
      full_name: "Alex Morgan",
      phone: null,
      role: "customer",
      organization_id: null,
      account_status: "pending",
      created_at: "2026-12-08T10:00:00Z",
      updated_at: "2026-12-08T10:00:00Z",
    };

    signOutMock.mockResolvedValue({ error: null });
    sendTransactionalEmailMock.mockResolvedValue({ delivered: true, provider: "resend" });
    getSessionMock.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  });

  it("registers new user with Supabase emailRedirectTo, keeps profile pending, and requires verification", async () => {
    signUpMock.mockResolvedValue({
      data: {
        user: {
          id: "user-1",
          email: "newuser@example.com",
          email_confirmed_at: null,
          identities: [{ id: "id-1" }],
        },
        session: null,
      },
      error: null,
    });

    const req = new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.1" },
      body: JSON.stringify({
        fullName: "Alex Morgan",
        email: "newuser@example.com",
        password: "Password123!",
      }),
    });

    const res = await signupPOST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      requiresEmailVerification: true,
      email: "newuser@example.com",
    });

    expect(signUpMock).toHaveBeenCalledWith({
      email: "newuser@example.com",
      password: "Password123!",
      options: {
        data: { full_name: "Alex Morgan" },
        emailRedirectTo: "http://localhost:3000/auth/callback",
      },
    });
    expect(mockProfileRow?.account_status).toBe("pending");
    expect(sendTransactionalEmailMock).not.toHaveBeenCalled();
  });

  it("rejects duplicate signup when Supabase returns empty identities", async () => {
    signUpMock.mockResolvedValue({
      data: {
        user: {
          id: "user-1",
          email: "existing@example.com",
          email_confirmed_at: "2026-12-01T00:00:00Z",
          identities: [],
        },
        session: null,
      },
      error: null,
    });

    const req = new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.2" },
      body: JSON.stringify({
        fullName: "Alex Morgan",
        email: "existing@example.com",
        password: "Password123!",
      }),
    });

    const res = await signupPOST(req);
    expect(res.status).toBe(409);
  });

  it("blocks unverified login attempts with 403 and prompts verification resend", async () => {
    signInWithPasswordMock.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });

    const req = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.3" },
      body: JSON.stringify({
        email: "newuser@example.com",
        password: "Password123!",
      }),
    });

    const res = await loginPOST(req);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toMatchObject({
      error: "Please confirm your email address before signing in.",
      requiresEmailVerification: true,
    });
  });

  it("resends signup verification emails with dynamic callback URL", async () => {
    resendMock.mockResolvedValue({ data: {}, error: null });

    const req = new Request("https://digitalheroes.co.in/api/auth/resend-verification", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.4" },
      body: JSON.stringify({ email: "newuser@example.com", next: "/checkout" }),
    });

    const res = await resendPOST(req);
    expect(res.status).toBe(200);
    expect(resendMock).toHaveBeenCalledWith({
      type: "signup",
      email: "newuser@example.com",
      options: {
        emailRedirectTo: "https://digitalheroes.co.in/auth/callback?next=%2Fcheckout",
      },
    });
  });

  it("verifies token_hash link, activates pending profile, sends welcome email, and redirects to dashboard", async () => {
    verifyOtpMock.mockResolvedValue({
      data: {
        user: {
          id: "user-1",
          email: "newuser@example.com",
          email_confirmed_at: "2026-12-08T18:00:00Z",
          user_metadata: { full_name: "Alex Morgan" },
        },
        session: { access_token: "session-token" },
      },
      error: null,
    });

    const req = new Request(
      "http://localhost:3000/auth/callback?token_hash=abc123&type=signup",
    );
    const res = await callbackGET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard?verified=1");
    expect(mockProfileRow?.account_status).toBe("active");
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
  });

  it("handles expired, pkce_mismatch, and invalid verification links cleanly", async () => {
    // 1. Provider expired query param redirect
    const expiredQueryRes = await callbackGET(
      new Request(
        "http://localhost:3000/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
      ),
    );
    expect(expiredQueryRes.headers.get("location")).toBe(
      "http://localhost:3000/login?verification=expired",
    );

    // 2. Expired or already-used OTP error from Supabase
    verifyOtpMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { code: "otp_expired", message: "Token has expired or is invalid" },
    });
    const usedTokenRes = await callbackGET(
      new Request("http://localhost:3000/auth/callback?token_hash=used&type=signup"),
    );
    expect(usedTokenRes.headers.get("location")).toBe(
      "http://localhost:3000/login?verification=expired",
    );

    // 3. PKCE code opened in a different browser
    exchangeCodeForSessionMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: "invalid request: both auth code and code verifier should be non-empty" },
    });
    const pkceMismatchRes = await callbackGET(
      new Request("http://localhost:3000/auth/callback?code=pkce-code-1"),
    );
    expect(pkceMismatchRes.headers.get("location")).toBe(
      "http://localhost:3000/login?verification=pkce_mismatch",
    );

    // 4. Missing code/token_hash
    const missingParamsRes = await callbackGET(
      new Request("http://localhost:3000/auth/callback"),
    );
    expect(missingParamsRes.headers.get("location")).toBe(
      "http://localhost:3000/login?verification=invalid",
    );
  });

  it("blocks unverified sessions from protected APIs and server pages", async () => {
    getClaimsMock.mockResolvedValue({
      data: {
        claims: {
          sub: "user-1",
          email: "newuser@example.com",
          user_metadata: { email_verified: false },
        },
      },
      error: null,
    });

    const apiSession = await getAuthorizedApiSession(["customer", "admin"]);
    expect(apiSession).toBeNull();

    await expect(requireAuthenticatedUser()).rejects.toThrow(
      "NEXT_REDIRECT:/login?verification=required",
    );
  });
});
