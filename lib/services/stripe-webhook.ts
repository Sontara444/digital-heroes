import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeEnvSecret, resolveStripeMode } from "@/lib/services/checkout";
import { executeServerPrintJob } from "@/lib/services/print-engine";
import { escapeHtml, sendTransactionalEmail } from "@/lib/services/email";
import type { DesignDocumentState, PipelineStage } from "@/types/domain";

export type WebhookAdminClient = ReturnType<typeof createSupabaseAdminClient>;

export interface HandleStripeWebhookInput {
  event: Stripe.Event;
  stripe: Pick<Stripe, "checkout">;
  admin: WebhookAdminClient;
}

export interface HandleStripeWebhookResult {
  received: true;
  duplicate?: boolean;
  ignored?: boolean;
  status?: string;
  eventId: string;
  eventType: string;
}

interface EventClaimResult {
  claimed: boolean;
  duplicate: boolean;
  hasEventTable: boolean;
}

interface OrderRow {
  id: string;
  order_number: string;
  user_id: string;
  pipeline_stage: PipelineStage;
  files_unlocked: boolean;
}

interface PaymentRow {
  id: string;
  order_id: string;
  status: "pending" | "paid" | "failed";
}

function isMissingEventTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  return Boolean(error.message && error.message.includes("stripe_webhook_events"));
}

async function claimWebhookEvent(
  admin: WebhookAdminClient,
  event: Stripe.Event,
): Promise<EventClaimResult> {
  const { error } = await admin.from("stripe_webhook_events").insert({
    event_id: event.id,
    event_type: event.type,
    status: "processing",
  });

  if (!error) {
    return { claimed: true, duplicate: false, hasEventTable: true };
  }

  if (error.code === "23505") {
    return { claimed: false, duplicate: true, hasEventTable: true };
  }

  if (isMissingEventTableError(error)) {
    return { claimed: false, duplicate: false, hasEventTable: false };
  }

  throw new Error(`Failed to record webhook idempotency claim: ${error.message}`);
}

async function finalizeWebhookEvent(
  admin: WebhookAdminClient,
  hasEventTable: boolean,
  eventId: string,
  patch: {
    status: "processed" | "ignored";
    gatewayReference?: string | null;
    orderId?: string | null;
    paymentStatus?: string | null;
  },
) {
  if (!hasEventTable) return;
  await admin
    .from("stripe_webhook_events")
    .update({
      status: patch.status,
      gateway_reference: patch.gatewayReference ?? null,
      order_id: patch.orderId ?? null,
      payment_status: patch.paymentStatus ?? null,
      processed_at: new Date().toISOString(),
    })
    .eq("event_id", eventId);
}

async function releaseWebhookClaim(
  admin: WebhookAdminClient,
  hasEventTable: boolean,
  eventId: string,
) {
  if (!hasEventTable) return;
  await admin
    .from("stripe_webhook_events")
    .delete()
    .eq("event_id", eventId)
    .eq("status", "processing");
}

async function findPaymentBySessionOrOrder(
  admin: WebhookAdminClient,
  gatewayReference?: string | null,
  orderId?: string | null,
): Promise<PaymentRow | null> {
  if (gatewayReference) {
    const { data } = await admin
      .from("payments")
      .select("id, order_id, status")
      .eq("gateway_reference", gatewayReference)
      .maybeSingle();
    if (data) return data as PaymentRow;
  }

  if (orderId) {
    const { data } = await admin
      .from("payments")
      .select("id, order_id, status")
      .eq("order_id", orderId)
      .maybeSingle();
    if (data) return data as PaymentRow;
  }

  return null;
}

async function findOrderById(
  admin: WebhookAdminClient,
  orderId?: string | null,
): Promise<OrderRow | null> {
  if (!orderId) return null;
  const { data } = await admin
    .from("orders")
    .select("id, order_number, user_id, pipeline_stage, files_unlocked")
    .eq("id", orderId)
    .maybeSingle();
  return (data as OrderRow | null) ?? null;
}

async function resolveCustomerEmail(
  admin: WebhookAdminClient,
  explicitEmail: string | null | undefined,
  userId?: string | null,
): Promise<string | null> {
  if (explicitEmail) return explicitEmail;
  if (!userId) return null;

  const { data } = await admin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();

  return (data as { email?: string } | null)?.email ?? null;
}

async function handlePaidCheckoutSession(options: {
  session: Stripe.Checkout.Session;
  admin: WebhookAdminClient;
  event: { id: string; type: string } | null;
  hasEventTable: boolean;
}): Promise<HandleStripeWebhookResult> {
  const { session, admin, event, hasEventTable } = options;
  const meta = session.metadata ?? {};
  const eventId = event?.id ?? `return_check:${session.id}`;
  const eventType = event?.type ?? "checkout.session.retrieve";

  // 1. Verify Stripe payment_status === "paid" before marking paid or starting production
  if (session.payment_status !== "paid") {
    if (event) {
      await finalizeWebhookEvent(admin, hasEventTable, eventId, {
        status: "ignored",
        gatewayReference: session.id,
        orderId: meta.order_id ?? null,
        paymentStatus: session.payment_status ?? null,
      });
    }

    return {
      received: true,
      ignored: true,
      status: "awaiting_payment",
      eventId,
      eventType,
    };
  }

  const existingPayment = await findPaymentBySessionOrOrder(
    admin,
    session.id,
    meta.order_id,
  );
  const resolvedOrderId = meta.order_id ?? existingPayment?.order_id ?? null;

  if (!resolvedOrderId) {
    if (event) {
      await finalizeWebhookEvent(admin, hasEventTable, eventId, {
        status: "ignored",
        gatewayReference: session.id,
        paymentStatus: session.payment_status,
      });
    }

    return {
      received: true,
      ignored: true,
      status: "missing_order_reference",
      eventId,
      eventType,
    };
  }

  // 2. Secondary idempotency check (protects against duplicate fulfillment across event types
  //    or when the stripe_webhook_events migration has not yet been applied).
  if (existingPayment?.status === "paid") {
    if (event) {
      await finalizeWebhookEvent(admin, hasEventTable, eventId, {
        status: "processed",
        gatewayReference: session.id,
        orderId: resolvedOrderId,
        paymentStatus: session.payment_status,
      });
    }

    return {
      received: true,
      duplicate: true,
      eventId,
      eventType,
    };
  }

  const nowIso = new Date().toISOString();

  if (existingPayment) {
    const { data: claimedRows, error: payErr } = await admin
      .from("payments")
      .update({ status: "paid", paid_at: nowIso })
      .eq("id", existingPayment.id)
      .neq("status", "paid")
      .select("id");

    if (payErr) {
      throw new Error(`Failed to mark payment paid: ${payErr.message}`);
    }

    if (!claimedRows || claimedRows.length === 0) {
      if (event) {
        await finalizeWebhookEvent(admin, hasEventTable, eventId, {
          status: "processed",
          gatewayReference: session.id,
          orderId: resolvedOrderId,
          paymentStatus: session.payment_status,
        });
      }
      return {
        received: true,
        duplicate: true,
        eventId,
        eventType,
      };
    }
  }

  const order = await findOrderById(admin, resolvedOrderId);
  const orderNumber = meta.order_number ?? order?.order_number ?? resolvedOrderId;

  if (
    order &&
    order.pipeline_stage !== "PRODUCTION" &&
    order.pipeline_stage !== "COMPLETED"
  ) {
    const previousStage = order.pipeline_stage;
    const { error: orderErr } = await admin
      .from("orders")
      .update({ pipeline_stage: "PRODUCTION" })
      .eq("id", order.id);

    if (orderErr) {
      throw new Error(`Failed to advance order to PRODUCTION: ${orderErr.message}`);
    }

    await admin.from("order_status_history").insert({
      order_id: order.id,
      from_stage: previousStage,
      to_stage: "PRODUCTION",
      notes: `Stripe payment confirmed (${session.id}); production started.`,
    });
  } else if (!order) {
    await admin
      .from("orders")
      .update({ pipeline_stage: "PRODUCTION" })
      .eq("id", resolvedOrderId);
  }

  // Execute server print job once if not already unlocked/ready
  if (
    meta.order_item_id &&
    meta.proof_id &&
    meta.product_slug &&
    !order?.files_unlocked
  ) {
    const { data: existingReadyJob } = await admin
      .from("print_jobs")
      .select("id")
      .eq("order_id", resolvedOrderId)
      .eq("status", "ready")
      .maybeSingle();

    if (!existingReadyJob) {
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
            orderId: resolvedOrderId,
            orderNumber,
            orderItemId: meta.order_item_id,
            productSlug: meta.product_slug,
            proofId: meta.proof_id,
            designState: design.design_state as DesignDocumentState,
          });
        }
      }
    }
  }

  const recipientEmail = await resolveCustomerEmail(
    admin,
    session.customer_email,
    order?.user_id,
  );

  if (recipientEmail) {
    const emailResult = await sendTransactionalEmail({
      to: recipientEmail,
      subject: `Payment Received — Order ${orderNumber}`,
      html: `<p>Payment confirmed for order <strong>${orderNumber}</strong>. Production has started.</p>`,
    });

    await admin.from("notification_logs").insert({
      order_id: resolvedOrderId,
      user_id: order?.user_id ?? null,
      event_type: "payment_received",
      recipient_email: recipientEmail,
      status: emailResult.delivered ? "sent" : "logged",
    });
  }

  if (event) {
    await finalizeWebhookEvent(admin, hasEventTable, eventId, {
      status: "processed",
      gatewayReference: session.id,
      orderId: resolvedOrderId,
      paymentStatus: session.payment_status,
    });
  }

  return {
    received: true,
    status: "paid",
    eventId,
    eventType,
  };
}

/**
 * Authoritatively verifies a returning Stripe Hosted Checkout session directly
 * against Stripe's Checkout Sessions API before unlocking/confirming an order.
 * Never marks an order paid unless `payment_status === "paid"`, livemode matches,
 * and session metadata/gateway reference match the caller's own order.
 */
export async function verifyStripeCheckoutReturn(options: {
  sessionId: string;
  userId: string;
  orderNumber?: string;
  stripeKey?: string | null;
}): Promise<{
  verified: boolean;
  status: "paid" | "unpaid" | "mismatch" | "unavailable" | "error";
  orderNumber?: string;
}> {
  const { sessionId, userId, orderNumber } = options;
  const stripeKey = normalizeEnvSecret(options.stripeKey);
  if (!sessionId || !sessionId.startsWith("cs_")) {
    return { verified: false, status: "mismatch" };
  }

  const stripeMode = resolveStripeMode(stripeKey);
  if (stripeMode === "sandbox" || !stripeKey) {
    return { verified: false, status: "unavailable" };
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: payment } = await admin
      .from("payments")
      .select("id, order_id, status, gateway_reference")
      .eq("gateway_reference", sessionId)
      .maybeSingle();

    if (!payment) {
      return { verified: false, status: "mismatch" };
    }

    const order = await findOrderById(admin, payment.order_id);
    if (!order || order.user_id !== userId) {
      return { verified: false, status: "mismatch" };
    }

    if (orderNumber && order.order_number !== orderNumber) {
      return { verified: false, status: "mismatch" };
    }

    if (payment.status === "paid") {
      return { verified: true, status: "paid", orderNumber: order.order_number };
    }

    const stripe = new Stripe(stripeKey);
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    const expectsLive = stripeMode === "live";
    if (typeof session.livemode === "boolean" && session.livemode !== expectsLive) {
      return { verified: false, status: "mismatch", orderNumber: order.order_number };
    }

    if (session.metadata?.order_id && session.metadata.order_id !== order.id) {
      return { verified: false, status: "mismatch", orderNumber: order.order_number };
    }

    if (session.payment_status !== "paid") {
      return { verified: false, status: "unpaid", orderNumber: order.order_number };
    }

    await handlePaidCheckoutSession({
      session,
      admin,
      event: null,
      hasEventTable: false,
    });

    return { verified: true, status: "paid", orderNumber: order.order_number };
  } catch {
    return { verified: false, status: "error" };
  }
}

async function handleFailedOrExpiredCheckout(options: {
  reason: "failed" | "expired";
  gatewayReference: string | null;
  orderId: string | null;
  orderNumber: string | null;
  customerEmail: string | null;
  failureMessage?: string | null;
  admin: WebhookAdminClient;
  event: Stripe.Event;
  hasEventTable: boolean;
}): Promise<HandleStripeWebhookResult> {
  const {
    reason,
    gatewayReference,
    orderId,
    orderNumber,
    customerEmail,
    failureMessage,
    admin,
    event,
    hasEventTable,
  } = options;

  const existingPayment = await findPaymentBySessionOrOrder(
    admin,
    gatewayReference,
    orderId,
  );
  const resolvedOrderId = orderId ?? existingPayment?.order_id ?? null;
  const order = await findOrderById(admin, resolvedOrderId);

  // Never downgrade an order/payment that has already succeeded
  if (
    existingPayment?.status === "paid" ||
    order?.pipeline_stage === "PRODUCTION" ||
    order?.pipeline_stage === "COMPLETED" ||
    order?.files_unlocked
  ) {
    await finalizeWebhookEvent(admin, hasEventTable, event.id, {
      status: "ignored",
      gatewayReference,
      orderId: resolvedOrderId,
      paymentStatus: existingPayment?.status ?? "paid",
    });

    return {
      received: true,
      ignored: true,
      status: "already_paid",
      eventId: event.id,
      eventType: event.type,
    };
  }

  if (existingPayment) {
    const { error: payErr } = await admin
      .from("payments")
      .update({ status: "failed" })
      .eq("id", existingPayment.id)
      .neq("status", "paid");

    if (payErr) {
      throw new Error(`Failed to mark payment failed: ${payErr.message}`);
    }
  } else if (gatewayReference) {
    await admin
      .from("payments")
      .update({ status: "failed" })
      .eq("gateway_reference", gatewayReference)
      .neq("status", "paid");
  }

  const notes =
    reason === "expired"
      ? `Stripe checkout session expired without payment${gatewayReference ? ` (${gatewayReference})` : ""}.`
      : `Stripe payment failed${failureMessage ? `: ${failureMessage}` : ""}${gatewayReference ? ` (${gatewayReference})` : ""}.`;

  if (order) {
    const previousStage = order.pipeline_stage;
    if (previousStage !== "QUOTE") {
      const { error: orderErr } = await admin
        .from("orders")
        .update({ pipeline_stage: "QUOTE", files_unlocked: false })
        .eq("id", order.id);

      if (orderErr) {
        throw new Error(`Failed to update order after ${reason}: ${orderErr.message}`);
      }
    }

    await admin.from("order_status_history").insert({
      order_id: order.id,
      from_stage: previousStage,
      to_stage: "QUOTE",
      notes,
    });
  }

  const resolvedOrderNumber = orderNumber ?? order?.order_number ?? resolvedOrderId ?? "";
  const recipientEmail = await resolveCustomerEmail(
    admin,
    customerEmail,
    order?.user_id,
  );

  if (recipientEmail && resolvedOrderId) {
    let emailDelivered = false;
    if (reason === "failed") {
      const emailResult = await sendTransactionalEmail({
        to: recipientEmail,
        subject: `Payment Failed — Order ${resolvedOrderNumber}`,
        html: `<p>Your payment for order <strong>${resolvedOrderNumber}</strong> could not be processed${failureMessage ? ` (${escapeHtml(failureMessage)})` : ""}. Production has not started.</p>`,
      });
      emailDelivered = emailResult.delivered;
    }

    await admin.from("notification_logs").insert({
      order_id: resolvedOrderId,
      user_id: order?.user_id ?? null,
      event_type: reason === "expired" ? "checkout_expired" : "payment_failed",
      recipient_email: recipientEmail,
      status: emailDelivered ? "sent" : "logged",
    });
  }

  await finalizeWebhookEvent(admin, hasEventTable, event.id, {
    status: "processed",
    gatewayReference,
    orderId: resolvedOrderId,
    paymentStatus: reason,
  });

  return {
    received: true,
    status: reason,
    eventId: event.id,
    eventType: event.type,
  };
}

/**
 * Processes verified Stripe webhook events with:
 * 1. `session.payment_status === "paid"` enforcement prior to production start.
 * 2. Stripe `event.id` idempotency (with payment/order state fallback).
 * 3. Failed and expired checkout session handling.
 */
export async function handleStripeWebhookEvent(
  input: HandleStripeWebhookInput,
): Promise<HandleStripeWebhookResult> {
  const { event, stripe, admin } = input;
  const claim = await claimWebhookEvent(admin, event);

  if (claim.duplicate) {
    return {
      received: true,
      duplicate: true,
      eventId: event.id,
      eventType: event.type,
    };
  }

  try {
    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      return await handlePaidCheckoutSession({
        session,
        admin,
        event,
        hasEventTable: claim.hasEventTable,
      });
    }

    if (event.type === "checkout.session.expired") {
      const session = event.data.object as Stripe.Checkout.Session;
      const meta = session.metadata ?? {};
      return await handleFailedOrExpiredCheckout({
        reason: "expired",
        gatewayReference: session.id,
        orderId: meta.order_id ?? null,
        orderNumber: meta.order_number ?? null,
        customerEmail: session.customer_email ?? null,
        admin,
        event,
        hasEventTable: claim.hasEventTable,
      });
    }

    if (event.type === "checkout.session.async_payment_failed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const meta = session.metadata ?? {};
      return await handleFailedOrExpiredCheckout({
        reason: "failed",
        gatewayReference: session.id,
        orderId: meta.order_id ?? null,
        orderNumber: meta.order_number ?? null,
        customerEmail: session.customer_email ?? null,
        admin,
        event,
        hasEventTable: claim.hasEventTable,
      });
    }

    if (event.type === "payment_intent.payment_failed") {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      let gatewayReference: string | null = null;
      let orderId: string | null = paymentIntent.metadata?.order_id ?? null;
      let orderNumber: string | null = paymentIntent.metadata?.order_number ?? null;
      let customerEmail: string | null = paymentIntent.receipt_email ?? null;

      if (!orderId && !gatewayReference) {
        try {
          const sessions = await stripe.checkout.sessions.list({
            payment_intent: paymentIntent.id,
            limit: 1,
          });
          const linkedSession = sessions.data[0];
          if (linkedSession) {
            gatewayReference = linkedSession.id;
            orderId = linkedSession.metadata?.order_id ?? null;
            orderNumber = orderNumber ?? linkedSession.metadata?.order_number ?? null;
            customerEmail = customerEmail ?? linkedSession.customer_email ?? null;
          }
        } catch {
          // Proceed with whatever metadata was available on the PaymentIntent.
        }
      }

      return await handleFailedOrExpiredCheckout({
        reason: "failed",
        gatewayReference,
        orderId,
        orderNumber,
        customerEmail,
        failureMessage: paymentIntent.last_payment_error?.message ?? null,
        admin,
        event,
        hasEventTable: claim.hasEventTable,
      });
    }

    await finalizeWebhookEvent(admin, claim.hasEventTable, event.id, {
      status: "ignored",
    });

    return {
      received: true,
      ignored: true,
      eventId: event.id,
      eventType: event.type,
    };
  } catch (err) {
    await releaseWebhookClaim(admin, claim.hasEventTable, event.id);
    throw err;
  }
}
