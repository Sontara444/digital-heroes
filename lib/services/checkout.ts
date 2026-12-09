import Stripe from "stripe";
import type { SessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateConfigurationPrice,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import { resolveOrientationFromDimensions } from "@/lib/domain/orientation";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { buildXeroInvoicePayload } from "@/lib/services/accounting";
import { executeServerPrintJob } from "@/lib/services/print-engine";
import { sendTransactionalEmail } from "@/lib/services/email";

export interface ShippingAddress {
  fullName: string;
  company?: string;
  line1: string;
  city: string;
  postcode: string;
  country: string;
}

export interface PlaceOrderInput {
  designId: string;
  proofId: string;
  materialCode?: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
  /** Optional client-displayed VAT-inclusive total verified strictly against server pricing. */
  expectedTotalIncVat?: number;
  shippingAddress: ShippingAddress;
  /** Set when the order is a one-click reorder of a previous order. */
  reorderOf?: { orderNumber: string } | null;
}

export type PlaceOrderResult =
  | { ok: false; status: number; error: string }
  | {
      ok: true;
      body:
        | { mode: "stripe"; checkoutUrl: string | null; orderNumber: string }
        | {
            mode: "sandbox_test";
            orderId: string;
            orderNumber: string;
            invoiceNumber: string;
            printEngine: Awaited<ReturnType<typeof executeServerPrintJob>>;
          };
    };

export type StripeExecutionMode = "live" | "test" | "sandbox";

/**
 * Trims surrounding whitespace and strips a single matching pair of wrapping
 * quotes (`"..."` or `'...'`) from environment secret strings.
 */
export function normalizeEnvSecret(raw?: string | null): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    const unwrapped = trimmed.slice(1, -1).trim();
    return unwrapped || undefined;
  }

  return trimmed;
}

/**
 * Returns true when running on a deployed Vercel/production runtime where silent
 * sandbox payment capture must never run without verified Stripe checkout.
 */
export function isDeployedRuntime(): boolean {
  if (process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV?.trim())) {
    return true;
  }
  return (
    process.env.NODE_ENV === "production" &&
    process.env.STRIPE_ALLOW_SANDBOX_FALLBACK !== "true"
  );
}

/**
 * Returns an actionable, non-secret configuration diagnostic message explaining
 * why Stripe Checkout could not be initialized.
 */
export function describeStripeConfigurationIssue(rawKey?: string | null): string {
  const normalized = normalizeEnvSecret(rawKey);
  if (!normalized) {
    return "Stripe Checkout is not configured on this deployment (STRIPE_SECRET_KEY is missing or empty). Orders cannot be confirmed without Stripe verification.";
  }
  if (normalized.startsWith("rk_")) {
    return "Stripe Checkout is misconfigured: STRIPE_SECRET_KEY uses a restricted key prefix (rk_) instead of a standard Stripe secret key (sk_test_... or sk_live_...).";
  }
  if (normalized.startsWith("pk_")) {
    return "Stripe Checkout is misconfigured: STRIPE_SECRET_KEY is set to a publishable key instead of a secret key (sk_test_... or sk_live_...).";
  }
  return "Stripe Checkout is misconfigured: STRIPE_SECRET_KEY must start with sk_test_ or sk_live_.";
}

/**
 * Classifies the configured Stripe secret key into an explicit execution mode:
 * - `"live"`: strictly requires an `sk_live_` key (real charges)
 * - `"test"`: requires an `sk_test_` key (Stripe Hosted Checkout in Test Mode)
 * - `"sandbox"`: fallback when no valid Stripe secret key is configured
 */
export function resolveStripeMode(stripeKey?: string | null): StripeExecutionMode {
  const normalized = normalizeEnvSecret(stripeKey);
  if (!normalized) return "sandbox";
  if (normalized.startsWith("sk_live_")) return "live";
  if (normalized.startsWith("sk_test_")) return "test";
  return "sandbox";
}

function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `DH-${datePart}-${rand}`;
}

/**
 * Single authoritative order-placement path (PRD §05, §07, §08, §09).
 *
 * Used by both `/api/checkout` and one-click reorder so every order:
 *  - passes the proof approval gate,
 *  - is re-priced server-side from the live pricing rules (never trusting old totals),
 *  - goes through the same payment step (Stripe Checkout when configured,
 *    otherwise the documented `sandbox_test` evaluation mode).
 */
export async function placeOrder(options: {
  session: SessionContext;
  origin: string;
  input: PlaceOrderInput;
}): Promise<PlaceOrderResult> {
  const { session, origin, input } = options;
  const admin = createSupabaseAdminClient();
  const isReorder = Boolean(input.reorderOf);

  // 1. Load saved design & verify ownership
  const { data: design, error: designErr } = await admin
    .from("saved_designs")
    .select("id, user_id, product_id, title, configuration_snapshot")
    .eq("id", input.designId)
    .single();

  if (designErr || !design || design.user_id !== session.userId) {
    return { ok: false, status: 404, error: "Saved design not found for your account." };
  }

  // 2. Enforce Proof Approval Gate (PRD §08)
  const { data: proof, error: proofErr } = await admin
    .from("proofs")
    .select("id, saved_design_id, user_id, status, version_label")
    .eq("id", input.proofId)
    .single();

  if (
    proofErr ||
    !proof ||
    proof.saved_design_id !== design.id ||
    proof.status !== "approved"
  ) {
    return {
      ok: false,
      status: 400,
      error:
        "Approval gate locked: you must approve the active proof version before checkout.",
    };
  }

  // 3. Authoritative server-side price + VAT calculation (always current pricing rules)
  const bundles = await getAllConfigurationBundles();
  const bundle = bundles.find((b) => b.product.id === design.product_id);
  if (!bundle) {
    return { ok: false, status: 400, error: "Product configuration invalid." };
  }

  const dimCheck = validateConfigurationDimensions(
    bundle.product.parameterSchema,
    input.widthMm,
    input.heightMm,
    input.quantity,
  );
  if (!dimCheck.valid) {
    return { ok: false, status: 400, error: dimCheck.error };
  }

  const requestedMaterialCode = input.materialCode?.trim();
  const matchedMaterial = requestedMaterialCode
    ? bundle.materials.find((m) => m.code === requestedMaterialCode)
    : bundle.materials[0];
  if (requestedMaterialCode && requestedMaterialCode !== "std" && !matchedMaterial) {
    return {
      ok: false,
      status: 400,
      error: "Selected substrate/material is invalid for this product.",
    };
  }
  const material = matchedMaterial ?? bundle.materials[0];
  const resolvedOrientation = resolveOrientationFromDimensions(
    input.widthMm,
    input.heightMm,
    bundle.product.parameterSchema.allowedOrientations,
  );

  const breakdown = calculateConfigurationPrice({
    parameterSchema: bundle.product.parameterSchema,
    pricingRule: bundle.pricingRule,
    discountTiers: bundle.discountTiers,
    materialMultiplier: material?.costMultiplier ?? 1,
    widthMm: input.widthMm,
    heightMm: input.heightMm,
    quantity: input.quantity,
  });

  const authoritativePence = Math.round(breakdown.totalIncVat * 100);
  if (!Number.isFinite(breakdown.totalIncVat) || authoritativePence < 30) {
    return {
      ok: false,
      status: 400,
      error: "Calculated order total is invalid for online payment.",
    };
  }

  if (
    typeof input.expectedTotalIncVat === "number" &&
    Math.abs(input.expectedTotalIncVat - breakdown.totalIncVat) > 0.01
  ) {
    return {
      ok: false,
      status: 409,
      error: `Order total updated to £${breakdown.totalIncVat.toFixed(2)} under current pricing rules. Please refresh checkout and confirm before paying.`,
    };
  }

  const orderNumber = generateOrderNumber();
  const invoiceNumber = `INV-${orderNumber}`;
  const issuedAtIso = new Date().toISOString();
  const reorderPrefix = input.reorderOf ? `Reorder of ${input.reorderOf.orderNumber}: ` : "";

  const xeroPayload = buildXeroInvoicePayload({
    invoiceNumber,
    orderNumber,
    customerName: session.profile.fullName ?? input.shippingAddress.fullName,
    customerEmail: session.email,
    currency: "GBP",
    itemDescription: `${reorderPrefix}${bundle.product.name} (${input.widthMm}x${input.heightMm}mm, ${material?.name ?? "Standard"}) — Proof ${proof.version_label}`,
    quantity: breakdown.quantity,
    unitPriceExVat: breakdown.unitPriceExVatAfterDiscount,
    discountPercent: breakdown.discountPercent,
    subtotalExVat: breakdown.subtotalExVat,
    vatAmount: breakdown.vatAmount,
    totalIncVat: breakdown.totalIncVat,
    issuedAtIso,
  });

  // 4. Create order
  const stripeKey = normalizeEnvSecret(process.env.STRIPE_SECRET_KEY);
  const stripeMode = resolveStripeMode(stripeKey);
  const isLiveStripe = stripeMode === "live";
  const isTestStripe = stripeMode === "test";
  const useStripeCheckout = isLiveStripe || isTestStripe;

  if (!useStripeCheckout && isDeployedRuntime()) {
    return {
      ok: false,
      status: 503,
      error: describeStripeConfigurationIssue(process.env.STRIPE_SECRET_KEY),
    };
  }

  const { data: order, error: orderErr } = await admin
    .from("orders")
    .insert({
      order_number: orderNumber,
      user_id: session.userId,
      organization_id: session.profile.organizationId,
      pipeline_stage: useStripeCheckout ? "ORDER" : "PRODUCTION",
      subtotal_ex_vat: breakdown.subtotalExVat,
      discount_total: breakdown.discountTotalExVat,
      vat_total: breakdown.vatAmount,
      total_inc_vat: breakdown.totalIncVat,
      currency: "GBP",
      shipping_address: input.shippingAddress,
      files_unlocked: false,
      xero_export_payload: xeroPayload,
    })
    .select("id, order_number")
    .single();

  if (orderErr || !order) {
    return { ok: false, status: 400, error: orderErr?.message ?? "Failed to create order." };
  }

  const { data: orderItem, error: itemErr } = await admin
    .from("order_items")
    .insert({
      order_id: order.id,
      product_id: bundle.product.id,
      saved_design_id: design.id,
      active_proof_id: proof.id,
      configuration_snapshot: {
        ...(design.configuration_snapshot as Record<string, unknown>),
        materialCode: material?.code ?? "std",
        materialName: material?.name ?? "Standard",
        widthMm: input.widthMm,
        heightMm: input.heightMm,
        orientation: resolvedOrientation,
        quantity: breakdown.quantity,
        discountPercent: breakdown.discountPercent,
        proofVersion: proof.version_label,
        ...(input.reorderOf ? { reorderOf: input.reorderOf.orderNumber } : {}),
      },
      quantity: breakdown.quantity,
      unit_price_ex_vat: breakdown.unitPriceExVatAfterDiscount,
      line_total_ex_vat: breakdown.subtotalExVat,
    })
    .select("id")
    .single();

  if (itemErr || !orderItem) {
    return {
      ok: false,
      status: 400,
      error: itemErr?.message ?? "Failed to record order line item.",
    };
  }

  await admin.from("invoices").insert({
    order_id: order.id,
    invoice_number: invoiceNumber,
    xero_data_shape: xeroPayload,
    issued_at: issuedAtIso,
  });

  const historyContext = input.reorderOf
    ? `One-click reorder of ${input.reorderOf.orderNumber} (Proof ${proof.version_label}). `
    : "";
  await admin.from("order_status_history").insert({
    order_id: order.id,
    from_stage: "QUOTE",
    to_stage: useStripeCheckout ? "ORDER" : "PRODUCTION",
    changed_by: session.userId,
    notes: useStripeCheckout
      ? `${historyContext}Order created; awaiting Stripe ${isTestStripe ? "Test Mode " : ""}payment confirmation.`
      : `${historyContext}Order captured in sandbox test mode with approved Proof ${proof.version_label}.`,
  });

  // 5A. Stripe Hosted Checkout Session (Test Mode for `sk_test_`, Live Mode for `sk_live_`)
  if (useStripeCheckout && stripeKey) {
    const stripe = new Stripe(stripeKey);
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: session.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "gbp",
            unit_amount: authoritativePence,
            product_data: {
              name: `${isReorder ? "Reorder · " : ""}${bundle.product.name} (${breakdown.quantity} units)`,
              description: `${input.widthMm}x${input.heightMm}mm · Proof ${proof.version_label} · Inc. VAT`,
            },
          },
        },
      ],
      metadata: {
        order_id: order.id,
        order_number: orderNumber,
        order_item_id: orderItem.id,
        proof_id: proof.id,
        product_slug: bundle.product.slug,
      },
      success_url: `${origin}/dashboard/orders?order=${encodeURIComponent(orderNumber)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: isReorder
        ? `${origin}/dashboard/orders?order=${encodeURIComponent(orderNumber)}&cancelled=1`
        : `${origin}/checkout?designId=${design.id}&proofId=${proof.id}&qty=${breakdown.quantity}&mat=${encodeURIComponent(material?.code ?? "std")}&w=${input.widthMm}&h=${input.heightMm}&ori=${resolvedOrientation}&cancelled=1`,
    });

    if (!checkoutSession.url) {
      await admin.from("payments").insert({
        order_id: order.id,
        provider: "stripe",
        gateway_reference: checkoutSession.id,
        status: "failed",
        amount: breakdown.totalIncVat,
        currency: "GBP",
      });
      await admin
        .from("orders")
        .update({ pipeline_stage: "QUOTE" })
        .eq("id", order.id);
      return {
        ok: false,
        status: 502,
        error: "Could not initialize Stripe Hosted Checkout URL.",
      };
    }

    await admin.from("payments").insert({
      order_id: order.id,
      provider: "stripe",
      gateway_reference: checkoutSession.id,
      status: "pending",
      amount: breakdown.totalIncVat,
      currency: "GBP",
    });

    return {
      ok: true,
      body: { mode: "stripe", checkoutUrl: checkoutSession.url, orderNumber },
    };
  }

  // 5B. Sandbox evaluation payment capture + immediate server print engine execution
  // (only when no Stripe key is configured — see README "Ambiguity Decisions").
  await admin.from("payments").insert({
    order_id: order.id,
    provider: "sandbox_test",
    gateway_reference: `SANDBOX-${orderNumber}`,
    status: "paid",
    amount: breakdown.totalIncVat,
    currency: "GBP",
    paid_at: issuedAtIso,
  });

  const printResult = await executeServerPrintJob({
    orderId: order.id,
    orderNumber,
    orderItemId: orderItem.id,
    productSlug: bundle.product.slug,
    proofId: proof.id,
  });

  await sendTransactionalEmail({
    to: session.email,
    subject: `${isReorder ? "Reorder" : "Order"} Confirmed: ${orderNumber}`,
    html: `<p>Thank you! ${isReorder ? "Reorder" : "Order"} <strong>${orderNumber}</strong> (${breakdown.quantity} units, ${breakdown.totalIncVat.toFixed(
      2,
    )} GBP inc. VAT) is confirmed and queued for production.</p>`,
  });

  await admin.from("notification_logs").insert({
    order_id: order.id,
    user_id: session.userId,
    event_type: "order_confirmed",
    recipient_email: session.email,
    status: "logged",
  });

  return {
    ok: true,
    body: {
      mode: "sandbox_test",
      orderId: order.id,
      orderNumber,
      invoiceNumber,
      printEngine: printResult,
    },
  };
}
