import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeEnvSecret } from "@/lib/services/checkout";
import { handleStripeWebhookEvent } from "@/lib/services/stripe-webhook";

/**
 * Stripe Webhook Handler (PRD §05, §07).
 * Verifies Stripe signature, enforces payment_status === "paid" and event.id idempotency,
 * advances paid orders to PRODUCTION, launches server print generation, and updates
 * payment/order statuses on failed or expired checkout sessions.
 */
export async function POST(request: Request) {
  const stripeKey = normalizeEnvSecret(process.env.STRIPE_SECRET_KEY);
  const webhookSecret = normalizeEnvSecret(process.env.STRIPE_WEBHOOK_SECRET);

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

  if (typeof event.livemode === "boolean") {
    const expectsLive = stripeKey.startsWith("sk_live_");
    const expectsTest = stripeKey.startsWith("sk_test_");
    if ((expectsTest && event.livemode) || (expectsLive && !event.livemode)) {
      return NextResponse.json(
        { error: "Stripe event livemode does not match configured API key mode." },
        { status: 400 },
      );
    }
  }

  try {
    const admin = createSupabaseAdminClient();
    const result = await handleStripeWebhookEvent({ event, stripe, admin });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Webhook event processing failed.",
      },
      { status: 500 },
    );
  }
}
