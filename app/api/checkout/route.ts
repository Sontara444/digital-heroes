import { NextResponse } from "next/server";
import { z } from "zod";
import { dimensionMm, materialCode, orderQuantity, shippingAddressSchema } from "@/lib/validation/order-inputs";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { resolveAppOrigin } from "@/lib/auth/redirect-url";
import { placeOrder } from "@/lib/services/checkout";

const checkoutSchema = z.object({
  designId: z.string().uuid(),
  proofId: z.string().uuid(),
  materialCode,
  widthMm: dimensionMm,
  heightMm: dimensionMm,
  quantity: orderQuantity,
  expectedTotalIncVat: z.number().finite().positive().optional(),
  shippingAddress: shippingAddressSchema,
});

/**
 * Transactional Per-Order Checkout Endpoint (PRD §05, §07, §08).
 * Strictly single-order payment (no subscriptions). Approval gate, authoritative
 * pricing and payment all live in the shared `placeOrder` service.
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.checkout);
  if (limited) return limited;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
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

    const result = await placeOrder({
      session,
      origin: resolveAppOrigin(request),
      input: parsed.data,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result.body);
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
