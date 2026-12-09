import { NextResponse } from "next/server";
import { hasSupabaseConfig } from "@/lib/env";
import {
  isDeployedRuntime,
  normalizeEnvSecret,
  resolveStripeMode,
} from "@/lib/services/checkout";

/**
 * Lightweight API health check endpoint (PRD §13 / §14 API boundary).
 * Evaluated at request time via dynamic timestamp.
 */
export async function GET() {
  const stripeKey = normalizeEnvSecret(process.env.STRIPE_SECRET_KEY);
  const webhookSecret = normalizeEnvSecret(process.env.STRIPE_WEBHOOK_SECRET);
  const stripeMode = resolveStripeMode(stripeKey);
  const deployedRuntime = isDeployedRuntime();

  return NextResponse.json({
    status: "ok",
    service: "digital-heroes-platform",
    supabaseConfigured: hasSupabaseConfig(),
    stripeMode,
    stripeCheckoutReady: stripeMode !== "sandbox",
    stripeWebhookConfigured: Boolean(webhookSecret),
    sandboxFallbackActive: !deployedRuntime && stripeMode === "sandbox",
    timestamp: new Date().toISOString(),
  });
}
