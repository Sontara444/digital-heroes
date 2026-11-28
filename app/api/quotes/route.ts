import { NextResponse } from "next/server";
import { z } from "zod";
import { dimensionMm, materialCode, orderQuantity, productSlug } from "@/lib/validation/order-inputs";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  calculateConfigurationPrice,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";

const quoteSchema = z.object({
  productSlug,
  materialCode,
  orientation: z.enum(["portrait", "landscape", "square"]),
  widthMm: dimensionMm,
  heightMm: dimensionMm,
  quantity: orderQuantity,
});

function generateQuoteNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `QT-${datePart}-${rand}`;
}

/**
 * Persists a configured product snapshot as a QUOTE in `product_configurations`
 * AND creates a corresponding `QUOTE`-stage order so Admin Production Console sees
 * quotes entering the pipeline immediately (PRD §05, §11).
 */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.quotes);
  if (limited) return limited;

  const session = await getAuthorizedApiSession(["customer", "admin"]);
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
        note: "SQL migrations not yet applied.",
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
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Surface quote inside Admin Production Console's QUOTE pipeline stage
    const admin = createSupabaseAdminClient();
    const quoteNumber = generateQuoteNumber();
    const { data: quoteOrder } = await admin
      .from("orders")
      .insert({
        order_number: quoteNumber,
        user_id: session.userId,
        organization_id: session.profile.organizationId,
        pipeline_stage: "QUOTE",
        subtotal_ex_vat: breakdown.subtotalExVat,
        discount_total: breakdown.discountTotalExVat,
        vat_total: breakdown.vatAmount,
        total_inc_vat: breakdown.totalIncVat,
        currency: "GBP",
        files_unlocked: false,
      })
      .select("id, order_number")
      .single();

    if (quoteOrder) {
      await admin.from("order_items").insert({
        order_id: quoteOrder.id,
        product_id: bundle.product.id,
        configuration_snapshot: {
          productSlug: bundle.product.slug,
          productName: bundle.product.name,
          divisionName: bundle.division?.name ?? "Print Division",
          materialCode: material?.code ?? "std",
          materialName: material?.name ?? "Standard",
          widthMm: parsed.data.widthMm,
          heightMm: parsed.data.heightMm,
          quantity: parsed.data.quantity,
          discountPercent: breakdown.discountPercent,
          proofVersion: "pending",
        },
        quantity: parsed.data.quantity,
        unit_price_ex_vat: breakdown.unitPriceExVatAfterDiscount,
        line_total_ex_vat: breakdown.subtotalExVat,
      });

      await admin.from("order_status_history").insert({
        order_id: quoteOrder.id,
        from_stage: null,
        to_stage: "QUOTE",
        changed_by: session.userId,
        notes: "Customer saved configuration quote.",
      });
    }

    return NextResponse.json({
      saved: true,
      quote: data,
      quoteNumber: quoteOrder?.order_number ?? null,
      breakdown,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to save quote." },
      { status: 500 },
    );
  }
}
