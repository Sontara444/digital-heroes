import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, hasSupabaseConfig } from "@/lib/env";
import type { Division, GalleryItem, Product, ProductParameterSchema } from "@/types/domain";

interface DivisionRow {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}

interface ProductRow {
  id: string;
  division_id: string;
  name: string;
  slug: string;
  summary: string;
  parameter_schema: ProductParameterSchema;
  is_active: boolean;
}

interface GalleryRow {
  id: string;
  division_id: string;
  product_id: string | null;
  title: string;
  specs_summary: string;
  image_url: string;
  sort_order: number;
}

function getPublicClient() {
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapDivision(row: DivisionRow): Division {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description,
    sortOrder: row.sort_order,
    isActive: row.is_active,
  };
}

function mapProduct(row: ProductRow): Product {
  return {
    id: row.id,
    divisionId: row.division_id,
    name: row.name,
    slug: row.slug,
    summary: row.summary,
    parameterSchema: row.parameter_schema,
    isActive: row.is_active,
  };
}

function mapGalleryItem(row: GalleryRow): GalleryItem {
  return {
    id: row.id,
    divisionId: row.division_id,
    productId: row.product_id,
    title: row.title,
    specsSummary: row.specs_summary,
    imageUrl: row.image_url,
    sortOrder: row.sort_order,
  };
}

/**
 * Fallback catalogue used only if Supabase is unreachable during offline static builds.
 * Keeps all 6 PRD divisions and parameter-driven specs consistent.
 */
const FALLBACK_DIVISIONS: Division[] = [
  {
    id: "div-labels",
    name: "Labels & Stickers",
    slug: "labels-stickers",
    tagline: "Weatherproof die-cut & roll labels",
    description:
      "Custom vinyl decals, product packaging labels, and industrial warning stickers cut to any dimension.",
    sortOrder: 1,
    isActive: true,
  },
  {
    id: "div-race",
    name: "Race & Event Numbers",
    slug: "race-event-numbers",
    tagline: "Sequential Tyvek bibs & CSV bulk runs",
    description:
      "Tear-resistant event bibs and race numbers with automated CSV variable-data numbering and sponsor zones.",
    sortOrder: 2,
    isActive: true,
  },
  {
    id: "div-mtb",
    name: "MTB Boards",
    slug: "mtb-boards",
    tagline: "Enduro & downhill handlebar plates",
    description:
      "High-impact flexible polypropylene mountain bike race plates with custom rider numbers, names, and die-cut zip-tie slots.",
    sortOrder: 3,
    isActive: true,
  },
  {
    id: "div-stamps",
    name: "Stamps",
    slug: "stamps",
    tagline: "Self-inking & heavy-duty workshop stamps",
    description:
      "Precision laser-engraved rubber stamps for packaging, compliance marks, and studio branding.",
    sortOrder: 4,
    isActive: true,
  },
  {
    id: "div-trophies",
    name: "Trophies",
    slug: "trophies",
    tagline: "Custom acrylic, timber & anodised awards",
    description:
      "Precision-cut and UV-printed event trophies and podium plaques engineered to custom proportions.",
    sortOrder: 5,
    isActive: true,
  },
  {
    id: "div-laser",
    name: "Laser-Cut Work",
    slug: "laser-cut-work",
    tagline: "Bespoke acrylic, ply & anodised parts",
    description:
      "Custom signage, industrial tags, stencils, and architectural cutwork manufactured from your vector specs.",
    sortOrder: 6,
    isActive: true,
  },
];

const FALLBACK_PRODUCTS: Product[] = [
  {
    id: "prod-vinyl-sticker",
    divisionId: "div-labels",
    name: "Custom Vinyl Sticker",
    slug: "custom-vinyl-sticker",
    summary:
      "Dynamic-size waterproof vinyl stickers and product labels with custom bleed and crisp contour finishing.",
    parameterSchema: {
      minWidthMm: 20,
      maxWidthMm: 600,
      minHeightMm: 20,
      maxHeightMm: 600,
      defaultWidthMm: 80,
      defaultHeightMm: 80,
      allowedOrientations: ["square", "landscape", "portrait"],
      minQuantity: 25,
      supportsCsvVariableData: false,
      defaultBleedMm: 3,
      targetDpi: 300,
    },
    isActive: true,
  },
  {
    id: "prod-race-bib",
    divisionId: "div-race",
    name: "Tyvek Race Bib (Variable Data)",
    slug: "tyvek-race-bib",
    summary:
      "Waterproof, tear-proof race bibs supporting instant CSV variable-data merge for rider/runner numbers and categories.",
    parameterSchema: {
      minWidthMm: 140,
      maxWidthMm: 300,
      minHeightMm: 100,
      maxHeightMm: 240,
      defaultWidthMm: 210,
      defaultHeightMm: 148,
      allowedOrientations: ["landscape", "portrait"],
      minQuantity: 20,
      supportsCsvVariableData: true,
      defaultBleedMm: 3,
      targetDpi: 300,
    },
    isActive: true,
  },
  {
    id: "prod-mtb-board",
    divisionId: "div-mtb",
    name: "Enduro MTB Number Board",
    slug: "enduro-mtb-number-board",
    summary:
      "Flexible high-impact MTB race plate with CSV rider number/name merge and safe-zone print constraints.",
    parameterSchema: {
      minWidthMm: 150,
      maxWidthMm: 240,
      minHeightMm: 150,
      maxHeightMm: 260,
      defaultWidthMm: 185,
      defaultHeightMm: 205,
      allowedOrientations: ["portrait", "square"],
      minQuantity: 10,
      supportsCsvVariableData: true,
      defaultBleedMm: 4,
      targetDpi: 300,
    },
    isActive: true,
  },
  {
    id: "prod-stamp",
    divisionId: "div-stamps",
    name: "Self-Inking Studio Stamp",
    slug: "self-inking-studio-stamp",
    summary:
      "Precision laser-engraved stamp die sized dynamically to your imprint zone for crisp single-colour impressions.",
    parameterSchema: {
      minWidthMm: 15,
      maxWidthMm: 110,
      minHeightMm: 15,
      maxHeightMm: 75,
      defaultWidthMm: 58,
      defaultHeightMm: 22,
      allowedOrientations: ["landscape", "square", "portrait"],
      minQuantity: 1,
      supportsCsvVariableData: false,
      defaultBleedMm: 0,
      targetDpi: 600,
    },
    isActive: true,
  },
  {
    id: "prod-trophy",
    divisionId: "div-trophies",
    name: "Custom Acrylic & Timber Trophy",
    slug: "custom-acrylic-timber-trophy",
    summary:
      "Layered UV-printed acrylic and hardwood awards with variable winner/category engraving.",
    parameterSchema: {
      minWidthMm: 80,
      maxWidthMm: 260,
      minHeightMm: 120,
      maxHeightMm: 360,
      defaultWidthMm: 140,
      defaultHeightMm: 210,
      allowedOrientations: ["portrait", "square"],
      minQuantity: 1,
      supportsCsvVariableData: true,
      defaultBleedMm: 2,
      targetDpi: 300,
    },
    isActive: true,
  },
  {
    id: "prod-laser",
    divisionId: "div-laser",
    name: "Precision Laser-Cut Plate / Sign",
    slug: "precision-laser-cut-plate",
    summary:
      "Custom-dimensioned acrylic, birch ply, or anodised plates with UV print or crisp laser engraving.",
    parameterSchema: {
      minWidthMm: 30,
      maxWidthMm: 900,
      minHeightMm: 30,
      maxHeightMm: 600,
      defaultWidthMm: 200,
      defaultHeightMm: 100,
      allowedOrientations: ["landscape", "portrait", "square"],
      minQuantity: 1,
      supportsCsvVariableData: false,
      defaultBleedMm: 2,
      targetDpi: 300,
    },
    isActive: true,
  },
];

const FALLBACK_GALLERY: GalleryItem[] = [
  {
    id: "gal-1",
    divisionId: "div-labels",
    productId: "prod-vinyl-sticker",
    title: "Roastery Batch Seal 75x75mm",
    specsSummary: "Matte laminate vinyl · 3mm bleed · 500 unit run",
    imageUrl: "/gallery/labels-stickers.svg",
    sortOrder: 1,
  },
  {
    id: "gal-2",
    divisionId: "div-race",
    productId: "prod-race-bib",
    title: "Alpine Trail 50K Bibs (#001–#650)",
    specsSummary: "148x210mm Tyvek · CSV variable numbering · 300 DPI",
    imageUrl: "/gallery/race-event-numbers.svg",
    sortOrder: 2,
  },
  {
    id: "gal-3",
    divisionId: "div-mtb",
    productId: "prod-mtb-board",
    title: "Ridgecrest Enduro Pro Plates",
    specsSummary: "185x205mm Polypropylene · Auto-fit rider names",
    imageUrl: "/gallery/mtb-boards.svg",
    sortOrder: 3,
  },
  {
    id: "gal-4",
    divisionId: "div-stamps",
    productId: "prod-stamp",
    title: "Warehouse QC Inspection Stamp",
    specsSummary: "58x22mm high-density die · 600 DPI crisp vector",
    imageUrl: "/gallery/stamps.svg",
    sortOrder: 4,
  },
  {
    id: "gal-5",
    divisionId: "div-trophies",
    productId: "prod-trophy",
    title: "National Gravel Series Podium Set",
    specsSummary: "140x210mm Smoked Acrylic + Walnut · UV full-colour",
    imageUrl: "/gallery/trophies.svg",
    sortOrder: 5,
  },
  {
    id: "gal-6",
    divisionId: "div-laser",
    productId: "prod-laser",
    title: "Workshop Machine Spec Plates",
    specsSummary: "200x100mm Anodised Aluminium · Laser etched serials",
    imageUrl: "/gallery/laser-cut-work.svg",
    sortOrder: 6,
  },
];

export async function listActiveDivisions(): Promise<Division[]> {
  if (!hasSupabaseConfig()) return FALLBACK_DIVISIONS;
  try {
    const supabase = getPublicClient();
    const { data, error } = await supabase
      .from("divisions")
      .select("id, name, slug, tagline, description, sort_order, is_active")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) return FALLBACK_DIVISIONS;
    return (data as DivisionRow[]).map(mapDivision);
  } catch {
    return FALLBACK_DIVISIONS;
  }
}

export async function listActiveProducts(divisionSlug?: string): Promise<Product[]> {
  if (!hasSupabaseConfig()) {
    if (!divisionSlug) return FALLBACK_PRODUCTS;
    const div = FALLBACK_DIVISIONS.find((d) => d.slug === divisionSlug);
    return div ? FALLBACK_PRODUCTS.filter((p) => p.divisionId === div.id) : [];
  }

  try {
    const supabase = getPublicClient();
    if (divisionSlug) {
      const { data: division } = await supabase
        .from("divisions")
        .select("id")
        .eq("slug", divisionSlug)
        .eq("is_active", true)
        .single<{ id: string }>();

      if (!division) return [];

      const { data, error } = await supabase
        .from("products")
        .select("id, division_id, name, slug, summary, parameter_schema, is_active")
        .eq("division_id", division.id)
        .eq("is_active", true);

      if (error || !data) return [];
      return (data as ProductRow[]).map(mapProduct);
    }

    const { data, error } = await supabase
      .from("products")
      .select("id, division_id, name, slug, summary, parameter_schema, is_active")
      .eq("is_active", true);

    if (error || !data || data.length === 0) return FALLBACK_PRODUCTS;
    return (data as ProductRow[]).map(mapProduct);
  } catch {
    return FALLBACK_PRODUCTS;
  }
}

export async function getDivisionBySlug(slug: string): Promise<{
  division: Division | null;
  products: Product[];
  galleryItems: GalleryItem[];
}> {
  const [divisions, products, gallery] = await Promise.all([
    listActiveDivisions(),
    listActiveProducts(),
    listPublishedGalleryItems(),
  ]);

  const division = divisions.find((d) => d.slug === slug) ?? null;
  if (!division) {
    return { division: null, products: [], galleryItems: [] };
  }

  return {
    division,
    products: products.filter((p) => p.divisionId === division.id),
    galleryItems: gallery.filter((g) => g.divisionId === division.id),
  };
}

export async function getProductBySlug(slug: string): Promise<{
  product: Product | null;
  division: Division | null;
}> {
  const [divisions, products] = await Promise.all([
    listActiveDivisions(),
    listActiveProducts(),
  ]);
  const product = products.find((p) => p.slug === slug) ?? null;
  if (!product) return { product: null, division: null };
  const division = divisions.find((d) => d.id === product.divisionId) ?? null;
  return { product, division };
}

export async function listPublishedGalleryItems(): Promise<GalleryItem[]> {
  if (!hasSupabaseConfig()) return FALLBACK_GALLERY;
  try {
    const supabase = getPublicClient();
    const { data, error } = await supabase
      .from("gallery_items")
      .select("id, division_id, product_id, title, specs_summary, image_url, sort_order")
      .eq("is_published", true)
      .order("sort_order", { ascending: true });

    if (error || !data || data.length === 0) return FALLBACK_GALLERY;
    return (data as GalleryRow[]).map(mapGalleryItem);
  } catch {
    return FALLBACK_GALLERY;
  }
}
