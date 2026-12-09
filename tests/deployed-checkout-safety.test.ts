import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";

const DESIGN_ID = "11111111-1111-4111-8111-111111111111";
const PROOF_ID = "22222222-2222-4222-8222-222222222222";

const stripeSessionCreateMock = vi.fn();
const stripeConstructEventMock = vi.fn();
const stripeConstructorKeys: string[] = [];
const executeServerPrintJobMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();
const handleStripeWebhookEventMock = vi.fn();
const getAuthorizedApiSessionMock = vi.fn();

type TableRecord = Record<string, unknown>;
let currentDb: Record<string, TableRecord[]>;

function createDb() {
  return {
    saved_designs: [
      {
        id: DESIGN_ID,
        user_id: "user-1",
        product_id: "prod-1",
        title: "Race Bib Run",
        configuration_snapshot: {
          productSlug: "tyvek-race-bib",
          productName: "Tyvek Race Bib",
        },
      },
    ],
    proofs: [
      {
        id: PROOF_ID,
        saved_design_id: DESIGN_ID,
        user_id: "user-1",
        status: "approved",
        version_label: "v1",
      },
    ],
    orders: [],
    order_items: [],
    invoices: [],
    order_status_history: [],
    payments: [],
    notification_logs: [],
  } as Record<string, TableRecord[]>;
}

function createAdminMock() {
  function makeQuery(table: string) {
    let op: "select" | "insert" = "select";
    let payload: TableRecord | null = null;
    const filters: Array<(row: TableRecord) => boolean> = [];

    const execute = (mode: "many" | "single") => {
      const rows = currentDb[table] ?? [];
      if (op === "insert" && payload) {
        const row = {
          id: `${table}-${rows.length + 1}`,
          ...payload,
        };
        rows.push(row);
        return { data: mode === "single" ? row : [row], error: null };
      }

      const matched = rows.filter((r) => filters.every((fn) => fn(r)));
      if (mode === "single") {
        return matched[0]
          ? { data: matched[0], error: null }
          : { data: null, error: { message: "Not found" } };
      }
      return { data: matched, error: null };
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      insert: (data: TableRecord) => {
        op = "insert";
        payload = data;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters.push((row) => row[col] === val);
        return builder;
      },
      single: () => Promise.resolve(execute("single")),
      then: (
        onFulfilled: (v: unknown) => unknown,
        onRejected?: (r: unknown) => unknown,
      ) => Promise.resolve(execute("many")).then(onFulfilled, onRejected),
    };

    return builder;
  }

  return {
    from: (table: string) => makeQuery(table),
  };
}

vi.mock("stripe", () => {
  return {
    default: class MockStripe {
      checkout = {
        sessions: {
          create: (...args: unknown[]) => stripeSessionCreateMock(...args),
        },
      };
      webhooks = {
        constructEvent: (...args: unknown[]) => stripeConstructEventMock(...args),
      };
      constructor(apiKey: string) {
        stripeConstructorKeys.push(apiKey);
      }
    },
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => createAdminMock(),
}));

vi.mock("@/lib/auth/session", () => ({
  getAuthorizedApiSession: (...args: unknown[]) => getAuthorizedApiSessionMock(...args),
}));

vi.mock("@/lib/services/pricing-catalogue", () => ({
  getAllConfigurationBundles: async (): Promise<ProductConfigurationBundle[]> => [
    {
      division: {
        id: "div-1",
        name: "Race & Event Numbers",
        slug: "race-event-numbers",
        tagline: "Race bibs",
        description: "Durable bibs",
        sortOrder: 1,
        isActive: true,
      },
      product: {
        id: "prod-1",
        divisionId: "div-1",
        name: "Tyvek Race Bib",
        slug: "tyvek-race-bib",
        summary: "Race bibs",
        parameterSchema: {
          minWidthMm: 50,
          maxWidthMm: 400,
          minHeightMm: 50,
          maxHeightMm: 400,
          defaultWidthMm: 210,
          defaultHeightMm: 148,
          allowedOrientations: ["landscape"],
          minQuantity: 20,
          supportsCsvVariableData: true,
          defaultBleedMm: 3,
          targetDpi: 300,
        },
        isActive: true,
      },
      materials: [
        {
          id: "mat-1",
          productId: "prod-1",
          name: "Standard Tyvek",
          code: "std",
          finish: "Matte",
          costMultiplier: 1,
          thicknessLabel: "105gsm",
          isActive: true,
        },
      ],
      templates: [],
      pricingRule: {
        id: "rule-1",
        productId: "prod-1",
        baseSetupFee: 10,
        ratePerSqCm: 0.005,
        minUnitPrice: 0.75,
        vatRate: 0.2,
      },
      discountTiers: [],
    },
  ],
}));

vi.mock("@/lib/services/print-engine", () => ({
  executeServerPrintJob: (...args: unknown[]) => executeServerPrintJobMock(...args),
}));

vi.mock("@/lib/services/email", () => ({
  sendTransactionalEmail: (...args: unknown[]) => sendTransactionalEmailMock(...args),
}));

vi.mock("@/lib/services/stripe-webhook", () => ({
  handleStripeWebhookEvent: (...args: unknown[]) => handleStripeWebhookEventMock(...args),
}));

import {
  isDeployedRuntime,
  normalizeEnvSecret,
  placeOrder,
  resolveStripeMode,
} from "../lib/services/checkout";
import { POST as checkoutPOST } from "../app/api/checkout/route";
import { GET as healthGET } from "../app/api/health/route";
import { POST as webhookPOST } from "../app/api/webhooks/stripe/route";

const SAMPLE_SESSION: SessionContext = {
  userId: "user-1",
  email: "runner@example.com",
  emailVerified: true,
  profile: {
    id: "user-1",
    email: "runner@example.com",
    fullName: "Alex Morgan",
    phone: null,
    role: "customer",
    organizationId: null,
    accountStatus: "active",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
};

const VALID_PAYLOAD = {
  designId: DESIGN_ID,
  proofId: PROOF_ID,
  materialCode: "std",
  widthMm: 210,
  heightMm: 148,
  quantity: 50,
  shippingAddress: {
    fullName: "Alex Morgan",
    company: "",
    line1: "14 Studio Way",
    city: "Bristol",
    postcode: "BS1 4TR",
    country: "United Kingdom",
  },
};

describe("Deployed Checkout & Stripe Env Safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stripeConstructorKeys.length = 0;
    currentDb = createDb();
    vi.unstubAllEnvs();
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");

    getAuthorizedApiSessionMock.mockResolvedValue(SAMPLE_SESSION);

    stripeSessionCreateMock.mockResolvedValue({
      id: "cs_test_deployed_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_deployed_123",
    });

    executeServerPrintJobMock.mockResolvedValue({
      unlocked: true,
      outputDirectory: "out",
      fileCount: 2,
    });

    sendTransactionalEmailMock.mockResolvedValue({
      delivered: false,
      provider: "dev-log",
    });

    stripeConstructEventMock.mockReturnValue({
      id: "evt_test_123",
      type: "checkout.session.completed",
      livemode: false,
      data: { object: {} },
    });

    handleStripeWebhookEventMock.mockResolvedValue({
      received: true,
      eventId: "evt_test_123",
      eventType: "checkout.session.completed",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("normalizes quoted env secrets cleanly and avoids false sandbox classification", () => {
    expect(normalizeEnvSecret(undefined)).toBeUndefined();
    expect(normalizeEnvSecret('  ""  ')).toBeUndefined();
    expect(normalizeEnvSecret(' "sk_test_abc123" ')).toBe("sk_test_abc123");
    expect(normalizeEnvSecret(" 'whsec_xyz789' ")).toBe("whsec_xyz789");

    expect(resolveStripeMode('"sk_test_abc123"')).toBe("test");
    expect(resolveStripeMode("'sk_live_abc123'")).toBe("live");
    expect(resolveStripeMode('"rk_test_restricted"')).toBe("sandbox");
  });

  it("detects deployed runtimes accurately for Vercel and production builds", () => {
    expect(isDeployedRuntime()).toBe(false);

    vi.stubEnv("VERCEL", "1");
    expect(isDeployedRuntime()).toBe(true);

    vi.unstubAllEnvs();
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(isDeployedRuntime()).toBe(true);

    vi.unstubAllEnvs();
    vi.stubEnv("NODE_ENV", "production");
    expect(isDeployedRuntime()).toBe(true);

    vi.stubEnv("STRIPE_ALLOW_SANDBOX_FALLBACK", "true");
    expect(isDeployedRuntime()).toBe(false);
  });

  it("fails closed with 503 instead of creating sandbox-paid orders when STRIPE_SECRET_KEY is missing or wrong on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");

    const missingKeyRes = await placeOrder({
      session: SAMPLE_SESSION,
      origin: "https://digital-heroes.vercel.app",
      input: VALID_PAYLOAD,
    });
    expect(missingKeyRes.ok).toBe(false);
    if (!missingKeyRes.ok) {
      expect(missingKeyRes.status).toBe(503);
      expect(missingKeyRes.error).toContain("STRIPE_SECRET_KEY");
    }
    expect(currentDb.orders).toHaveLength(0);
    expect(currentDb.payments).toHaveLength(0);
    expect(stripeSessionCreateMock).not.toHaveBeenCalled();

    vi.stubEnv("STRIPE_SECRET_KEY", "rk_test_restricted_123");
    const restrictedKeyRes = await placeOrder({
      session: SAMPLE_SESSION,
      origin: "https://digital-heroes.vercel.app",
      input: VALID_PAYLOAD,
    });
    expect(restrictedKeyRes.ok).toBe(false);
    if (!restrictedKeyRes.ok) {
      expect(restrictedKeyRes.status).toBe(503);
      expect(restrictedKeyRes.error).toContain("rk_");
    }
    expect(currentDb.orders).toHaveLength(0);
    expect(currentDb.payments).toHaveLength(0);

    vi.stubEnv("STRIPE_SECRET_KEY", "pk_test_publishable_123");
    const pkKeyRes = await placeOrder({
      session: SAMPLE_SESSION,
      origin: "https://digital-heroes.vercel.app",
      input: VALID_PAYLOAD,
    });
    expect(pkKeyRes.ok).toBe(false);
    if (!pkKeyRes.ok) {
      expect(pkKeyRes.status).toBe(503);
      expect(pkKeyRes.error).toContain("publishable key");
    }
    expect(currentDb.orders).toHaveLength(0);
    expect(currentDb.payments).toHaveLength(0);
  });

  it("creates a real Stripe Checkout session on Vercel even if STRIPE_SECRET_KEY is pasted with wrapping quotes and uses forwarded HTTPS origin", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("STRIPE_SECRET_KEY", ' "sk_test_vercel_quoted_key_51" ');

    const req = new Request("http://127.0.0.1:3000/api/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-host": "digital-heroes-git-preview.vercel.app",
        "x-forwarded-proto": "https",
        "x-forwarded-for": "203.0.113.55",
      },
      body: JSON.stringify(VALID_PAYLOAD),
    });

    const response = await checkoutPOST(req);
    expect(response.status).toBe(200);
    const json = (await response.json()) as {
      mode?: string;
      checkoutUrl?: string;
      orderNumber?: string;
    };

    expect(json.mode).toBe("stripe");
    expect(json.checkoutUrl).toBe("https://checkout.stripe.com/c/pay/cs_test_deployed_123");
    expect(stripeConstructorKeys).toEqual(["sk_test_vercel_quoted_key_51"]);

    const createPayload = stripeSessionCreateMock.mock.calls[0]?.[0] as {
      success_url: string;
      cancel_url: string;
    };
    expect(createPayload.success_url).toMatch(
      /^https:\/\/digital-heroes-git-preview\.vercel\.app\/dashboard\/orders\?/,
    );
    expect(createPayload.cancel_url).toMatch(
      /^https:\/\/digital-heroes-git-preview\.vercel\.app\/checkout\?/,
    );

    // Order must stay unpaid / in ORDER stage until Stripe confirms payment
    expect(currentDb.orders).toHaveLength(1);
    expect(currentDb.orders[0].pipeline_stage).toBe("ORDER");
    expect(currentDb.payments).toHaveLength(1);
    expect(currentDb.payments[0].status).toBe("pending");
    expect(currentDb.payments[0].provider).toBe("stripe");
  });

  it("returns HTTP 503 on POST /api/checkout in Vercel without STRIPE_SECRET_KEY", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");

    const req = new Request("https://digital-heroes.vercel.app/api/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.56",
      },
      body: JSON.stringify(VALID_PAYLOAD),
    });

    const response = await checkoutPOST(req);
    expect(response.status).toBe(503);
    const json = (await response.json()) as { error?: string };
    expect(json.error).toContain("STRIPE_SECRET_KEY");
    expect(currentDb.orders).toHaveLength(0);
    expect(currentDb.payments).toHaveLength(0);
  });

  it("strips wrapping quotes when verifying webhooks and checking livemode consistency", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", '"sk_test_webhook_123"');
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "'whsec_webhook_456'");

    const req = new Request("https://digital-heroes.vercel.app/api/webhooks/stripe", {
      method: "POST",
      headers: {
        "stripe-signature": "t=1700000000,v1=sig",
      },
      body: JSON.stringify({ id: "evt_test_123" }),
    });

    const response = await webhookPOST(req);
    expect(response.status).toBe(200);
    expect(stripeConstructorKeys).toEqual(["sk_test_webhook_123"]);
    expect(stripeConstructEventMock).toHaveBeenCalledWith(
      JSON.stringify({ id: "evt_test_123" }),
      "t=1700000000,v1=sig",
      "whsec_webhook_456",
    );
  });

  it("exposes non-secret Stripe deployment readiness flags on GET /api/health", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");

    const unconfiguredRes = await healthGET();
    expect(unconfiguredRes.status).toBe(200);
    const unconfiguredJson = (await unconfiguredRes.json()) as Record<string, unknown>;
    expect(unconfiguredJson).toMatchObject({
      status: "ok",
      stripeMode: "sandbox",
      stripeCheckoutReady: false,
      stripeWebhookConfigured: false,
      sandboxFallbackActive: false,
    });

    vi.stubEnv("STRIPE_SECRET_KEY", '"sk_test_health_secret_value"');
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", '"whsec_health_secret_value"');

    const readyRes = await healthGET();
    expect(readyRes.status).toBe(200);
    const readyText = await readyRes.text();
    expect(readyText).not.toContain("sk_test_");
    expect(readyText).not.toContain("whsec_");
    expect(JSON.parse(readyText)).toMatchObject({
      status: "ok",
      stripeMode: "test",
      stripeCheckoutReady: true,
      stripeWebhookConfigured: true,
      sandboxFallbackActive: false,
    });
  });
});
