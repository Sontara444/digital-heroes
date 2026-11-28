import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const updateProductSchema = z.object({
  productId: z.string().uuid(),
  isActive: z.boolean().optional(),
  baseSetupFee: z.number().min(0).optional(),
  ratePerSqCm: z.number().positive().optional(),
});

/**
 * Admin Product & Pricing Rule Management API (PRD §03).
 */
export async function PATCH(request: Request) {
  const adminSession = await getAuthorizedApiSession(["admin"]);
  if (!adminSession) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid product payload." }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();

    if (typeof parsed.data.isActive === "boolean") {
      await admin
        .from("products")
        .update({ is_active: parsed.data.isActive })
        .eq("id", parsed.data.productId);
    }

    if (
      typeof parsed.data.baseSetupFee === "number" ||
      typeof parsed.data.ratePerSqCm === "number"
    ) {
      const rulePatch: Record<string, number> = {};
      if (typeof parsed.data.baseSetupFee === "number") {
        rulePatch.base_setup_fee = parsed.data.baseSetupFee;
      }
      if (typeof parsed.data.ratePerSqCm === "number") {
        rulePatch.rate_per_sq_cm = parsed.data.ratePerSqCm;
      }
      await admin
        .from("pricing_rules")
        .update(rulePatch)
        .eq("product_id", parsed.data.productId);
    }

    // Storefront catalogue/pricing pages are cached under this tag; expire it so
    // admin edits show up immediately instead of after the 60s revalidate window.
    revalidateTag("catalogue", { expire: 0 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to update product settings." },
      { status: 500 },
    );
  }
}
