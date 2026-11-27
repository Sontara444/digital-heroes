import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { executeServerPrintJob } from "@/lib/services/print-engine";
import { sendTransactionalEmail } from "@/lib/services/email";
import type { DesignDocumentState } from "@/types/domain";

/**
 * Stripe Webhook Handler (PRD §05, §07).
 * Verifies Stripe signature, marks payment paid, advances order to PRODUCTION,
 * and launches server-side print-file + CSV merge generation.
 */
export async function POST(request: Request) {
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeKey || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook secrets not configured." },
      { status: 400 },
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature." }, { status: 400 });
  }

  const stripe = new Stripe(stripeKey);
  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Webhook signature verification failed.",
      },
      { status: 400 },
    );
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const meta = session.metadata ?? {};
    if (meta.order_id && meta.order_item_id && meta.proof_id && meta.product_slug) {
      const admin = createSupabaseAdminClient();
      const nowIso = new Date().toISOString();

      await admin
        .from("payments")
        .update({ status: "paid", paid_at: nowIso })
        .eq("gateway_reference", session.id);

      await admin
        .from("orders")
        .update({ pipeline_stage: "PRODUCTION" })
        .eq("id", meta.order_id);

      const { data: orderItem } = await admin
        .from("order_items")
        .select("saved_design_id")
        .eq("id", meta.order_item_id)
        .single();

      if (orderItem?.saved_design_id) {
        const { data: design } = await admin
          .from("saved_designs")
          .select("design_state")
          .eq("id", orderItem.saved_design_id)
          .single();

        if (design?.design_state) {
          await executeServerPrintJob({
            orderId: meta.order_id,
            orderNumber: meta.order_number ?? meta.order_id,
            orderItemId: meta.order_item_id,
            productSlug: meta.product_slug,
            proofId: meta.proof_id,
            designState: design.design_state as DesignDocumentState,
          });
        }
      }

      if (session.customer_email) {
        await sendTransactionalEmail({
          to: session.customer_email,
          subject: `Payment Received — Order ${meta.order_number ?? ""}`,
          html: `<p>Payment confirmed for order <strong>${meta.order_number ?? ""}</strong>. Production has started.</p>`,
        });
      }
    }
  }

  return NextResponse.json({ received: true });
}
