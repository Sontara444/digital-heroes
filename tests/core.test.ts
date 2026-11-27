import { describe, expect, it } from "vitest";
import {
  calculateConfigurationPrice,
  validateConfigurationDimensions,
} from "../lib/domain/pricing";
import {
  clampElementToPrintArea,
  fitTextToBox,
  isElementInsidePrintArea,
} from "../lib/domain/fitting";
import { renderDesignToSvg } from "../lib/domain/svg-renderer";
import {
  buildOrderOutputDirectory,
  renderArtworkBuffers,
} from "../lib/services/print-engine";
import {
  buildXeroInvoicePayload,
  invoicesToXeroCsv,
} from "../lib/services/accounting";
import type {
  DesignDocumentState,
  PricingRule,
  ProductParameterSchema,
  VolumeDiscountTier,
} from "../types/domain";

const SAMPLE_SCHEMA: ProductParameterSchema = {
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

const SAMPLE_RULE: PricingRule = {
  id: "rule-1",
  productId: "prod-1",
  baseSetupFee: 15,
  ratePerSqCm: 0.0045,
  minUnitPrice: 0.75,
  vatRate: 0.2,
};

const SAMPLE_TIERS: VolumeDiscountTier[] = [
  { id: "t1", productId: "prod-1", minQuantity: 100, discountPercent: 12 },
  { id: "t2", productId: "prod-1", minQuantity: 250, discountPercent: 20 },
  { id: "t3", productId: "prod-1", minQuantity: 500, discountPercent: 28 },
];

describe("PRD §04 & §05: Parameter Configuration, Live Pricing & Volume Discounts", () => {
  it("validates dynamic dimensions and rejects out-of-range inputs", () => {
    expect(validateConfigurationDimensions(SAMPLE_SCHEMA, 210, 148, 50)).toEqual({
      valid: true,
    });

    const tooSmall = validateConfigurationDimensions(SAMPLE_SCHEMA, 10, 148, 50);
    expect(tooSmall.valid).toBe(false);

    const belowMinQty = validateConfigurationDimensions(SAMPLE_SCHEMA, 210, 148, 5);
    expect(belowMinQty.valid).toBe(false);
  });

  it("computes VAT-inclusive totals with zero discount below 100 units and 12% discount at 100+ units", () => {
    const smallRun = calculateConfigurationPrice({
      parameterSchema: SAMPLE_SCHEMA,
      pricingRule: SAMPLE_RULE,
      discountTiers: SAMPLE_TIERS,
      materialMultiplier: 1.0,
      widthMm: 210,
      heightMm: 148,
      quantity: 50,
    });

    expect(smallRun.discountPercent).toBe(0);
    expect(smallRun.vatAmount).toBeCloseTo(smallRun.subtotalExVat * 0.2, 2);
    expect(smallRun.totalIncVat).toBeCloseTo(
      smallRun.subtotalExVat + smallRun.vatAmount,
      2,
    );

    const bulkRun = calculateConfigurationPrice({
      parameterSchema: SAMPLE_SCHEMA,
      pricingRule: SAMPLE_RULE,
      discountTiers: SAMPLE_TIERS,
      materialMultiplier: 1.0,
      widthMm: 210,
      heightMm: 148,
      quantity: 100,
    });

    expect(bulkRun.discountPercent).toBe(12);
    expect(bulkRun.discountTierMinQty).toBe(100);
    expect(bulkRun.unitPriceExVatAfterDiscount).toBeLessThan(
      smallRun.unitPriceExVatAfterDiscount,
    );
  });
});

describe("PRD §04 & §06: Designer Print-Area Constraints & Placeholder Fitting", () => {
  it("clamps elements strictly inside defined print-area bounds", () => {
    const bounds = { xMm: 10, yMm: 10, widthMm: 180, heightMm: 120 };
    const outsideElement = {
      id: "el-1",
      kind: "text" as const,
      text: "OFF EDGE",
      xMm: 180,
      yMm: 2,
      widthMm: 50,
      heightMm: 20,
      rotationDeg: 0,
    };

    expect(isElementInsidePrintArea(outsideElement, bounds)).toBe(false);
    const clamped = clampElementToPrintArea(outsideElement, bounds);
    expect(isElementInsidePrintArea(clamped, bounds)).toBe(true);
    expect(clamped.xMm).toBe(140);
    expect(clamped.yMm).toBe(10);
  });

  it("shrinks font size and applies horizontal tracking so long variable text fits", () => {
    const fitted = fitTextToBox({
      text: "JONAS LINDQVIST-BERGMAN ELITE WAVE",
      boxWidthMm: 70,
      boxHeightMm: 18,
      fontFamily: "mono",
      minFontSizePt: 6,
      maxFontSizePt: 24,
      shrinkToFit: true,
      minTrackingEm: -0.04,
      maxTrackingEm: 0.04,
    });

    expect(fitted.fitsInsideBox).toBe(true);
    expect(fitted.fontSizePt).toBeLessThan(24);
    expect(fitted.fontSizePt).toBeGreaterThanOrEqual(6);
  });
});

describe("PRD §07 & §05: Server Print-File Engine, CSV Merge & Xero Shape", () => {
  const sampleDesign: DesignDocumentState = {
    mode: "designer",
    widthMm: 120,
    heightMm: 80,
    bleedMm: 3,
    dpi: 300,
    printAreaBounds: { xMm: 8, yMm: 8, widthMm: 104, heightMm: 64 },
    backgroundColorHex: "#FAF9F5",
    elements: [
      {
        id: "ph-bib",
        kind: "text",
        placeholderKey: "bib_number",
        text: "0001",
        fontFamily: "display",
        fontSizePt: 32,
        fontWeight: "bold",
        colorHex: "#18181B",
        align: "center",
        xMm: 14,
        yMm: 20,
        widthMm: 92,
        heightMm: 40,
        rotationDeg: 0,
        shrinkToFit: true,
        minFontSizePt: 10,
        maxFontSizePt: 48,
      },
    ],
    csvMerge: {
      fileName: "race.csv",
      storagePath: "test/race.csv",
      rowCount: 2,
      columnMapping: { bib_number: "bib" },
      sampleRows: [{ bib: "0428" }, { bib: "0999" }],
    },
  };

  it("substitutes CSV row variables into SVG proof output", () => {
    const svg = renderDesignToSvg(sampleDesign, {
      includeBleed: true,
      variableRow: { bib: "0428" },
      columnMapping: { bib_number: "bib" },
    });
    expect(svg).toContain("0428");
    expect(svg).toContain("126.00mm"); // 120mm + 3mm*2 bleed
  });

  it("generates real high-resolution PDF and PNG buffers on the server", async () => {
    const files = await renderArtworkBuffers({
      design: sampleDesign,
      baseFileName: "DH-TEST-row-1",
      fileTypePrefix: "csv",
      rowIndex: 1,
      variableRow: { bib: "0428" },
    });

    expect(files).toHaveLength(2);
    const pdf = files.find((f) => f.fileType === "csv_row_pdf");
    const png = files.find((f) => f.fileType === "csv_row_png");

    expect(pdf?.buffer.subarray(0, 4).toString("utf8")).toBe("%PDF");
    expect(png?.buffer.subarray(1, 4).toString("utf8")).toBe("PNG");
  });

  it("formats PRD output directories as OrderID_ProductType_Date_Output", () => {
    const dir = buildOrderOutputDirectory(
      "DH-20261127-ABCD",
      "tyvek-race-bib",
      new Date("2026-11-27T12:00:00Z"),
    );
    expect(dir).toBe("DH-20261127-ABCD_tyvek-race-bib_20261127_Output");
  });

  it("produces valid Xero-ready invoice payloads and CSV export", () => {
    const payload = buildXeroInvoicePayload({
      invoiceNumber: "INV-DH-001",
      orderNumber: "DH-001",
      customerName: "Alex Morgan",
      customerEmail: "alex@example.com",
      currency: "GBP",
      itemDescription: "Tyvek Race Bibs",
      quantity: 100,
      unitPriceExVat: 1.2,
      discountPercent: 12,
      subtotalExVat: 120,
      vatAmount: 24,
      totalIncVat: 144,
      issuedAtIso: "2026-11-27T12:00:00Z",
    });

    expect(payload.Type).toBe("ACCREC");
    expect(payload.Total).toBe(144);
    const csv = invoicesToXeroCsv([payload]);
    expect(csv).toContain("*InvoiceNumber");
    expect(csv).toContain("INV-DH-001");
  });
});
