import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { SessionContext } from "@/lib/auth/session";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";
import type { DesignDocumentState } from "@/types/domain";

const stripeSessionCreateMock = vi.fn();
const stripeSessionRetrieveMock = vi.fn();
const executeServerPrintJobMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();
const getAuthorizedApiSessionMock = vi.fn();

type TableRecord = Record<string, unknown>;
let mockDb: Record<string, TableRecord[]>;

function createDbState() {
  const designState: DesignDocumentState = {
    mode: "designer",
    widthMm: 210,
    heightMm: 148,
    bleedMm: 3,
    dpi: 300,
    printAreaBounds: { xMm: 10, yMm: 10, widthMm: 190, heightMm: 128 },
    backgroundColorHex: "#FFFFFF",
    elements: [],
  };

  const state: Record<string, TableRecord[]> = {
    profiles: [
      { id: "user-1", email: "buyer@example.com", full_name: "Alex Morgan" },
      { id: "user-2", email: "other@example.com", full_name: "Other User" },
    ],
    saved_designs: [
      {
        id: "design-1",
        user_id: "user-1",
        product_id: "prod-1",
        title: "Half Marathon Bib",
        configuration_snapshot: {
          productSlug: "tyvek-race-bib",
          productName: "Tyvek Race Bib",
        },
        design_state: designState,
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
    payments: [],
    order_status_history: [],
    print_jobs: [],
    notification_logs: [],
    stripe_webhook_events: [],
  };
  return state;
}

function createAdminMock() {
  function makeQuery(table: string) {
    let op: "select" | "insert" | "update" = "select";
    let payload: TableRecord | null = null;
    const eqFilters: Array<{ col: string; val: unknown }> = [];
    const neqFilters: Array<{ col: string; val: unknown }> = [];

    const match = (row: TableRecord) =>
      eqFilters.every((f) => row[f.col] === f.val) &&
      neqFilters.every((f) => row[f.col] !== f.val);

    const exec = (mode: "many" | "single" | "maybeSingle") => {
      const rows = mockDb[table] ?? [];
      if (op === "insert" && payload) {
        const inserted: TableRecord = {
          id: `${table}-${rows.length + 1}`,
          created_at: "2026-12-09T11:00:00Z",
          ...payload,
        };
        rows.push(inserted);
        return { data: mode === "many" ? [inserted] : inserted, error: null };
      }

      if (op === "update" && payload) {
        const updated: TableRecord[] = [];
        mockDb[table] = rows.map((row) => {
          if (match(row)) {
            const merged = { ...row, ...payload };
            updated.push(merged);
            return merged;
          }
          return row;
        });
        if (mode === "many") return { data: updated, error: null };
        return updated[0]
          ? { data: updated[0], error: null }
          : { data: null, error: null };
      }

      const matched = rows.filter(match);
      if (mode === "many") return { data: matched, error: null };
      if (mode === "maybeSingle") return { data: matched[0] ?? null, error: null };
      return matched[0]
        ? { data: matched[0], error: null }
        : { data: null, error: { message: "Not found" } };
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      insert: (data: TableRecord) => {
        op = "insert";
        payload = data;
        return builder;
      },
      update: (data: TableRecord) => {
        op = "update";
        payload = data;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        eqFilters.push({ col, val });
        return builder;
      },
      neq: (col: string, val: unknown) => {
        neqFilters.push({ col, val });
        return builder;
      },
      single: () => Promise.resolve(exec("single")),
      maybeSingle: () => Promise.resolve(exec("maybeSingle")),
      then: (
        onFulfilled: (v: unknown) => unknown,
        onRejected?: (r: unknown) => unknown,
      ) => Promise.resolve(exec("many")).then(onFulfilled, onRejected),
    };
    return builder;
  }

  return {
    from: (table: string) => makeQuery(table),
  };
}

vi.mock("stripe", () => ({
  default: class MockStripe {
    checkout = {
      sessions: {
        create: (...args: unknown[]) => stripeSessionCreateMock(...args),
        retrieve: (...args: unknown[]) => stripeSessionRetrieveMock(...args),
      },
    };
  },
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => createAdminMock(),
}));

vi.mock("@/lib/services/print-engine", () => ({
  executeServerPrintJob: (...args: unknown[]) => executeServerPrintJobMock(...args),
}));

vi.mock("@/lib/services/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/email")>()),
  sendTransactionalEmail: (...args: unknown[]) => sendTransactionalEmailMock(...args),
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
        description: "Bibs",
        sortOrder: 1,
        isActive: true,
      },
      product: {
        id: "prod-1",
        divisionId: "div-1",
        name: "Tyvek Race Bib",
        slug: "tyvek-race-bib",
        summary: "Bibs",
        parameterSchema: {
          minWidthMm: 50,
          maxWidthMm: 400,
          minHeightMm: 50,
          maxHeightMm: 400,
          defaultWidthMm: 210,
          defaultHeightMm: 148,
          allowedOrientations: ["landscape"],
          minQuantity: 10,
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
          name: "105gsm Tyvek",
          code: "tyvek-105",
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

import { placeOrder } from "../lib/services/checkout";
import { verifyStripeCheckoutReturn } from "../lib/services/stripe-webhook";
import { GET as invoiceGET } from "../app/api/invoices/[orderId]/route";

const BUYER_SESSION: SessionContext = {
  userId: "user-1",
  email: "buyer@example.com",
  emailVerified: true,
  profile: {
    id: "user-1",
    email: "buyer@example.com",
    fullName: "Alex Morgan",
    phone: null,
    role: "customer",
    organizationId: null,
    accountStatus: "active",
    createdAt: "2026-12-09T10:00:00Z",
    updatedAt: "2026-12-09T10:00:00Z",
  },
};

const CHECKOUT_INPUT = {
  designId: "design-1",
  proofId: "proof-1",
  materialCode: "tyvek-105",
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

describe("Stripe Checkout Success URL, Return Verification & Invoice Payment Gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createDbState();
    process.env.STRIPE_SECRET_KEY = "sk_test_51MockTestKeyOnly";

    stripeSessionCreateMock.mockResolvedValue({
      id: "cs_test_verified_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_verified_123",
    });

    executeServerPrintJobMock.mockResolvedValue({
      unlocked: true,
      outputDirectory: "out",
      fileCount: 2,
    });

    sendTransactionalEmailMock.mockResolvedValue({ delivered: true, provider: "mock" });
    getAuthorizedApiSessionMock.mockResolvedValue(BUYER_SESSION);
  });

  it("uses {CHECKOUT_SESSION_ID} in success_url without hardcoded paid=1, keeping order pending until verified", async () => {
    const result = await placeOrder({
      session: BUYER_SESSION,
      origin: "http://localhost:3000",
      input: CHECKOUT_INPUT,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected checkout session");

    const createArgs = stripeSessionCreateMock.mock.calls[0]?.[0] as {
      success_url: string;
    };
    expect(createArgs.success_url).toContain("session_id={CHECKOUT_SESSION_ID}");
    expect(createArgs.success_url).not.toContain("paid=1");
    expect(mockDb.payments[0].status).toBe("pending");
    expect(mockDb.orders[0].pipeline_stage).toBe("ORDER");

    // Invoice download is blocked with 402 until payment is confirmed paid
    const invoiceRes = await invoiceGET(
      new NextRequest("http://localhost:3000/api/invoices/orders-1"),
      { params: Promise.resolve({ orderId: String(mockDb.orders[0].id) }) },
    );
    expect(invoiceRes.status).toBe(402);
  });

  it("fails closed (502) and marks payment failed if Stripe session URL is missing", async () => {
    stripeSessionCreateMock.mockResolvedValueOnce({
      id: "cs_test_no_url",
      url: null,
    });

    const result = await placeOrder({
      session: BUYER_SESSION,
      origin: "http://localhost:3000",
      input: CHECKOUT_INPUT,
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.status).toBe(502);
    expect(mockDb.payments[0].status).toBe("failed");
    expect(mockDb.orders[0].pipeline_stage).toBe("QUOTE");
  });

  it("refuses to mark an order paid on return unless Stripe Checkout Session API confirms payment_status === 'paid' and matching owner", async () => {
    const res = await placeOrder({
      session: BUYER_SESSION,
      origin: "http://localhost:3000",
      input: CHECKOUT_INPUT,
    });
    if (!res.ok) throw new Error("Expected order");
    const order = mockDb.orders[0];

    // 1. Reject another user trying to verify someone else's checkout session
    const foreignCheck = await verifyStripeCheckoutReturn({
      sessionId: "cs_test_verified_123",
      userId: "user-2",
      orderNumber: String(order.order_number),
      stripeKey: process.env.STRIPE_SECRET_KEY,
    });
    expect(foreignCheck).toEqual({ verified: false, status: "mismatch" });
    expect(stripeSessionRetrieveMock).not.toHaveBeenCalled();

    // 2. Reject when Stripe API reports session is still unpaid
    stripeSessionRetrieveMock.mockResolvedValueOnce({
      id: "cs_test_verified_123",
      livemode: false,
      payment_status: "unpaid",
      metadata: { order_id: order.id, order_number: order.order_number },
    });
    const unpaidCheck = await verifyStripeCheckoutReturn({
      sessionId: "cs_test_verified_123",
      userId: "user-1",
      orderNumber: String(order.order_number),
      stripeKey: process.env.STRIPE_SECRET_KEY,
    });
    expect(unpaidCheck.verified).toBe(false);
    expect(unpaidCheck.status).toBe("unpaid");
    expect(mockDb.payments[0].status).toBe("pending");
    expect(mockDb.orders[0].pipeline_stage).toBe("ORDER");
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();

    // 3. Reject livemode mismatch (live session retrieved with sk_test_ key)
    stripeSessionRetrieveMock.mockResolvedValueOnce({
      id: "cs_test_verified_123",
      livemode: true,
      payment_status: "paid",
      metadata: { order_id: order.id, order_number: order.order_number },
    });
    const liveMismatch = await verifyStripeCheckoutReturn({
      sessionId: "cs_test_verified_123",
      userId: "user-1",
      orderNumber: String(order.order_number),
      stripeKey: process.env.STRIPE_SECRET_KEY,
    });
    expect(liveMismatch.verified).toBe(false);
    expect(liveMismatch.status).toBe("mismatch");

    // 4. Advance order & unlock invoice strictly after Stripe API returns payment_status === "paid"
    stripeSessionRetrieveMock.mockResolvedValueOnce({
      id: "cs_test_verified_123",
      livemode: false,
      payment_status: "paid",
      customer_email: "buyer@example.com",
      metadata: {
        order_id: order.id,
        order_number: order.order_number,
        order_item_id: mockDb.order_items[0].id,
        proof_id: "proof-1",
        product_slug: "tyvek-race-bib",
      },
    });
    const verifiedCheck = await verifyStripeCheckoutReturn({
      sessionId: "cs_test_verified_123",
      userId: "user-1",
      orderNumber: String(order.order_number),
      stripeKey: process.env.STRIPE_SECRET_KEY,
    });
    expect(verifiedCheck.verified).toBe(true);
    expect(verifiedCheck.status).toBe("paid");
    expect(mockDb.payments[0].status).toBe("paid");
    expect(mockDb.orders[0].pipeline_stage).toBe("PRODUCTION");
    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);

    // 5. Repeat call is completely idempotent (does not duplicate print jobs or emails)
    const idempotentCheck = await verifyStripeCheckoutReturn({
      sessionId: "cs_test_verified_123",
      userId: "user-1",
      orderNumber: String(order.order_number),
      stripeKey: process.env.STRIPE_SECRET_KEY,
    });
    expect(idempotentCheck.verified).toBe(true);
    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);

    // 6. Invoice endpoint now unlocks cleanly once payment status is paid
    const unlockedInvoiceRes = await invoiceGET(
      new NextRequest("http://localhost:3000/api/invoices/orders-1"),
      { params: Promise.resolve({ orderId: String(order.id) }) },
    );
    expect(unlockedInvoiceRes.status).toBe(200);
    const html = await unlockedInvoiceRes.text();
    expect(html).toContain(String(order.order_number));
  });

  it("rejects mismatched client expectedTotalIncVat (409) and invalid materialCode (400) before creating an order or Stripe session", async () => {
    const tamperedPriceResult = await placeOrder({
      session: BUYER_SESSION,
      origin: "http://localhost:3000",
      input: {
        ...CHECKOUT_INPUT,
        expectedTotalIncVat: 1.0,
      },
    });
    expect(tamperedPriceResult.ok).toBe(false);
    if (!tamperedPriceResult.ok) {
      expect(tamperedPriceResult.status).toBe(409);
    }
    expect(mockDb.orders).toHaveLength(0);
    expect(stripeSessionCreateMock).not.toHaveBeenCalled();

    const invalidMatResult = await placeOrder({
      session: BUYER_SESSION,
      origin: "http://localhost:3000",
      input: {
        ...CHECKOUT_INPUT,
        materialCode: "free-material-bypass",
      },
    });
    expect(invalidMatResult.ok).toBe(false);
    if (!invalidMatResult.ok) {
      expect(invalidMatResult.status).toBe(400);
    }
    expect(mockDb.orders).toHaveLength(0);
    expect(stripeSessionCreateMock).not.toHaveBeenCalled();

    // Valid configuration computes authoritative Stripe unit_amount and preserves cancel_url specs
    const validRes = await placeOrder({
      session: BUYER_SESSION,
      origin: "http://localhost:3000",
      input: {
        ...CHECKOUT_INPUT,
        widthMm: 250,
        heightMm: 160,
        quantity: 100,
      },
    });
    expect(validRes.ok).toBe(true);
    const sessionArgs = stripeSessionCreateMock.mock.calls[0]?.[0] as {
      cancel_url: string;
      line_items: Array<{ price_data: { unit_amount: number } }>;
    };
    const createdOrder = mockDb.orders[0];
    expect(sessionArgs.line_items[0].price_data.unit_amount).toBe(
      Math.round(Number(createdOrder.total_inc_vat) * 100),
    );
    expect(sessionArgs.cancel_url).toContain("qty=100&mat=tyvek-105&w=250&h=160&ori=landscape&cancelled=1");
  });
});
