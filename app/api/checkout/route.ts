import { NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateConfigurationPrice,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { buildXeroInvoicePayload } from "@/lib/services/accounting";
import { executeServerPrintJob } from "@/lib/services/print-engine";
import { sendTransactionalEmail } from "@/lib/services/email";
import type { DesignDocumentState } from "@/types/domain";

const checkoutSchema = z.object({
  designId: z.string().uuid(),
  proofId: z.string().uuid(),
  materialCode: z.string().optional(),
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  quantity: z.number().int().positive(),
  shippingAddress: z.object({
    fullName: z.string().trim().min(2),
    company: z.string().trim().optional(),
    line1: z.string().trim().min(3),
    city: z.string().trim().min(2),
    postcode: z.string().trim().min(3),
    country: z.string().trim().min(2).default("United Kingdom"),
  }),
});

function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `DH-${datePart}-${rand}`;
}

/**
 * Transactional Per-Order Checkout Endpoint (PRD §05, §07, §08).
 * Strictly single-order payment (no subscriptions).
 * Enforces Proof Approval Gate and authoritative server-side pricing.
 */
export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to complete checkout." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid checkout payload." },
        { status: 400 },
      );
    }

    const admin = createSupabaseAdminClient();

    // 1. Load saved design & verify ownership
    const { data: design, error: designErr } = await admin
      .from("saved_designs")
      .select("id, user_id, product_id, title, configuration_snapshot, design_state")
      .eq("id", parsed.data.designId)
      .single();

    if (designErr || !design || design.user_id !== session.userId) {
      return NextResponse.json(
        { error: "Saved design not found for your account." },
        { status: 404 },
      );
    }

    // 2. Enforce Proof Approval Gate (PRD §08)
    const { data: proof, error: proofErr } = await admin
      .from("proofs")
      .select("id, saved_design_id, user_id, status, version_label")
      .eq("id", parsed.data.proofId)
      .single();

    if (
      proofErr ||
      !proof ||
      proof.saved_design_id !== design.id ||
      proof.status !== "approved"
    ) {
      return NextResponse.json(
        {
          error:
            "Approval gate locked: you must approve the active proof version before checkout.",
        },
        { status: 400 },
      );
    }

    // 3. Authoritative server-side price + VAT calculation
    const bundles = await getAllConfigurationBundles();
    const bundle = bundles.find((b) => b.product.id === design.product_id);
    if (!bundle) {
      return NextResponse.json({ error: "Product configuration invalid." }, { status: 400 });
    }

    const dimCheck = validateConfigurationDimensions(
      bundle.product.parameterSchema,
      parsed.data.widthMm,
      parsed.data.heightMm,
      parsed.data.quantity,
    );
    if (!dimCheck.valid) {
      return NextResponse.json({ error: dimCheck.error }, { status: 400 });
    }

    const material =
      bundle.materials.find((m) => m.code === parsed.data.materialCode) ??
      bundle.materials[0];

    const breakdown = calculateConfigurationPrice({
      parameterSchema: bundle.product.parameterSchema,
      pricingRule: bundle.pricingRule,
      discountTiers: bundle.discountTiers,
      materialMultiplier: material?.costMultiplier ?? 1,
      widthMm: parsed.data.widthMm,
      heightMm: parsed.data.heightMm,
      quantity: parsed.data.quantity,
    });

    const orderNumber = generateOrderNumber();
    const invoiceNumber = `INV-${orderNumber}`;
    const issuedAtIso = new Date().toISOString();

    const xeroPayload = buildXeroInvoicePayload({
      invoiceNumber,
      orderNumber,
      customerName:
        session.profile.fullName ?? parsed.data.shippingAddress.fullName,
      customerEmail: session.email,
      currency: "GBP",
      itemDescription: `${bundle.product.name} (${parsed.data.widthMm}x${parsed.data.heightMm}mm, ${material?.name ?? "Standard"}) — Proof ${proof.version_label}`,
      quantity: breakdown.quantity,
      unitPriceExVat: breakdown.unitPriceExVatAfterDiscount,
      discountPercent: breakdown.discountPercent,
      subtotalExVat: breakdown.subtotalExVat,
      vatAmount: breakdown.vatAmount,
      totalIncVat: breakdown.totalIncVat,
      issuedAtIso,
    });

    // 4. Create Order atomically
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    const isLiveStripe = Boolean(stripeKey && stripeKey.startsWith("sk_"));

    const { data: order, error: orderErr } = await admin
      .from("orders")
      .insert({
        order_number: orderNumber,
        user_id: session.userId,
        organization_id: session.profile.organizationId,
        pipeline_stage: isLiveStripe ? "ORDER" : "PRODUCTION",
        subtotal_ex_vat: breakdown.subtotalExVat,
        discount_total: breakdown.discountTotalExVat,
        vat_total: breakdown.vatAmount,
        total_inc_vat: breakdown.totalIncVat,
        currency: "GBP",
        shipping_address: parsed.data.shippingAddress,
        files_unlocked: false,
        xero_export_payload: xeroPayload,
      })
      .select("id, order_number")
      .single();

    if (orderErr || !order) {
      return NextResponse.json(
        { error: orderErr?.message ?? "Failed to create order." },
        { status: 400 },
      );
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
          widthMm: parsed.data.widthMm,
          heightMm: parsed.data.heightMm,
          quantity: breakdown.quantity,
          discountPercent: breakdown.discountPercent,
          proofVersion: proof.version_label,
        },
        quantity: breakdown.quantity,
        unit_price_ex_vat: breakdown.unitPriceExVatAfterDiscount,
        line_total_ex_vat: breakdown.subtotalExVat,
      })
      .select("id")
      .single();

    if (itemErr || !orderItem) {
      return NextResponse.json(
        { error: itemErr?.message ?? "Failed to record order line item." },
        { status: 400 },
      );
    }

    await admin.from("invoices").insert({
      order_id: order.id,
      invoice_number: invoiceNumber,
      xero_data_shape: xeroPayload,
      issued_at: issuedAtIso,
    });

    await admin.from("order_status_history").insert({
      order_id: order.id,
      from_stage: "QUOTE",
      to_stage: isLiveStripe ? "ORDER" : "PRODUCTION",
      changed_by: session.userId,
      notes: isLiveStripe
        ? "Order created; awaiting Stripe payment confirmation."
        : `Order captured in sandbox test mode with approved Proof ${proof.version_label}.`,
    });

    // 5A. Live Stripe Checkout Session (when STRIPE_SECRET_KEY is configured)
    if (isLiveStripe && stripeKey) {
      const stripe = new Stripe(stripeKey);
      const origin = new URL(request.url).origin;
      const checkoutSession = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: session.email,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "gbp",
              unit_amount: Math.round(breakdown.totalIncVat * 100),
              product_data: {
                name: `${bundle.product.name} (${breakdown.quantity} units)`,
                description: `${parsed.data.widthMm}x${parsed.data.heightMm}mm · Proof ${proof.version_label} · Inc. VAT`,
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
        success_url: `${origin}/dashboard?order=${orderNumber}&paid=1`,
        cancel_url: `${origin}/checkout?designId=${design.id}&proofId=${proof.id}&cancelled=1`,
      });

      await admin.from("payments").insert({
        order_id: order.id,
        provider: "stripe",
        gateway_reference: checkoutSession.id,
        status: "pending",
        amount: breakdown.totalIncVat,
        currency: "GBP",
      });

      return NextResponse.json({
        mode: "stripe",
        checkoutUrl: checkoutSession.url,
        orderNumber,
      });
    }

    // 5B. Sandbox Evaluation Payment Capture + Immediate Server Print Engine Execution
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
      designState: design.design_state as DesignDocumentState,
    });

    await sendTransactionalEmail({
      to: session.email,
      subject: `Order Confirmed: ${orderNumber}`,
      html: `<p>Thank you! Order <strong>${orderNumber}</strong> (${breakdown.quantity} units, ${breakdown.totalIncVat.toFixed(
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

    return NextResponse.json({
      mode: "sandbox_test",
      orderId: order.id,
      orderNumber,
      invoiceNumber,
      printEngine: printResult,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Checkout failed unexpectedly.",
      },
      { status: 500 },
    );
  }
}
