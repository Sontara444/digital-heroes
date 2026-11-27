import { NextResponse } from "next/server";
import {
  listActiveDivisions,
  listActiveProducts,
  listPublishedGalleryItems,
} from "@/lib/services/catalogue";

/**
 * Public Catalogue API (PRD §04, §14 mobile-app-ready endpoint).
 */
export async function GET() {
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
