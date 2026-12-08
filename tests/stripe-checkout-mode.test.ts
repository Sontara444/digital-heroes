import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";

const stripeSessionCreateMock = vi.fn();
const stripeConstructorKeys: string[] = [];
const executeServerPrintJobMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();

type TableRecord = Record<string, unknown>;
let currentDb: Record<string, TableRecord[]>;

function createCheckoutDb() {
  const db: Record<string, TableRecord[]> = {
    saved_designs: [
      {
        id: "design-1",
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
        id: "proof-1",
        saved_design_id: "design-1",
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
  };
  return db;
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
      constructor(apiKey: string) {
        stripeConstructorKeys.push(apiKey);
      }
    },
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => createAdminMock(),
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

import { placeOrder, resolveStripeMode } from "../lib/services/checkout";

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

const SAMPLE_INPUT = {
  designId: "design-1",
  proofId: "proof-1",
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

describe("Stripe Mode Detection & Checkout Safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stripeConstructorKeys.length = 0;
    currentDb = createCheckoutDb();
    delete process.env.STRIPE_SECRET_KEY;

    stripeSessionCreateMock.mockResolvedValue({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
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
  });

  it("distinguishes sk_live_, sk_test_, and unconfigured/invalid keys accurately", () => {
    expect(resolveStripeMode("sk_live_51ExampleLiveKey")).toBe("live");
    expect(resolveStripeMode("  sk_live_51ExampleLiveKey  ")).toBe("live");
    expect(resolveStripeMode("sk_test_51ExampleTestKey")).toBe("test");
    expect(resolveStripeMode("sk_other_something")).toBe("sandbox");
    expect(resolveStripeMode("")).toBe("sandbox");
    expect(resolveStripeMode(undefined)).toBe("sandbox");
  });

  it("uses Stripe Test Mode (never live key, never sandbox fallback) when sk_test_ is configured", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_51MockTestKeyOnly";

    const result = await placeOrder({
      session: SAMPLE_SESSION,
      origin: "http://localhost:3000",
      input: SAMPLE_INPUT,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected success");
    expect(result.body).toMatchObject({
      mode: "stripe",
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_123",
    });

    expect(stripeConstructorKeys).toEqual(["sk_test_51MockTestKeyOnly"]);
    expect(stripeSessionCreateMock).toHaveBeenCalledTimes(1);
    expect(currentDb.orders[0].pipeline_stage).toBe("ORDER");
    expect(currentDb.payments[0]).toMatchObject({
      provider: "stripe",
      gateway_reference: "cs_test_123",
      status: "pending",
    });
    expect(currentDb.order_status_history[0]).toMatchObject({
      to_stage: "ORDER",
    });
    expect(String(currentDb.order_status_history[0].notes)).toContain("Test Mode");
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();
  });

  it("uses Stripe Checkout with sk_live_ only when an sk_live_ key is explicitly provided", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_live_51MockLiveKeyOnly";

    const result = await placeOrder({
      session: SAMPLE_SESSION,
      origin: "https://digitalheroes.example",
      input: SAMPLE_INPUT,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected success");
    expect(result.body.mode).toBe("stripe");
    expect(stripeConstructorKeys).toEqual(["sk_live_51MockLiveKeyOnly"]);
    expect(String(currentDb.order_status_history[0].notes)).not.toContain("Test Mode");
  });

  it("falls back to sandbox_test without calling Stripe when key is missing or invalid", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_not_a_real_prefix";

    const result = await placeOrder({
      session: SAMPLE_SESSION,
      origin: "http://localhost:3000",
      input: SAMPLE_INPUT,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected success");
    expect(result.body.mode).toBe("sandbox_test");
    expect(stripeConstructorKeys).toHaveLength(0);
    expect(stripeSessionCreateMock).not.toHaveBeenCalled();
    expect(currentDb.orders[0].pipeline_stage).toBe("PRODUCTION");
    expect(currentDb.payments[0].provider).toBe("sandbox_test");
    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);
  });
});
