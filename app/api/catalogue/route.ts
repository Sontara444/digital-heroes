import { NextResponse } from "next/server";
import {
  listActiveDivisions,
  listActiveProducts,
  listPublishedGalleryItems,
} from "@/lib/services/catalogue";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/security/rate-limit";

/**
 * Public Catalogue API (PRD §04, §14 mobile-app-ready endpoint).
 */
export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.catalogue);
  if (limited) return limited;

  const [divisions, products, gallery] = await Promise.all([
    listActiveDivisions(),
    listActiveProducts(),
    listPublishedGalleryItems(),
  ]);

  return NextResponse.json({
    divisions,
    products,
    gallery,
  });
}
