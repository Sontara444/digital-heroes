import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, hasSupabaseConfig } from "@/lib/env";
import {
  CATALOGUE_CACHE_TAG,
  CATALOGUE_REVALIDATE_SECONDS,
  listActiveDivisions,
  listActiveProducts,
} from "@/lib/services/catalogue";
import type {
  Division,
  PricingRule,
  Product,
  ProductMaterial,
  ProductTemplate,
  VolumeDiscountTier,
} from "@/types/domain";

export interface ProductConfigurationBundle {
  product: Product;
  division: Division | null;
  materials: ProductMaterial[];
  templates: ProductTemplate[];
  pricingRule: PricingRule;
  discountTiers: VolumeDiscountTier[];
}

function getPublicClient() {
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const DEFAULT_DISCOUNT_TIERS = (productId: string): VolumeDiscountTier[] => [
  { id: `tier-100-${productId}`, productId, minQuantity: 100, discountPercent: 12 },
  { id: `tier-250-${productId}`, productId, minQuantity: 250, discountPercent: 20 },
  { id: `tier-500-${productId}`, productId, minQuantity: 500, discountPercent: 28 },
];

const FALLBACK_PRICING_BY_SLUG: Record<
  string,
  { setup: number; rate: number; min: number }
> = {
  "custom-vinyl-sticker": { setup: 8, rate: 0.012, min: 0.35 },
  "tyvek-race-bib": { setup: 15, rate: 0.0045, min: 0.75 },
  "enduro-mtb-number-board": { setup: 18, rate: 0.0085, min: 2.2 },
  "self-inking-studio-stamp": { setup: 6, rate: 0.65, min: 12 },
  "custom-acrylic-timber-trophy": { setup: 20, rate: 0.095, min: 22 },
  "precision-laser-cut-plate": { setup: 14, rate: 0.055, min: 8.5 },
};

const FALLBACK_MATERIALS_BY_SLUG: Record<string, Array<Omit<ProductMaterial, "id" | "productId">>> = {
  "custom-vinyl-sticker": [
    { name: "Matte Polymeric Vinyl", code: "vinyl-matte", finish: "Matte UV", costMultiplier: 1.0, thicknessLabel: "100 micron", isActive: true },
    { name: "Gloss Weatherproof Vinyl", code: "vinyl-gloss", finish: "High Gloss", costMultiplier: 1.08, thicknessLabel: "100 micron", isActive: true },
    { name: "Brushed Metallic Foil", code: "vinyl-foil", finish: "Metallic Satin", costMultiplier: 1.28, thicknessLabel: "120 micron", isActive: true },
  ],
  "tyvek-race-bib": [
    { name: "Dupont Tyvek 75gsm", code: "tyvek-75", finish: "Tear-Proof Matte", costMultiplier: 1.0, thicknessLabel: "75 gsm", isActive: true },
    { name: "Heavy Tyvek 105gsm + Eyelets", code: "tyvek-105", finish: "Reinforced Matte", costMultiplier: 1.22, thicknessLabel: "105 gsm", isActive: true },
  ],
  "enduro-mtb-number-board": [
    { name: "Flexible Polypropylene 0.8mm", code: "pp-800", finish: "Satin Anti-Glare", costMultiplier: 1.0, thicknessLabel: "0.8 mm", isActive: true },
    { name: "Pro Downhill Polycarbonate 1.0mm", code: "pc-1000", finish: "Heavy Gloss", costMultiplier: 1.3, thicknessLabel: "1.0 mm", isActive: true },
  ],
  "self-inking-studio-stamp": [
    { name: "Laser-Engraved Rubber + Ink Pad", code: "rubber-std", finish: "600 DPI Crisp", costMultiplier: 1.0, thicknessLabel: "3.2 mm die", isActive: true },
    { name: "Oil-Resistant Industrial Rubber", code: "rubber-ind", finish: "Solvent Ink Ready", costMultiplier: 1.25, thicknessLabel: "3.5 mm die", isActive: true },
  ],
  "custom-acrylic-timber-trophy": [
    { name: "Smoked Acrylic + Walnut Base", code: "acrylic-walnut", finish: "UV Printed", costMultiplier: 1.0, thicknessLabel: "10 mm + 30 mm", isActive: true },
    { name: "Clear Crystal Acrylic + Oak Base", code: "acrylic-oak", finish: "Beveled Edge", costMultiplier: 1.18, thicknessLabel: "12 mm + 30 mm", isActive: true },
  ],
  "precision-laser-cut-plate": [
    { name: "Black Anodised Aluminium 1.5mm", code: "alu-anodised", finish: "Laser Etched", costMultiplier: 1.0, thicknessLabel: "1.5 mm", isActive: true },
    { name: "Cast Matte Acrylic 5mm", code: "acrylic-5mm", finish: "Precision Cut", costMultiplier: 0.88, thicknessLabel: "5.0 mm", isActive: true },
    { name: "Baltic Birch Plywood 6mm", code: "birch-6mm", finish: "Natural Grain", costMultiplier: 0.78, thicknessLabel: "6.0 mm", isActive: true },
  ],
};

function buildFallbackTemplate(product: Product): ProductTemplate {
  const w = product.parameterSchema.defaultWidthMm;
  const h = product.parameterSchema.defaultHeightMm;
  const pad = Math.min(8, Math.round(Math.min(w, h) * 0.1));
  const innerW = Math.max(10, w - pad * 2);
  const innerH = Math.max(8, h - pad * 2);

  return {
    id: `tpl-fallback-${product.slug}`,
    productId: product.id,
    templateGroupId: `tg-${product.divisionId}`,
    name: `${product.name} Standard Zone`,
    orientation: product.parameterSchema.allowedOrientations[0] ?? "landscape",
    trimWidthMm: w,
    trimHeightMm: h,
    bleedMm: product.parameterSchema.defaultBleedMm,
    dpi: product.parameterSchema.targetDpi,
    printAreaBounds: { xMm: pad, yMm: pad, widthMm: innerW, heightMm: innerH },
    placeholders: [
      {
        id: "ph-primary",
        key: product.parameterSchema.supportsCsvVariableData ? "bib_number" : "headline",
        label: product.parameterSchema.supportsCsvVariableData
          ? "Primary Variable Number / ID"
          : "Primary Heading",
        type: product.parameterSchema.supportsCsvVariableData ? "variable_text" : "text",
        xMm: pad + 2,
        yMm: pad + Math.round(innerH * 0.18),
        widthMm: Math.max(8, innerW - 4),
        heightMm: Math.max(6, Math.round(innerH * 0.36)),
        defaultText: product.parameterSchema.supportsCsvVariableData
          ? "0428"
          : "DIGITAL HEROES",
        fontFamily: "display",
        fontWeight: "bold",
        minFontSizePt: 7,
        maxFontSizePt: 64,
        shrinkToFit: true,
        minTrackingEm: -0.04,
        maxTrackingEm: 0.05,
        colorHex: "#18181B",
        align: "center",
      },
      {
        id: "ph-secondary",
        key: product.parameterSchema.supportsCsvVariableData ? "participant_name" : "subline",
        label: product.parameterSchema.supportsCsvVariableData
          ? "Participant / Category"
          : "Specification / Subline",
        type: product.parameterSchema.supportsCsvVariableData ? "variable_text" : "text",
        xMm: pad + 2,
        yMm: pad + Math.round(innerH * 0.62),
        widthMm: Math.max(8, innerW - 4),
        heightMm: Math.max(5, Math.round(innerH * 0.24)),
        defaultText: product.parameterSchema.supportsCsvVariableData
          ? "ELITE WAVE · ALEX MORGAN"
          : "CUSTOM PRODUCTION RUN",
        fontFamily: "mono",
        fontWeight: "bold",
        minFontSizePt: 6,
        maxFontSizePt: 18,
        shrinkToFit: true,
        minTrackingEm: -0.03,
        maxTrackingEm: 0.04,
        colorHex: "#C84B1F",
        align: "center",
      },
    ],
  };
}

/**
 * Live configuration bundles (products + materials + templates + pricing).
 * Memoised per request only — used by checkout and pricing APIs, where prices
 * must reflect the database at the moment of purchase.
 */
export const getAllConfigurationBundles = cache(async function getAllConfigurationBundles(): Promise<
  ProductConfigurationBundle[]
> {
  const [divisions, products] = await Promise.all([
    listActiveDivisions(),
    listActiveProducts(),
  ]);

  const divisionById = new Map(divisions.map((d) => [d.id, d]));

  if (!hasSupabaseConfig()) {
    return products.map((product) => buildFallbackBundle(product, divisionById.get(product.divisionId) ?? null));
  }

  try {
    const supabase = getPublicClient();
    const [matRes, tplRes, ruleRes, tierRes] = await Promise.all([
      supabase
        .from("product_materials")
        .select("id, product_id, name, code, finish, cost_multiplier, thickness_label, is_active")
        .eq("is_active", true),
      supabase
        .from("product_templates")
        .select(
          "id, product_id, template_group_id, name, orientation, trim_width_mm, trim_height_mm, bleed_mm, dpi, print_area_bounds, placeholders",
        )
        .eq("is_active", true),
      supabase
        .from("pricing_rules")
        .select("id, product_id, base_setup_fee, rate_per_sq_cm, min_unit_price, vat_rate"),
      supabase
        .from("volume_discount_tiers")
        .select("id, product_id, min_quantity, discount_percent")
        .order("min_quantity", { ascending: true }),
    ]);

    return products.map((product) => {
      const fallback = buildFallbackBundle(product, divisionById.get(product.divisionId) ?? null);

      const materials: ProductMaterial[] =
        !matRes.error && matRes.data && matRes.data.length > 0
          ? matRes.data
              .filter((m) => m.product_id === product.id)
              .map((m) => ({
                id: m.id,
                productId: m.product_id,
                name: m.name,
                code: m.code,
                finish: m.finish,
                costMultiplier: Number(m.cost_multiplier),
                thicknessLabel: m.thickness_label,
                isActive: m.is_active,
              }))
          : fallback.materials;

      const templates: ProductTemplate[] =
        !tplRes.error && tplRes.data && tplRes.data.length > 0
          ? tplRes.data
              .filter((t) => t.product_id === product.id)
              .map((t) => ({
                id: t.id,
                productId: t.product_id,
                templateGroupId: t.template_group_id,
                name: t.name,
                orientation: t.orientation,
                trimWidthMm: Number(t.trim_width_mm),
                trimHeightMm: Number(t.trim_height_mm),
                bleedMm: Number(t.bleed_mm),
                dpi: Number(t.dpi),
                printAreaBounds: t.print_area_bounds,
                placeholders: t.placeholders,
              }))
          : fallback.templates;

      const ruleRow = !ruleRes.error && ruleRes.data
        ? ruleRes.data.find((r) => r.product_id === product.id)
        : null;

      const pricingRule: PricingRule = ruleRow
        ? {
            id: ruleRow.id,
            productId: ruleRow.product_id,
            baseSetupFee: Number(ruleRow.base_setup_fee),
            ratePerSqCm: Number(ruleRow.rate_per_sq_cm),
            minUnitPrice: Number(ruleRow.min_unit_price),
            vatRate: Number(ruleRow.vat_rate),
          }
        : fallback.pricingRule;

      const discountTiers: VolumeDiscountTier[] =
        !tierRes.error && tierRes.data && tierRes.data.length > 0
          ? tierRes.data
              .filter((t) => t.product_id === product.id)
              .map((t) => ({
                id: t.id,
                productId: t.product_id,
                minQuantity: Number(t.min_quantity),
                discountPercent: Number(t.discount_percent),
              }))
          : fallback.discountTiers;

      return {
        product,
        division: divisionById.get(product.divisionId) ?? null,
        materials: materials.length > 0 ? materials : fallback.materials,
        templates: templates.length > 0 ? templates : fallback.templates,
        pricingRule,
        discountTiers: discountTiers.length > 0 ? discountTiers : fallback.discountTiers,
      };
    });
  } catch {
    return products.map((product) =>
      buildFallbackBundle(product, divisionById.get(product.divisionId) ?? null),
    );
  }
});

/**
 * Configuration bundles for storefront display (configurator, designer), cached
 * across requests for `CATALOGUE_REVALIDATE_SECONDS`. Prices shown here may lag an
 * admin pricing change by up to that long; checkout always re-prices with the live
 * `getAllConfigurationBundles()` on the server.
 */
export const getStorefrontConfigurationBundles = cache(
  unstable_cache(getAllConfigurationBundles, ["storefront-configuration-bundles"], {
    revalidate: CATALOGUE_REVALIDATE_SECONDS,
    tags: [CATALOGUE_CACHE_TAG],
  }),
);

function buildFallbackBundle(
  product: Product,
  division: Division | null,
): ProductConfigurationBundle {
  const matTemplates = FALLBACK_MATERIALS_BY_SLUG[product.slug] ?? [
    {
      name: "Standard Production Stock",
      code: "std",
      finish: "Matte",
      costMultiplier: 1.0,
      thicknessLabel: "Standard",
      isActive: true,
    },
  ];
  const ruleSpec = FALLBACK_PRICING_BY_SLUG[product.slug] ?? {
    setup: 10,
    rate: 0.02,
    min: 1.0,
  };

  return {
    product,
    division,
    materials: matTemplates.map((m, idx) => ({
      ...m,
      id: `mat-${product.slug}-${idx}`,
      productId: product.id,
    })),
    templates: [buildFallbackTemplate(product)],
    pricingRule: {
      id: `rule-${product.slug}`,
      productId: product.id,
      baseSetupFee: ruleSpec.setup,
      ratePerSqCm: ruleSpec.rate,
      minUnitPrice: ruleSpec.min,
      vatRate: 0.2,
    },
    discountTiers: DEFAULT_DISCOUNT_TIERS(product.id),
  };
}
