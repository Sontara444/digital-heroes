import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getClaimsMock = vi.fn();
const getUserMock = vi.fn();
const verifyOtpMock = vi.fn();
const exchangeCodeForSessionMock = vi.fn();
const getSessionMock = vi.fn();
const signOutMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();
const proxyGetClaimsMock = vi.fn();

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

let mockSessionActive = true;
let mockEmailVerified = true;
let mockAccountStatus: "active" | "pending" | "suspended" = "active";

const BUNDLE_FIXTURE = [
  {
    product: {
      id: "11111111-1111-4111-8111-111111111111",
      divisionId: "22222222-2222-4222-8222-222222222222",
      name: "Custom Vinyl Sticker",
      slug: "custom-vinyl-sticker",
      summary: "Weatherproof stickers",
      isActive: true,
      parameterSchema: {
        minWidthMm: 20,
        maxWidthMm: 500,
        minHeightMm: 20,
        maxHeightMm: 500,
        defaultWidthMm: 90,
        defaultHeightMm: 55,
        defaultBleedMm: 3,
        targetDpi: 300,
        minQuantity: 10,
        allowedOrientations: ["landscape", "portrait", "square"],
        supportsCsvVariableData: false,
      },
    },
    division: null,
    materials: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        productId: "11111111-1111-4111-8111-111111111111",
        name: "Gloss Vinyl",
        code: "vinyl-gloss",
        finish: "High Gloss",
        costMultiplier: 1.08,
        thicknessLabel: "100 micron",
        isActive: true,
      },
    ],
    templates: [],
    pricingRule: {
      id: "44444444-4444-4444-8444-444444444444",
      productId: "11111111-1111-4111-8111-111111111111",
      setupFeeGbp: 8,
      ratePerSqCmGbp: 0.012,
      minUnitPriceGbp: 0.35,
      vatRatePercent: 20,
    },
    discountTiers: [],
  },
];

function makeDbBuilder() {
  const builder: Record<string, unknown> = {
    select: () => builder,
    insert: () => builder,
    upsert: () => builder,
    update: () => builder,
    eq: () => builder,
    single: () =>
      Promise.resolve({
        data: {
          id: "user-1",
          quote_number: "QT-20261209-TEST",
          order_number: "DH-20261209-TEST",
          email: "customer@example.com",
          full_name: "Alex Morgan",
          phone: null,
          role: "customer",
          organization_id: null,
          account_status: mockAccountStatus,
          created_at: "2026-12-09T00:00:00Z",
          updated_at: "2026-12-09T00:00:00Z",
        },
        error: null,
      }),
    maybeSingle: () =>
      Promise.resolve({
        data: {
          role: "customer",
          account_status: mockAccountStatus,
          full_name: "Alex Morgan",
        },
        error: null,
      }),
    then: (onFulfilled: (v: unknown) => unknown, onRejected?: (r: unknown) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected),
  };
  return builder;
}

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getClaims: (...args: unknown[]) => proxyGetClaimsMock(...args),
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getClaims: (...args: unknown[]) => getClaimsMock(...args),
      getUser: (...args: unknown[]) => getUserMock(...args),
      verifyOtp: (...args: unknown[]) => verifyOtpMock(...args),
      exchangeCodeForSession: (...args: unknown[]) => exchangeCodeForSessionMock(...args),
      getSession: (...args: unknown[]) => getSessionMock(...args),
      signOut: (...args: unknown[]) => signOutMock(...args),
    },
    from: () => makeDbBuilder(),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => makeDbBuilder(),
  }),
}));

vi.mock("@/lib/services/email", () => ({
  escapeHtml: (v: unknown) => String(v ?? ""),
  sendTransactionalEmail: (...args: unknown[]) => sendTransactionalEmailMock(...args),
}));

vi.mock("@/lib/services/pricing-catalogue", () => ({
  getAllConfigurationBundles: async () => BUNDLE_FIXTURE,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

import { proxy } from "../proxy";
import {
  buildAuthHrefWithIntent,
  buildLoginRedirectUrl,
  extractNextRedirectPath,
} from "../lib/auth/redirect-url";
import { requireAuthenticatedUser } from "../lib/auth/session";
import { resetRateLimitStore } from "../lib/security/rate-limit";
import { GET as callbackGET } from "../app/auth/callback/route";
import { POST as quotesPOST } from "../app/api/quotes/route";
import { POST as designsPOST } from "../app/api/designs/route";
import { POST as uploadPOST } from "../app/api/assets/upload/route";
import { POST as proofsPOST } from "../app/api/proofs/route";
import { POST as checkoutPOST } from "../app/api/checkout/route";
import { POST as reorderPOST } from "../app/api/orders/[orderId]/reorder/route";

function setMockAuthState(opts: {
  signedIn: boolean;
  emailVerified?: boolean;
  accountStatus?: "active" | "pending" | "suspended";
}) {
  mockSessionActive = opts.signedIn;
  mockEmailVerified = opts.emailVerified ?? false;
  mockAccountStatus = opts.accountStatus ?? "active";

  if (!opts.signedIn) {
    getClaimsMock.mockResolvedValue({ data: { claims: null }, error: null });
    proxyGetClaimsMock.mockResolvedValue({ data: { claims: null }, error: null });
    return;
  }

  const claimsPayload = {
    data: {
      claims: {
        sub: "user-1",
        email: "customer@example.com",
        user_metadata: { email_verified: opts.emailVerified ?? false },
      },
    },
    error: null,
  };
  getClaimsMock.mockResolvedValue(claimsPayload);
  proxyGetClaimsMock.mockResolvedValue(claimsPayload);
}

describe("Guest Browsing & Protected Workflow Intent Helpers", () => {
  it("preserves full route + query intent in login and signup URLs while blocking open redirects", () => {
    const designerTarget =
      "/designer?product=custom-vinyl-sticker&w=90&h=55&ori=landscape&mat=vinyl-gloss&qty=100";
    const loginUrl = buildLoginRedirectUrl(designerTarget);
    expect(loginUrl).toBe(`/login?next=${encodeURIComponent(designerTarget)}`);
    expect(extractNextRedirectPath(loginUrl)).toBe(designerTarget);

    expect(buildAuthHrefWithIntent("/signup", designerTarget)).toBe(
      `/signup?next=${encodeURIComponent(designerTarget)}`,
    );
    expect(buildAuthHrefWithIntent("/login", "//evil.example/phish")).toBe("/login");
    expect(buildLoginRedirectUrl("https://evil.example/steal")).toBe("/login");
  });
});

describe("Proxy Route Protection (Guest vs Unverified vs Verified User)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  });

  it.each([
    "/",
    "/divisions/labels-stickers",
    "/divisions/race-event-numbers",
    "/gallery",
    "/configure",
    "/configure?product=custom-vinyl-sticker&w=90&h=55&qty=100",
    "/login",
    "/signup",
  ])("allows guests to browse public storefront route %s without signing in", async (path) => {
    const req = new NextRequest(`http://localhost:3000${path}`);
    const res = await proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects unauthenticated guests from /designer and /checkout while preserving query intent", async () => {
    const designerUrl =
      "http://localhost:3000/designer?product=custom-vinyl-sticker&w=90&h=55&ori=landscape&mat=vinyl-gloss&qty=100";
    const designerRes = await proxy(new NextRequest(designerUrl));
    expect(designerRes.status).toBe(307);
    expect(designerRes.headers.get("location")).toBe(
      `http://localhost:3000/login?next=${encodeURIComponent(
        "/designer?product=custom-vinyl-sticker&w=90&h=55&ori=landscape&mat=vinyl-gloss&qty=100",
      )}`,
    );

    const checkoutUrl =
      "http://localhost:3000/checkout?designId=des-123&proofId=prf-456&qty=50";
    const checkoutRes = await proxy(new NextRequest(checkoutUrl));
    expect(checkoutRes.status).toBe(307);
    expect(checkoutRes.headers.get("location")).toBe(
      `http://localhost:3000/login?next=${encodeURIComponent(
        "/checkout?designId=des-123&proofId=prf-456&qty=50",
      )}`,
    );

    const dashboardRes = await proxy(new NextRequest("http://localhost:3000/dashboard/orders"));
    expect(dashboardRes.status).toBe(307);
    expect(dashboardRes.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fdashboard%2Forders",
    );
  });

  it("blocks unverified sessions on /designer and /checkout with verification=required + next", async () => {
    setMockAuthState({ signedIn: true, emailVerified: false, accountStatus: "pending" });

    const req = new NextRequest(
      "http://localhost:3000/designer?product=tyvek-race-bib&qty=250",
      {
        headers: { cookie: "sb-example-auth-token=unverified-jwt" },
      },
    );
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      `http://localhost:3000/login?verification=required&next=${encodeURIComponent(
        "/designer?product=tyvek-race-bib&qty=250",
      )}`,
    );
  });

  it("allows verified authenticated users to access /designer and /checkout", async () => {
    setMockAuthState({ signedIn: true, emailVerified: true, accountStatus: "active" });

    const designerReq = new NextRequest(
      "http://localhost:3000/designer?product=custom-vinyl-sticker",
      { headers: { cookie: "sb-example-auth-token=verified-jwt" } },
    );
    const designerRes = await proxy(designerReq);
    expect(designerRes.status).toBe(200);
    expect(designerRes.headers.get("location")).toBeNull();

    const checkoutReq = new NextRequest(
      "http://localhost:3000/checkout?designId=des-1&proofId=prf-1",
      { headers: { cookie: "sb-example-auth-token=verified-jwt" } },
    );
    const checkoutRes = await proxy(checkoutReq);
    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.headers.get("location")).toBeNull();
  });
});

describe("Server Session & API Authorization Guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
    signOutMock.mockResolvedValue({ error: null });
    sendTransactionalEmailMock.mockResolvedValue({ delivered: true });
    getSessionMock.mockResolvedValue({ data: { session: null } });
  });

  it("preserves next intent when requireAuthenticatedUser rejects an unverified user", async () => {
    setMockAuthState({ signedIn: true, emailVerified: false, accountStatus: "pending" });
    const target = "/designer?product=custom-vinyl-sticker&w=100&h=60";

    await expect(
      requireAuthenticatedUser(buildLoginRedirectUrl(target)),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/login?verification=required&next=${encodeURIComponent(target)}`,
    );
  });

  it("rejects guest and unverified API calls for quotes, designs, uploads, proofs, checkout, and reorder with 401", async () => {
    for (const authState of [
      { signedIn: false },
      { signedIn: true, emailVerified: false, accountStatus: "pending" as const },
    ]) {
      setMockAuthState(authState);
      expect(mockSessionActive).toBe(authState.signedIn);
      expect(mockEmailVerified).toBe(Boolean(authState.emailVerified));

      const ip = authState.signedIn ? "10.0.1.2" : "10.0.1.1";

      const quoteRes = await quotesPOST(
        new Request("http://localhost:3000/api/quotes", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": ip },
          body: JSON.stringify({
            productSlug: "custom-vinyl-sticker",
            materialCode: "vinyl-gloss",
            orientation: "landscape",
            widthMm: 90,
            heightMm: 55,
            quantity: 100,
          }),
        }),
      );
      expect(quoteRes.status).toBe(401);

      const designRes = await designsPOST(
        new Request("http://localhost:3000/api/designs", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": ip },
          body: JSON.stringify({}),
        }),
      );
      expect(designRes.status).toBe(401);

      const uploadRes = await uploadPOST(
        new Request("http://localhost:3000/api/assets/upload", {
          method: "POST",
          headers: { "x-forwarded-for": ip },
        }),
      );
      expect(uploadRes.status).toBe(401);

      const proofRes = await proofsPOST(
        new Request("http://localhost:3000/api/proofs", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": ip },
          body: JSON.stringify({}),
        }),
      );
      expect(proofRes.status).toBe(401);

      const checkoutRes = await checkoutPOST(
        new Request("http://localhost:3000/api/checkout", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": ip },
          body: JSON.stringify({}),
        }),
      );
      expect(checkoutRes.status).toBe(401);

      const reorderRes = await reorderPOST(
        new Request("http://localhost:3000/api/orders/order-1/reorder", {
          method: "POST",
          headers: { "x-forwarded-for": ip },
        }),
        { params: Promise.resolve({ orderId: "order-1" }) },
      );
      expect(reorderRes.status).toBe(401);
    }
  });

  it("allows verified active customers to save quotes after authenticating", async () => {
    setMockAuthState({ signedIn: true, emailVerified: true, accountStatus: "active" });

    const res = await quotesPOST(
      new Request("http://localhost:3000/api/quotes", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.0.1.50" },
        body: JSON.stringify({
          productSlug: "custom-vinyl-sticker",
          materialCode: "vinyl-gloss",
          orientation: "landscape",
          widthMm: 90,
          heightMm: 55,
          quantity: 100,
        }),
      }),
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.saved).toBe(true);
  });

  it("preserves product/designer next URL through email verification callback (both active session and cross-browser fallback)", async () => {
    const targetNext =
      "/designer?product=custom-vinyl-sticker&w=90&h=55&ori=landscape&mat=vinyl-gloss&qty=100";

    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "user-1",
          email: "customer@example.com",
          email_confirmed_at: "2026-12-09T00:00:00Z",
          user_metadata: { full_name: "Alex Morgan" },
        },
        session: { access_token: "session-token" },
      },
      error: null,
    });

    const activeCallbackRes = await callbackGET(
      new Request(
        `http://localhost:3000/auth/callback?token_hash=tok1&type=signup&next=${encodeURIComponent(targetNext)}`,
      ),
    );
    expect(activeCallbackRes.status).toBe(307);
    const activeDest = new URL(activeCallbackRes.headers.get("location")!);
    expect(activeDest.pathname).toBe("/designer");
    expect(activeDest.searchParams.get("product")).toBe("custom-vinyl-sticker");
    expect(activeDest.searchParams.get("w")).toBe("90");
    expect(activeDest.searchParams.get("qty")).toBe("100");
    expect(activeDest.searchParams.get("verified")).toBe("1");

    // Cross-browser fallback (verified without cookie session) still carries next to /login
    verifyOtpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "user-1",
          email: "customer@example.com",
          email_confirmed_at: "2026-12-09T00:00:00Z",
          user_metadata: { full_name: "Alex Morgan" },
        },
        session: null,
      },
      error: null,
    });
    const fallbackRes = await callbackGET(
      new Request(
        `http://localhost:3000/auth/callback?token_hash=tok2&type=signup&next=${encodeURIComponent(targetNext)}`,
      ),
    );
    expect(fallbackRes.status).toBe(307);
    const fallbackUrl = new URL(fallbackRes.headers.get("location")!);
    expect(fallbackUrl.pathname).toBe("/login");
    expect(fallbackUrl.searchParams.get("verified")).toBe("1");
    expect(fallbackUrl.searchParams.get("next")).toBe(targetNext);
  });
});
