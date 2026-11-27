import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  calculateConfigurationPrice,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";

const quoteSchema = z.object({
  productSlug: z.string().min(1),
  materialCode: z.string().optional(),
  orientation: z.enum(["portrait", "landscape", "square"]),
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  quantity: z.number().int().positive(),
});

/**
 * Persists a configured product snapshot as a QUOTE record (PRD §05, §11).
 */
export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to save your quote to your account." },
      { status: 401 },
    );
  }

  try {
    const body = await request.json();
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid quote payload." },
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

    const supabase = await createSupabaseServerClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(bundle.product.id);
    if (!isUuid) {
      return NextResponse.json({
        saved: false,
        note: "Part 2 SQL migration not yet applied; quote verified in memory.",
        breakdown,
      });
    }

    const { data, error } = await supabase
      .from("product_configurations")
      .insert({
        user_id: session.userId,
        organization_id: session.profile.organizationId,
        product_id: bundle.product.id,
        material_id: /^[0-9a-f]{8}-/i.test(material?.id ?? "") ? material.id : null,
        template_id: /^[0-9a-f]{8}-/i.test(bundle.templates[0]?.id ?? "")
          ? bundle.templates[0].id
          : null,
        width_mm: parsed.data.widthMm,
        height_mm: parsed.data.heightMm,
        orientation: parsed.data.orientation,
        quantity: parsed.data.quantity,
        unit_price_ex_vat: breakdown.unitPriceExVatAfterDiscount,
        discount_percent: breakdown.discountPercent,
        subtotal_ex_vat: breakdown.subtotalExVat,
        vat_amount: breakdown.vatAmount,
        total_inc_vat: breakdown.totalIncVat,
        status: "quote",
      })
      .select("id, created_at")
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 },
      );
    }

    return NextResponse.json({ saved: true, quote: data, breakdown });
  } catch {
    return NextResponse.json(
      { error: "Failed to save quote." },
      { status: 500 },
    );
  }
}
