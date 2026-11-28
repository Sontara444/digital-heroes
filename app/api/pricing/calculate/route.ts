import { NextResponse } from "next/server";
import { z } from "zod";
import { dimensionMm, materialCode, orderQuantity, productSlug } from "@/lib/validation/order-inputs";
import {
  calculateConfigurationPrice,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";

const calculateRequestSchema = z.object({
  productSlug,
  materialCode,
  widthMm: dimensionMm,
  heightMm: dimensionMm,
  quantity: orderQuantity,
});

/**
 * Authoritative Server-Side Pricing Endpoint (PRD §05, §14).
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.pricingCalculate);
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = calculateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid pricing request." },
        { status: 400 },
      );
    }

    const bundles = await getAllConfigurationBundles();
    const bundle = bundles.find((b) => b.product.slug === parsed.data.productSlug);
    if (!bundle) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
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

    return NextResponse.json({
      productSlug: bundle.product.slug,
      materialCode: material?.code ?? "std",
      breakdown,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to calculate pricing." },
      { status: 500 },
    );
  }
}
