import { describe, expect, it } from "vitest";
import {
  resolveDimensionsForOrientation,
  resolveOrientationFromDimensions,
} from "@/lib/domain/orientation";
import { reflowElementsForPrintArea } from "@/lib/domain/designer-geometry";
import { isElementInsidePrintArea } from "@/lib/domain/fitting";
import { calculateConfigurationPrice } from "@/lib/domain/pricing";
import {
  claimNotificationOnce,
  clearNotificationClaim,
  resolveOrderCheckoutNotice,
  type StorageLike,
} from "@/lib/domain/checkout-notification";
import { listActiveProducts } from "@/lib/services/catalogue";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import type { CanvasElement, PrintAreaBounds } from "@/types/domain";

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe("Designer Orientation Switching & Printable Area Reflow", () => {
  it("resolves Square, Landscape, and Portrait dimensions validly across all six products", async () => {
    const products = await listActiveProducts();
    expect(products.length).toBeGreaterThanOrEqual(6);

    for (const product of products) {
      const schema = product.parameterSchema;
      let w = schema.defaultWidthMm;
      let h = schema.defaultHeightMm;

      for (const ori of schema.allowedOrientations) {
        const next = resolveDimensionsForOrientation({
          currentWidthMm: w,
          currentHeightMm: h,
          nextOrientation: ori,
          schema,
        });
        expect(next.widthMm).toBeGreaterThanOrEqual(schema.minWidthMm);
        expect(next.widthMm).toBeLessThanOrEqual(schema.maxWidthMm);
        expect(next.heightMm).toBeGreaterThanOrEqual(schema.minHeightMm);
        expect(next.heightMm).toBeLessThanOrEqual(schema.maxHeightMm);

        if (ori === "square") {
          expect(next.widthMm).toBe(next.heightMm);
          expect(next.orientation).toBe("square");
        } else if (ori === "landscape") {
          expect(next.widthMm).toBeGreaterThan(next.heightMm);
          expect(next.orientation).toBe("landscape");
        } else {
          expect(next.heightMm).toBeGreaterThan(next.widthMm);
          expect(next.orientation).toBe("portrait");
        }

        w = next.widthMm;
        h = next.heightMm;
      }
    }
  });

  it("changes dimensions even when starting from square defaults (Vinyl Sticker 80x80mm)", async () => {
    const products = await listActiveProducts();
    const sticker = products.find((p) => p.slug === "custom-vinyl-sticker")!;

    const landscape = resolveDimensionsForOrientation({
      currentWidthMm: 80,
      currentHeightMm: 80,
      nextOrientation: "landscape",
      schema: sticker.parameterSchema,
    });
    expect(landscape.orientation).toBe("landscape");
    expect(landscape.widthMm).toBeGreaterThan(landscape.heightMm);

    const portrait = resolveDimensionsForOrientation({
      currentWidthMm: landscape.widthMm,
      currentHeightMm: landscape.heightMm,
      nextOrientation: "portrait",
      schema: sticker.parameterSchema,
    });
    expect(portrait.orientation).toBe("portrait");
    expect(portrait.heightMm).toBe(landscape.widthMm);
    expect(portrait.widthMm).toBe(landscape.heightMm);

    const backToSquare = resolveDimensionsForOrientation({
      currentWidthMm: portrait.widthMm,
      currentHeightMm: portrait.heightMm,
      nextOrientation: "square",
      schema: sticker.parameterSchema,
    });
    expect(backToSquare.orientation).toBe("square");
    expect(backToSquare.widthMm).toBe(backToSquare.heightMm);
  });

  it("keeps selected orientation synced when user edits width and height manually", async () => {
    const products = await listActiveProducts();
    const stamp = products.find((p) => p.slug === "self-inking-studio-stamp")!;
    expect(
      resolveOrientationFromDimensions(30, 60, stamp.parameterSchema.allowedOrientations),
    ).toBe("portrait");
    expect(
      resolveOrientationFromDimensions(60, 30, stamp.parameterSchema.allowedOrientations),
    ).toBe("landscape");
    expect(
      resolveOrientationFromDimensions(40, 40, stamp.parameterSchema.allowedOrientations),
    ).toBe("square");
  });

  it("reflows elements proportionally on orientation change while preserving logo aspect ratio inside safe bounds", () => {
    const landscapeBounds: PrintAreaBounds = { xMm: 10, yMm: 10, widthMm: 190, heightMm: 128 };
    const portraitBounds: PrintAreaBounds = { xMm: 10, yMm: 10, widthMm: 128, heightMm: 190 };
    const squareBounds: PrintAreaBounds = { xMm: 10, yMm: 10, widthMm: 159, heightMm: 159 };

    const elements: CanvasElement[] = [
      {
        id: "title-1",
        kind: "text",
        text: "ALPINE TRAIL 50K",
        fontFamily: "display",
        fontSizePt: 22,
        fontWeight: "bold",
        xMm: 20,
        yMm: 16,
        widthMm: 170,
        heightMm: 20,
        rotationDeg: 0,
        shrinkToFit: true,
        minFontSizePt: 8,
        maxFontSizePt: 24,
      },
      {
        id: "logo-1",
        kind: "logo",
        xMm: 80,
        yMm: 50,
        widthMm: 40,
        heightMm: 20,
        naturalAspectRatio: 2,
        lockAspectRatio: true,
        rotationDeg: 0,
      },
    ];

    const portraitElements = reflowElementsForPrintArea({
      elements,
      prevBounds: landscapeBounds,
      nextBounds: portraitBounds,
    });

    for (const el of portraitElements) {
      expect(isElementInsidePrintArea(el, portraitBounds)).toBe(true);
    }

    const portraitLogo = portraitElements.find((el) => el.id === "logo-1")!;
    expect(portraitLogo.widthMm / portraitLogo.heightMm).toBeCloseTo(2, 1);

    const squareElements = reflowElementsForPrintArea({
      elements: portraitElements,
      prevBounds: portraitBounds,
      nextBounds: squareBounds,
    });
    for (const el of squareElements) {
      expect(isElementInsidePrintArea(el, squareBounds)).toBe(true);
    }
  });
});

describe("Dynamic Pricing Parity Across Repeated Option Changes", () => {
  it("recalculates price consistently across dimensions, orientation, material, quantity, and product switches", async () => {
    const bundles = await getAllConfigurationBundles();
    const vinyl = bundles.find((b) => b.product.slug === "custom-vinyl-sticker")!;
    const bib = bundles.find((b) => b.product.slug === "tyvek-race-bib")!;

    const squareStd50 = calculateConfigurationPrice({
      parameterSchema: vinyl.product.parameterSchema,
      pricingRule: vinyl.pricingRule,
      discountTiers: vinyl.discountTiers,
      materialMultiplier: vinyl.materials[0].costMultiplier,
      widthMm: 80,
      heightMm: 80,
      quantity: 50,
    });

    // Switch Square -> Landscape (dimensions become rectangular larger print area)
    const landscapeDims = resolveDimensionsForOrientation({
      currentWidthMm: 80,
      currentHeightMm: 80,
      nextOrientation: "landscape",
      schema: vinyl.product.parameterSchema,
    });
    const landscapeStd50 = calculateConfigurationPrice({
      parameterSchema: vinyl.product.parameterSchema,
      pricingRule: vinyl.pricingRule,
      discountTiers: vinyl.discountTiers,
      materialMultiplier: vinyl.materials[0].costMultiplier,
      widthMm: landscapeDims.widthMm,
      heightMm: landscapeDims.heightMm,
      quantity: 50,
    });
    expect(landscapeStd50.totalIncVat).toBeGreaterThan(squareStd50.totalIncVat);

    // Upgrade material substrate multiplier
    const foil = vinyl.materials.find((m) => m.costMultiplier > 1.2)!;
    const landscapeFoil50 = calculateConfigurationPrice({
      parameterSchema: vinyl.product.parameterSchema,
      pricingRule: vinyl.pricingRule,
      discountTiers: vinyl.discountTiers,
      materialMultiplier: foil.costMultiplier,
      widthMm: landscapeDims.widthMm,
      heightMm: landscapeDims.heightMm,
      quantity: 50,
    });
    expect(landscapeFoil50.totalIncVat).toBeGreaterThan(landscapeStd50.totalIncVat);

    // Increase quantity past volume discount tier (>= 100 -> 12% off)
    const landscapeFoil100 = calculateConfigurationPrice({
      parameterSchema: vinyl.product.parameterSchema,
      pricingRule: vinyl.pricingRule,
      discountTiers: vinyl.discountTiers,
      materialMultiplier: foil.costMultiplier,
      widthMm: landscapeDims.widthMm,
      heightMm: landscapeDims.heightMm,
      quantity: 100,
    });
    expect(landscapeFoil100.discountPercent).toBeGreaterThan(0);
    expect(landscapeFoil100.unitPriceIncVat).toBeLessThan(landscapeFoil50.unitPriceIncVat);

    // Switch product / division
    const bibPrice = calculateConfigurationPrice({
      parameterSchema: bib.product.parameterSchema,
      pricingRule: bib.pricingRule,
      discountTiers: bib.discountTiers,
      materialMultiplier: bib.materials[0].costMultiplier,
      widthMm: 210,
      heightMm: 148,
      quantity: 100,
    });
    expect(bibPrice.totalIncVat).not.toBe(landscapeFoil100.totalIncVat);
  });
});

describe("Stripe Payment Notifications & Duplicate Suppression", () => {
  it("shows 'Payment successful!' strictly for verified paid orders and handles cancelled, failed, pending, and mismatch states", () => {
    const paid = resolveOrderCheckoutNotice({
      highlightedOrderNumber: "DH-20261209-AAAA",
      returnedFromCheckout: true,
      checkoutSessionId: "cs_test_paid_1",
      checkoutVerifyStatus: "paid",
      paymentStatus: "paid",
      paymentProvider: "stripe",
      hasHighlightedOrder: true,
    });
    expect(paid?.kind).toBe("paid");
    expect(paid?.variant).toBe("success");
    expect(paid?.title).toBe("Payment successful!");

    const cancelled = resolveOrderCheckoutNotice({
      highlightedOrderNumber: "DH-20261209-AAAA",
      paymentCancelled: true,
      hasHighlightedOrder: true,
    });
    expect(cancelled?.kind).toBe("cancelled");
    expect(cancelled?.variant).toBe("warning");
    expect(cancelled?.title).toBe("Payment cancelled");

    const failed = resolveOrderCheckoutNotice({
      highlightedOrderNumber: "DH-20261209-BBBB",
      returnedFromCheckout: true,
      checkoutSessionId: "cs_test_fail_1",
      checkoutVerifyStatus: "unpaid",
      paymentStatus: "failed",
      hasHighlightedOrder: true,
    });
    expect(failed?.kind).toBe("failed");
    expect(failed?.variant).toBe("error");
    expect(failed?.title).toBe("Payment failed");

    const pending = resolveOrderCheckoutNotice({
      highlightedOrderNumber: "DH-20261209-CCCC",
      returnedFromCheckout: true,
      checkoutSessionId: "cs_test_pend_1",
      checkoutVerifyStatus: "unpaid",
      paymentStatus: "pending",
      hasHighlightedOrder: true,
    });
    expect(pending?.kind).toBe("pending");
    expect(pending?.variant).toBe("warning");

    const mismatch = resolveOrderCheckoutNotice({
      highlightedOrderNumber: "DH-20261209-DDDD",
      returnedFromCheckout: true,
      checkoutSessionId: "cs_test_bad_1",
      checkoutVerifyStatus: "mismatch",
      paymentStatus: "pending",
      hasHighlightedOrder: true,
    });
    expect(mismatch?.kind).toBe("verification_error");
    expect(mismatch?.variant).toBe("error");

    // Never triggers when user merely visits orders without a verified checkout return
    expect(
      resolveOrderCheckoutNotice({
        highlightedOrderNumber: "DH-20261209-AAAA",
        returnedFromCheckout: false,
        paymentStatus: "paid",
        hasHighlightedOrder: true,
      }),
    ).toBeNull();
  });

  it("prevents duplicate payment success notifications across strict renders and reloads while allowing pending -> paid transition", () => {
    const storage = createMemoryStorage();
    const mount1Seen = new Set<string>();
    const mount2Seen = new Set<string>();

    // Initial pending notice
    expect(claimNotificationOnce("cs_test_1:pending", mount1Seen, storage)).toBe(true);
    // Strict Mode second effect / refresh suppresses duplicate pending toast
    expect(claimNotificationOnce("cs_test_1:pending", mount1Seen, storage)).toBe(false);

    // Webhook completes -> transitions to paid: fires ONCE
    expect(claimNotificationOnce("cs_test_1:paid", mount1Seen, storage)).toBe(true);
    // Reloading page creates new component ref set, still suppressed via sessionStorage!
    expect(claimNotificationOnce("cs_test_1:paid", mount2Seen, storage)).toBe(false);

    // Clearing a cancelled claim allows a fresh checkout attempt later
    expect(claimNotificationOnce("checkout-cancelled:d1:p1", mount1Seen, storage)).toBe(true);
    clearNotificationClaim("checkout-cancelled:d1:p1", mount1Seen, storage);
    expect(claimNotificationOnce("checkout-cancelled:d1:p1", mount2Seen, storage)).toBe(true);
  });
});
