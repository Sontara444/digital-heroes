import { NextResponse } from "next/server";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveAppOrigin } from "@/lib/auth/redirect-url";
import { placeOrder, type ShippingAddress } from "@/lib/services/checkout";

/**
 * One-Click Reorder Endpoint (PRD §09, §10).
 *
 * Re-places a previous order from its saved artwork, approved proof and
 * configuration snapshot without redesigning. It goes through the same
 * `placeOrder` service as normal checkout, so the reorder is re-priced from
 * current pricing rules and paid via Stripe (or sandbox mode when Stripe is
 * not configured) — it never marks itself as paid.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.reorder);
  if (limited) return limited;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { orderId } = await context.params;
    const admin = createSupabaseAdminClient();

    const { data: sourceOrder, error: orderErr } = await admin
      .from("orders")
      .select("id, order_number, user_id, shipping_address")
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
      .select("saved_design_id, active_proof_id, configuration_snapshot, quantity")
      .eq("order_id", sourceOrder.id);

    const sourceItem = sourceItems?.[0];
    if (!sourceItem || !sourceItem.saved_design_id || !sourceItem.active_proof_id) {
      return NextResponse.json(
        { error: "Original order is missing saved artwork or approved proof." },
        { status: 400 },
      );
    }

    const snap = (sourceItem.configuration_snapshot ?? {}) as Record<string, unknown>;
    const widthMm = Number(snap.widthMm);
    const heightMm = Number(snap.heightMm);
    const shippingAddress = sourceOrder.shipping_address as ShippingAddress | null;

    if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || !shippingAddress) {
      return NextResponse.json(
        { error: "Original order is missing its size or shipping details." },
        { status: 400 },
      );
    }

    const result = await placeOrder({
      session,
      origin: resolveAppOrigin(request),
      input: {
        designId: sourceItem.saved_design_id,
        proofId: sourceItem.active_proof_id,
        materialCode: typeof snap.materialCode === "string" ? snap.materialCode : undefined,
        widthMm,
        heightMm,
        quantity: sourceItem.quantity,
        shippingAddress,
        reorderOf: { orderNumber: sourceOrder.order_number },
      },
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.body);
  } catch {
    return NextResponse.json(
      { error: "Unexpected error placing reorder." },
      { status: 500 },
    );
  }
}
