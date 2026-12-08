import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { DesignDocumentState } from "../types/domain";

const executeServerPrintJobMock = vi.fn();
const sendTransactionalEmailMock = vi.fn();
let currentAdminMock: ReturnType<typeof createSupabaseAdminClient>;

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => currentAdminMock,
}));

vi.mock("@/lib/services/print-engine", () => ({
  executeServerPrintJob: (...args: unknown[]) => executeServerPrintJobMock(...args),
}));

vi.mock("@/lib/services/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/email")>()),
  sendTransactionalEmail: (...args: unknown[]) => sendTransactionalEmailMock(...args),
}));

import { POST } from "../app/api/webhooks/stripe/route";

const TEST_STRIPE_SECRET = "sk_test_51MockKeyForSignatureTestsOnly";
const TEST_WEBHOOK_SECRET = "whsec_test_secret_1234567890abcdef";
const stripe = new Stripe(TEST_STRIPE_SECRET);

type TableRecord = Record<string, unknown>;

interface QueryResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

interface MockQueryBuilder extends PromiseLike<QueryResult> {
  select: (columns?: string) => MockQueryBuilder;
  insert: (data: TableRecord | TableRecord[]) => MockQueryBuilder;
  update: (data: TableRecord) => MockQueryBuilder;
  delete: () => MockQueryBuilder;
  eq: (col: string, val: unknown) => MockQueryBuilder;
  neq: (col: string, val: unknown) => MockQueryBuilder;
  single: () => Promise<QueryResult>;
  maybeSingle: () => Promise<QueryResult>;
}

function createInMemoryAdmin(options?: { simulateMissingEventTable?: boolean }) {
  const db: Record<string, TableRecord[]> = {
    stripe_webhook_events: [],
    orders: [
      {
        id: "order-1",
        order_number: "DH-20261128-0001",
        user_id: "user-1",
        pipeline_stage: "ORDER",
        files_unlocked: false,
      },
    ],
    payments: [
      {
        id: "pay-1",
        order_id: "order-1",
        provider: "stripe",
        gateway_reference: "cs_test_session_1",
        status: "pending",
        amount: 48,
        currency: "GBP",
        paid_at: null,
      },
    ],
    order_items: [
      {
        id: "item-1",
        order_id: "order-1",
        saved_design_id: "design-1",
      },
    ],
    saved_designs: [
      {
        id: "design-1",
        design_state: {
          mode: "designer",
          widthMm: 80,
          heightMm: 80,
          bleedMm: 3,
          dpi: 300,
          printAreaBounds: { xMm: 6, yMm: 6, widthMm: 68, heightMm: 68 },
          backgroundColorHex: "#FFFFFF",
          elements: [],
        } satisfies DesignDocumentState,
      },
    ],
    print_jobs: [],
    order_status_history: [],
    notification_logs: [],
    profiles: [
      {
        id: "user-1",
        email: "customer@example.com",
      },
    ],
  };

  function makeQuery(table: string): MockQueryBuilder {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: TableRecord | TableRecord[] | null = null;
    const filters: Array<(row: TableRecord) => boolean> = [];

    const execute = (mode: "many" | "single" | "maybeSingle"): QueryResult => {
      if (table === "stripe_webhook_events" && options?.simulateMissingEventTable) {
        return {
          data: null,
          error: {
            code: "42P01",
            message: 'relation "public.stripe_webhook_events" does not exist',
          },
        };
      }

      const rows = db[table] ?? [];

      if (op === "insert" && payload !== null) {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: TableRecord[] = [];
        for (const item of items) {
          if (
            table === "stripe_webhook_events" &&
            rows.some((r) => r.event_id === item.event_id)
          ) {
            return {
              data: null,
              error: {
                code: "23505",
                message: "duplicate key value violates unique constraint",
              },
            };
          }
          const row = { ...item };
          rows.push(row);
          inserted.push(row);
        }
        return {
          data: mode === "many" ? inserted : (inserted[0] ?? null),
          error: null,
        };
      }

      const matched = rows.filter((r) => filters.every((fn) => fn(r)));

      if (op === "update" && payload !== null && !Array.isArray(payload)) {
        for (const row of matched) {
          Object.assign(row, payload);
        }
        return {
          data: mode === "many" ? matched : (matched[0] ?? null),
          error: null,
        };
      }

      if (op === "delete") {
        db[table] = rows.filter((r) => !filters.every((fn) => fn(r)));
        return {
          data: mode === "many" ? matched : (matched[0] ?? null),
          error: null,
        };
      }

      if (mode === "single") {
        return matched[0]
          ? { data: matched[0], error: null }
          : { data: null, error: { code: "PGRST116", message: "Row not found" } };
      }
      if (mode === "maybeSingle") {
        return { data: matched[0] ?? null, error: null };
      }
      return { data: matched, error: null };
    };

    const builder: MockQueryBuilder = {
      select: () => builder,
      insert: (data) => {
        op = "insert";
        payload = data;
        return builder;
      },
      update: (data) => {
        op = "update";
        payload = data;
        return builder;
      },
      delete: () => {
        op = "delete";
        return builder;
      },
      eq: (col, val) => {
        filters.push((row) => row[col] === val);
        return builder;
      },
      neq: (col, val) => {
        filters.push((row) => row[col] !== val);
        return builder;
      },
      single: () => Promise.resolve(execute("single")),
      maybeSingle: () => Promise.resolve(execute("maybeSingle")),
      then: (onFulfilled, onRejected) =>
        Promise.resolve(execute("many")).then(onFulfilled, onRejected),
    };

    return builder;
  }

  return {
    db,
    client: {
      from: (table: string) => makeQuery(table),
    } as unknown as ReturnType<typeof createSupabaseAdminClient>,
  };
}

function buildSignedWebhookRequest(eventPayload: Record<string, unknown>): Request {
  const payload = JSON.stringify(eventPayload);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: TEST_WEBHOOK_SECRET,
  });

  return new Request("http://localhost:3000/api/webhooks/stripe", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
    body: payload,
  });
}

function makeCheckoutSessionObject(
  overrides: Partial<Stripe.Checkout.Session> = {},
): Record<string, unknown> {
  return {
    id: "cs_test_session_1",
    object: "checkout.session",
    customer_email: "customer@example.com",
    payment_status: "paid",
    metadata: {
      order_id: "order-1",
      order_number: "DH-20261128-0001",
      order_item_id: "item-1",
      proof_id: "proof-1",
      product_slug: "custom-vinyl-sticker",
    },
    ...overrides,
  };
}

describe("Stripe Webhook Handler (/api/webhooks/stripe)", () => {
  let mockStore: ReturnType<typeof createInMemoryAdmin>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.STRIPE_SECRET_KEY = TEST_STRIPE_SECRET;
    process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

    mockStore = createInMemoryAdmin();
    currentAdminMock = mockStore.client;

    executeServerPrintJobMock.mockImplementation(async (input: { orderId: string }) => {
      mockStore.db.orders[0].files_unlocked = true;
      mockStore.db.print_jobs.push({
        id: `pj-${mockStore.db.print_jobs.length + 1}`,
        order_id: input.orderId,
        status: "ready",
      });
      return {
        unlocked: true,
        outputDirectory: "DH-20261128-0001_custom-vinyl-sticker_20261128_Output",
        fileCount: 2,
      };
    });

    sendTransactionalEmailMock.mockResolvedValue({
      delivered: true,
      provider: "resend",
      messageId: "msg-123",
    });
  });

  it("processes a paid checkout.session.completed event and starts production", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_paid_1",
      object: "event",
      type: "checkout.session.completed",
      data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      received: true,
      status: "paid",
      eventId: "evt_paid_1",
    });

    expect(mockStore.db.payments[0].status).toBe("paid");
    expect(mockStore.db.payments[0].paid_at).toBeTruthy();
    expect(mockStore.db.orders[0].pipeline_stage).toBe("PRODUCTION");
    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
    expect(mockStore.db.order_status_history).toHaveLength(1);
    expect(mockStore.db.order_status_history[0].to_stage).toBe("PRODUCTION");
    expect(mockStore.db.notification_logs).toHaveLength(1);
    expect(mockStore.db.stripe_webhook_events[0].status).toBe("processed");
  });

  it("does NOT mark paid or start production when checkout.session.completed has payment_status !== 'paid'", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_unpaid_1",
      object: "event",
      type: "checkout.session.completed",
      data: { object: makeCheckoutSessionObject({ payment_status: "unpaid" }) },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      received: true,
      ignored: true,
      status: "awaiting_payment",
    });

    expect(mockStore.db.payments[0].status).toBe("pending");
    expect(mockStore.db.orders[0].pipeline_stage).toBe("ORDER");
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();
    expect(sendTransactionalEmailMock).not.toHaveBeenCalled();
    expect(mockStore.db.stripe_webhook_events[0].status).toBe("ignored");
  });

  it("fulfills delayed payments when checkout.session.async_payment_succeeded arrives with payment_status === 'paid'", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_async_paid_1",
      object: "event",
      type: "checkout.session.async_payment_succeeded",
      data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("paid");
    expect(mockStore.db.payments[0].status).toBe("paid");
    expect(mockStore.db.orders[0].pipeline_stage).toBe("PRODUCTION");
    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
  });

  it("is idempotent on duplicate Stripe event IDs and prevents duplicate print jobs and emails", async () => {
    const eventPayload = {
      id: "evt_dup_1",
      object: "event",
      type: "checkout.session.completed",
      data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
    };

    const firstRes = await POST(buildSignedWebhookRequest(eventPayload));
    expect(firstRes.status).toBe(200);
    expect(await firstRes.json()).toMatchObject({ received: true, status: "paid" });

    const secondRes = await POST(buildSignedWebhookRequest(eventPayload));
    expect(secondRes.status).toBe(200);
    expect(await secondRes.json()).toMatchObject({
      received: true,
      duplicate: true,
      eventId: "evt_dup_1",
    });

    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
    expect(mockStore.db.order_status_history).toHaveLength(1);
  });

  it("still prevents duplicate print jobs and emails when a different event ID arrives or idempotency table is missing", async () => {
    mockStore = createInMemoryAdmin({ simulateMissingEventTable: true });
    currentAdminMock = mockStore.client;

    const firstRes = await POST(
      buildSignedWebhookRequest({
        id: "evt_fallback_1",
        object: "event",
        type: "checkout.session.completed",
        data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
      }),
    );
    expect(firstRes.status).toBe(200);

    const secondRes = await POST(
      buildSignedWebhookRequest({
        id: "evt_fallback_2",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
      }),
    );
    expect(secondRes.status).toBe(200);
    expect(await secondRes.json()).toMatchObject({ received: true, duplicate: true });

    expect(executeServerPrintJobMock).toHaveBeenCalledTimes(1);
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
  });

  it("handles checkout.session.async_payment_failed by marking payment failed and reverting order from ORDER to QUOTE", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_async_fail_1",
      object: "event",
      type: "checkout.session.async_payment_failed",
      data: { object: makeCheckoutSessionObject({ payment_status: "unpaid" }) },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ received: true, status: "failed" });
    expect(mockStore.db.payments[0].status).toBe("failed");
    expect(mockStore.db.orders[0].pipeline_stage).toBe("QUOTE");
    expect(mockStore.db.orders[0].files_unlocked).toBe(false);
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
    expect(mockStore.db.order_status_history[0]).toMatchObject({
      from_stage: "ORDER",
      to_stage: "QUOTE",
    });
    expect(mockStore.db.notification_logs[0].event_type).toBe("payment_failed");
  });

  it("handles payment_intent.payment_failed using PaymentIntent metadata", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_pi_fail_1",
      object: "event",
      type: "payment_intent.payment_failed",
      data: {
        object: {
          id: "pi_test_1",
          object: "payment_intent",
          receipt_email: "customer@example.com",
          last_payment_error: { message: "Your card was declined." },
          metadata: {
            order_id: "order-1",
            order_number: "DH-20261128-0001",
          },
        },
      },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ received: true, status: "failed" });
    expect(mockStore.db.payments[0].status).toBe("failed");
    expect(mockStore.db.orders[0].pipeline_stage).toBe("QUOTE");
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();
    expect(sendTransactionalEmailMock).toHaveBeenCalledTimes(1);
    expect(mockStore.db.order_status_history[0].notes).toContain(
      "Your card was declined.",
    );
  });

  it("handles checkout.session.expired by marking payment failed, reverting order to QUOTE, and logging expiry", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_expired_1",
      object: "event",
      type: "checkout.session.expired",
      data: { object: makeCheckoutSessionObject({ payment_status: "unpaid" }) },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ received: true, status: "expired" });
    expect(mockStore.db.payments[0].status).toBe("failed");
    expect(mockStore.db.orders[0].pipeline_stage).toBe("QUOTE");
    expect(mockStore.db.orders[0].files_unlocked).toBe(false);
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();
    expect(sendTransactionalEmailMock).not.toHaveBeenCalled();
    expect(mockStore.db.notification_logs[0].event_type).toBe("checkout_expired");
    expect(mockStore.db.order_status_history[0]).toMatchObject({
      from_stage: "ORDER",
      to_stage: "QUOTE",
    });
  });

  it("never downgrades an already-paid order if a late expired event arrives", async () => {
    await POST(
      buildSignedWebhookRequest({
        id: "evt_paid_first",
        object: "event",
        type: "checkout.session.completed",
        data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
      }),
    );

    const lateExpiredRes = await POST(
      buildSignedWebhookRequest({
        id: "evt_late_expired",
        object: "event",
        type: "checkout.session.expired",
        data: { object: makeCheckoutSessionObject({ payment_status: "unpaid" }) },
      }),
    );

    expect(lateExpiredRes.status).toBe(200);
    expect(await lateExpiredRes.json()).toMatchObject({
      received: true,
      ignored: true,
      status: "already_paid",
    });
    expect(mockStore.db.payments[0].status).toBe("paid");
    expect(mockStore.db.orders[0].pipeline_stage).toBe("PRODUCTION");
  });

  it("rejects requests with an invalid stripe-signature header", async () => {
    const req = new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": "t=12345,v1=invalidsignature",
      },
      body: JSON.stringify({ id: "evt_bad", type: "checkout.session.completed" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("rejects live-mode webhook events when configured with a sk_test_ key", async () => {
    const req = buildSignedWebhookRequest({
      id: "evt_live_mismatch_1",
      object: "event",
      livemode: true,
      type: "checkout.session.completed",
      data: { object: makeCheckoutSessionObject({ payment_status: "paid" }) },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toContain("livemode");
    expect(mockStore.db.payments[0].status).toBe("pending");
    expect(executeServerPrintJobMock).not.toHaveBeenCalled();
  });
});
