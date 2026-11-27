import type {
  PriceBreakdown,
  PricingRule,
  ProductParameterSchema,
  VolumeDiscountTier,
} from "@/types/domain";

export interface PricingCalculationInput {
  parameterSchema: ProductParameterSchema;
  pricingRule: PricingRule;
  discountTiers: VolumeDiscountTier[];
  materialMultiplier: number;
  widthMm: number;
  heightMm: number;
  quantity: number;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Validates dynamic dimensions & quantity against the product's parameter schema (PRD §04).
 */
export function validateConfigurationDimensions(
  schema: ProductParameterSchema,
  widthMm: number,
  heightMm: number,
  quantity: number,
): { valid: true } | { valid: false; error: string } {
  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) {
    return { valid: false, error: "Dimensions must be valid numbers." };
  }
  if (widthMm < schema.minWidthMm || widthMm > schema.maxWidthMm) {
    return {
      valid: false,
      error: `Width must be between ${schema.minWidthMm}mm and ${schema.maxWidthMm}mm.`,
    };
  }
  if (heightMm < schema.minHeightMm || heightMm > schema.maxHeightMm) {
    return {
      valid: false,
      error: `Height must be between ${schema.minHeightMm}mm and ${schema.maxHeightMm}mm.`,
    };
  }
  if (!Number.isInteger(quantity) || quantity < schema.minQuantity) {
    return {
      valid: false,
      error: `Quantity must be a whole number of at least ${schema.minQuantity}.`,
    };
  }
  if (quantity > 100000) {
    return { valid: false, error: "Maximum online order quantity is 100,000 units." };
  }
  return { valid: true };
}

/**
 * Deterministic Instant Pricing Engine (PRD §05).
 * Shared identically by the browser configurator and authoritative server checkout verification.
 */
export function calculateConfigurationPrice(
  input: PricingCalculationInput,
): PriceBreakdown {
  const {
    pricingRule,
    discountTiers,
    materialMultiplier,
    widthMm,
    heightMm,
    quantity,
  } = input;

  const areaSqCm = roundMoney((widthMm * heightMm) / 100);
  const setupAmortizedPerUnit = pricingRule.baseSetupFee / Math.max(1, quantity);
  const rawUnitPrice =
    areaSqCm * pricingRule.ratePerSqCm * materialMultiplier + setupAmortizedPerUnit;
  const baseUnitPriceExVat = roundMoney(
    Math.max(pricingRule.minUnitPrice * materialMultiplier, rawUnitPrice),
  );

  // Automatic volume discount: pick highest qualifying quantity floor (e.g. >= 100 units)
  const qualifyingTier = [...discountTiers]
    .filter((tier) => quantity >= tier.minQuantity)
    .sort((a, b) => b.minQuantity - a.minQuantity)[0];

  const discountPercent = qualifyingTier ? qualifyingTier.discountPercent : 0;
  const unitPriceExVatAfterDiscount = roundMoney(
    baseUnitPriceExVat * (1 - discountPercent / 100),
  );

  const grossExVat = roundMoney(baseUnitPriceExVat * quantity);
  const subtotalExVat = roundMoney(unitPriceExVatAfterDiscount * quantity);
  const discountTotalExVat = roundMoney(Math.max(0, grossExVat - subtotalExVat));
  const vatAmount = roundMoney(subtotalExVat * pricingRule.vatRate);
  const totalIncVat = roundMoney(subtotalExVat + vatAmount);
  const unitPriceIncVat = roundMoney(totalIncVat / Math.max(1, quantity));

  return {
    widthMm,
    heightMm,
    areaSqCm,
    quantity,
    materialMultiplier,
    baseUnitPriceExVat,
    discountPercent,
    discountTierMinQty: qualifyingTier ? qualifyingTier.minQuantity : null,
    unitPriceExVatAfterDiscount,
    subtotalExVat,
    discountTotalExVat,
    vatRate: pricingRule.vatRate,
    vatAmount,
    totalIncVat,
    unitPriceIncVat,
  };
}

export function formatCurrency(amount: number, currency = "GBP"): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
