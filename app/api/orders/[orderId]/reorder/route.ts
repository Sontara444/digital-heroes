import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { buildXeroInvoicePayload } from "@/lib/services/accounting";
import { executeServerPrintJob } from "@/lib/services/print-engine";
import { sendTransactionalEmail } from "@/lib/services/email";
import type { DesignDocumentState } from "@/types/domain";

function generateReorderNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `DH-${datePart}-${rand}`;
}

/**
 * One-Click Reorder Endpoint (PRD §09, §10).
 * Re-places a previous order directly from its saved artwork, approved proof,
 * and configuration snapshot without redesigning.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId } = await context.params;
    const admin = createSupabaseAdminClient();

    const { data: sourceOrder, error: orderErr } = await admin
      .from("orders")
      .select(
        "id, order_number, user_id, organization_id, subtotal_ex_vat, discount_total, vat_total, total_inc_vat, currency, shipping_address",
      )
      .eq("id", orderId)
      .single();

    if (orderErr || !sourceOrder || sourceOrder.user_id !== session.userId) {
      return NextResponse.json(
        { error: "Original order not found for your account." },
        { status: 404 },
      );
    }

    const { data: sourceItems } = await admin
      .from("order_items")
      .select(
        "product_id, saved_design_id, active_proof_id, configuration_snapshot, quantity, unit_price_ex_vat, line_total_ex_vat",
      )
      .eq("order_id", sourceOrder.id);

    const sourceItem = sourceItems?.[0];
    if (!sourceItem || !sourceItem.saved_design_id || !sourceItem.active_proof_id) {
      return NextResponse.json(
        { error: "Original order is missing saved artwork or approved proof." },
        { status: 400 },
      );
    }

    const [{ data: design }, { data: proof }, { data: product }] =
      await Promise.all([
        admin
          .from("saved_designs")
          .select("id, design_state")
          .eq("id", sourceItem.saved_design_id)
          .single(),
        admin
          .from("proofs")
          .select("id, status, version_label")
          .eq("id", sourceItem.active_proof_id)
          .single(),
        admin
          .from("products")
          .select("id, name, slug")
          .eq("id", sourceItem.product_id)
          .single(),
      ]);

    if (!design || !proof || proof.status !== "approved" || !product) {
      return NextResponse.json(
        { error: "Saved artwork or approved proof is no longer valid." },
        { status: 400 },
      );
    }

    const newOrderNumber = generateReorderNumber();
    const invoiceNumber = `INV-${newOrderNumber}`;
    const issuedAtIso = new Date().toISOString();
    const snap = (sourceItem.configuration_snapshot ?? {}) as Record<
      string,
      unknown
    >;

    const xeroPayload = buildXeroInvoicePayload({
      invoiceNumber,
      orderNumber: newOrderNumber,
      customerName: session.profile.fullName ?? session.email,
      customerEmail: session.email,
      currency: sourceOrder.currency,
      itemDescription: `Reorder of ${sourceOrder.order_number}: ${product.name} — Proof ${proof.version_label}`,
      quantity: sourceItem.quantity,
      unitPriceExVat: Number(sourceItem.unit_price_ex_vat),
      discountPercent: Number(snap.discountPercent ?? 0),
      subtotalExVat: Number(sourceOrder.subtotal_ex_vat),
      vatAmount: Number(sourceOrder.vat_total),
      totalIncVat: Number(sourceOrder.total_inc_vat),
      issuedAtIso,
    });

    const { data: newOrder, error: createErr } = await admin
      .from("orders")
      .insert({
        order_number: newOrderNumber,
        user_id: session.userId,
        organization_id: sourceOrder.organization_id,
        pipeline_stage: "PRODUCTION",
        subtotal_ex_vat: sourceOrder.subtotal_ex_vat,
        discount_total: sourceOrder.discount_total,
        vat_total: sourceOrder.vat_total,
        total_inc_vat: sourceOrder.total_inc_vat,
        currency: sourceOrder.currency,
        shipping_address: sourceOrder.shipping_address,
        files_unlocked: false,
        xero_export_payload: xeroPayload,
      })
      .select("id, order_number")
      .single();

    if (createErr || !newOrder) {
      return NextResponse.json(
        { error: createErr?.message ?? "Failed to place reorder." },
        { status: 400 },
      );
    }

    const { data: newOrderItem } = await admin
      .from("order_items")
      .insert({
        order_id: newOrder.id,
        product_id: sourceItem.product_id,
        saved_design_id: sourceItem.saved_design_id,
        active_proof_id: sourceItem.active_proof_id,
        configuration_snapshot: sourceItem.configuration_snapshot,
        quantity: sourceItem.quantity,
        unit_price_ex_vat: sourceItem.unit_price_ex_vat,
        line_total_ex_vat: sourceItem.line_total_ex_vat,
      })
      .select("id")
      .single();

    await admin.from("invoices").insert({
      order_id: newOrder.id,
      invoice_number: invoiceNumber,
      xero_data_shape: xeroPayload,
      issued_at: issuedAtIso,
    });

    await admin.from("payments").insert({
      order_id: newOrder.id,
      provider: "sandbox_test",
      gateway_reference: `REORDER-${newOrderNumber}`,
      status: "paid",
      amount: sourceOrder.total_inc_vat,
      currency: sourceOrder.currency,
      paid_at: issuedAtIso,
    });

    await admin.from("order_status_history").insert({
      order_id: newOrder.id,
      from_stage: "ORDER",
      to_stage: "PRODUCTION",
      changed_by: session.userId,
      notes: `One-click reorder from ${sourceOrder.order_number} (Proof ${proof.version_label}).`,
    });

    if (newOrderItem) {
      await executeServerPrintJob({
        orderId: newOrder.id,
        orderNumber: newOrderNumber,
        orderItemId: newOrderItem.id,
        productSlug: product.slug,
        proofId: proof.id,
        designState: design.design_state as DesignDocumentState,
      });
    }

    await sendTransactionalEmail({
      to: session.email,
      subject: `Reorder Confirmed: ${newOrderNumber}`,
      html: `<p>Your one-click reorder <strong>${newOrderNumber}</strong> (based on ${sourceOrder.order_number}) is confirmed and queued for production.</p>`,
    });

    return NextResponse.json({
      orderId: newOrder.id,
      orderNumber: newOrderNumber,
    });
  } catch {
    return NextResponse.json(
      { error: "Unexpected error placing reorder." },
      { status: 500 },
    );
  }
}
