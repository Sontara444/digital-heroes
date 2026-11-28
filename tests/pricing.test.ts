import { describe, expect, it } from "vitest";
import {
  calculateConfigurationPrice,
  formatCurrency,
  validateConfigurationDimensions,
} from "../lib/domain/pricing";
import type {
  PricingRule,
  ProductParameterSchema,
  VolumeDiscountTier,
} from "../types/domain";

const SCHEMA: ProductParameterSchema = {
  minWidthMm: 20,
  maxWidthMm: 300,
  minHeightMm: 20,
  maxHeightMm: 300,
  defaultWidthMm: 210,
  defaultHeightMm: 148,
  allowedOrientations: ["landscape", "portrait"],
  minQuantity: 20,
  supportsCsvVariableData: true,
  defaultBleedMm: 3,
  targetDpi: 300,
};

const RULE: PricingRule = {
  id: "rule-1",
  productId: "prod-1",
  baseSetupFee: 15,
  ratePerSqCm: 0.0045,
  minUnitPrice: 0.75,
  vatRate: 0.2,
};

const TIERS: VolumeDiscountTier[] = [
  { id: "t1", productId: "prod-1", minQuantity: 100, discountPercent: 12 },
  { id: "t2", productId: "prod-1", minQuantity: 250, discountPercent: 20 },
  { id: "t3", productId: "prod-1", minQuantity: 500, discountPercent: 28 },
];

function price(overrides: Partial<Parameters<typeof calculateConfigurationPrice>[0]> = {}) {
  return calculateConfigurationPrice({
    parameterSchema: SCHEMA,
    pricingRule: RULE,
    discountTiers: TIERS,
    materialMultiplier: 1,
    widthMm: 210,
    heightMm: 148,
    quantity: 50,
    ...overrides,
  });
}

describe("validateConfigurationDimensions", () => {
  it("accepts values exactly on the min/max boundaries", () => {
    expect(validateConfigurationDimensions(SCHEMA, 20, 20, 20)).toEqual({ valid: true });
    expect(validateConfigurationDimensions(SCHEMA, 300, 300, 100000)).toEqual({ valid: true });
  });

  it.each([
    ["NaN width", NaN, 100, 50, /valid numbers/],
    ["Infinity height", 100, Infinity, 50, /valid numbers/],
    ["width too large", 301, 100, 50, /Width must be between 20mm and 300mm/],
    ["height too small", 100, 19, 50, /Height must be between 20mm and 300mm/],
    ["height too large", 100, 301, 50, /Height/],
    ["fractional quantity", 100, 100, 50.5, /whole number of at least 20/],
    ["quantity below minimum", 100, 100, 19, /at least 20/],
    ["quantity above online cap", 100, 100, 100001, /100,000/],
  ])("rejects %s", (_label, w, h, q, message) => {
    const result = validateConfigurationDimensions(SCHEMA, w, h, q);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.error).toMatch(message);
  });
});

describe("calculateConfigurationPrice", () => {
  it("computes area in square centimetres", () => {
    expect(price().areaSqCm).toBeCloseTo(310.8, 2);
  });

  it("applies the minimum unit price floor (scaled by material) for tiny items", () => {
    const result = price({ widthMm: 20, heightMm: 20, quantity: 10000, materialMultiplier: 2 });
    expect(result.baseUnitPriceExVat).toBe(1.5);
  });

  it("amortises the setup fee so unit price falls as quantity rises", () => {
    const few = price({ quantity: 20 });
    const many = price({ quantity: 99 });
    expect(many.baseUnitPriceExVat).toBeLessThan(few.baseUnitPriceExVat);
  });

  it("scales price with the material multiplier", () => {
    const standard = price({ quantity: 1000, widthMm: 300, heightMm: 300 });
    const premium = price({ quantity: 1000, widthMm: 300, heightMm: 300, materialMultiplier: 1.5 });
    expect(premium.baseUnitPriceExVat).toBeGreaterThan(standard.baseUnitPriceExVat);
  });

  it.each([
    [99, 0, null],
    [100, 12, 100],
    [249, 12, 100],
    [250, 20, 250],
    [500, 28, 500],
    [5000, 28, 500],
  ])("quantity %i gets %i%% discount (tier %s)", (quantity, pct, tierMin) => {
    const result = price({ quantity });
    expect(result.discountPercent).toBe(pct);
    expect(result.discountTierMinQty).toBe(tierMin);
  });

  it("picks the highest qualifying tier regardless of input order", () => {
    const shuffled = [TIERS[2], TIERS[0], TIERS[1]];
    expect(price({ quantity: 300, discountTiers: shuffled }).discountPercent).toBe(20);
  });

  it("has no discount when there are no tiers", () => {
    const result = price({ quantity: 1000, discountTiers: [] });
    expect(result.discountPercent).toBe(0);
    expect(result.discountTotalExVat).toBe(0);
  });

  it("keeps totals internally consistent and rounded to pennies", () => {
    for (const quantity of [20, 73, 100, 333, 999, 12345]) {
      const r = price({ quantity });
      expect(r.subtotalExVat).toBeCloseTo(r.unitPriceExVatAfterDiscount * quantity, 2);
      expect(r.vatAmount).toBeCloseTo(r.subtotalExVat * RULE.vatRate, 2);
      expect(r.totalIncVat).toBeCloseTo(r.subtotalExVat + r.vatAmount, 2);
      expect(r.discountTotalExVat).toBeGreaterThanOrEqual(0);
      for (const value of [r.subtotalExVat, r.vatAmount, r.totalIncVat]) {
        expect(Math.round(value * 100) / 100).toBe(value);
      }
    }
  });

  it("is deterministic for identical input (client/server parity)", () => {
    expect(price({ quantity: 321 })).toEqual(price({ quantity: 321 }));
  });

  it("handles zero VAT rates", () => {
    const r = price({ pricingRule: { ...RULE, vatRate: 0 } });
    expect(r.vatAmount).toBe(0);
    expect(r.totalIncVat).toBe(r.subtotalExVat);
  });
});

describe("formatCurrency", () => {
  it("formats GBP by default with two decimals", () => {
    expect(formatCurrency(1234.5)).toBe("£1,234.50");
  });

  it("supports other currencies", () => {
    expect(formatCurrency(10, "EUR")).toBe("€10.00");
  });
});
