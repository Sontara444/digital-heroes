import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  BACKGROUND_PATTERNS,
  DESIGN_ELEMENT_PRESETS,
  PASTEL_GRADIENT_PRESETS,
  normalizeHexColor,
  resolveSvgFontWeight,
} from "@/lib/domain/designer-elements";
import { distributeElementsEvenly } from "@/lib/domain/designer-geometry";
import { resolveTextSvgMetrics } from "@/lib/domain/fitting";
import { renderDesignToSvg } from "@/lib/domain/svg-renderer";
import type { CanvasElement, DesignDocumentState, PrintAreaBounds } from "@/types/domain";

const BOUNDS: PrintAreaBounds = {
  xMm: 10,
  yMm: 10,
  widthMm: 190,
  heightMm: 128,
};

describe("Designer Typography, Colors, Shapes, Logos & Backgrounds", () => {
  it("supports Light/Regular/Medium/Bold font weights, letter spacing, line height, outline stroke, and text shadow cleanly", async () => {
    expect(resolveSvgFontWeight("light")).toBe("300");
    expect(resolveSvgFontWeight("normal")).toBe("400");
    expect(resolveSvgFontWeight("medium")).toBe("500");
    expect(resolveSvgFontWeight("bold")).toBe("700");

    const textEl: CanvasElement = {
      id: "txt-enhanced",
      kind: "text",
      text: "DIGITAL HEROES STUDIO",
      fontFamily: "display",
      fontSizePt: 18,
      fontWeight: "medium",
      letterSpacingEm: 0.12,
      lineHeight: 1.45,
      colorHex: "#FFFFFF",
      textStrokeColorHex: "#18181B",
      textStrokeWidthMm: 0.6,
      shadowEnabled: true,
      shadowColorHex: "#0F172A",
      shadowOpacity: 0.4,
      shadowBlurMm: 0.8,
      shadowOffsetXMm: 0.7,
      shadowOffsetYMm: 0.7,
      align: "center",
      xMm: 20,
      yMm: 25,
      widthMm: 150,
      heightMm: 45,
      rotationDeg: 0,
      shrinkToFit: true,
      minFontSizePt: 8,
      maxFontSizePt: 24,
    };

    const metrics = resolveTextSvgMetrics({ element: textEl, displayText: textEl.text! });
    expect(metrics.fitted.letterSpacingEm).toBeCloseTo(0.12, 2);
    expect(metrics.lineStepMm).toBeCloseTo(metrics.fontSizeMm * 1.45, 2);

    const svg = renderDesignToSvg(
      {
        mode: "designer",
        widthMm: 210,
        heightMm: 148,
        bleedMm: 3,
        dpi: 300,
        printAreaBounds: BOUNDS,
        backgroundColorHex: "#FAF9F5",
        elements: [textEl],
      },
      { includeBleed: false, showPrintGuides: false },
    );

    expect(svg).toContain('font-weight="500"');
    expect(svg).toContain('letter-spacing="0.12em"');
    expect(svg).toContain('stroke="#18181B"');
    expect(svg).toContain('paint-order="stroke"');
    expect(svg).toContain("<feDropShadow");

    const png = await sharp(Buffer.from(svg)).resize(420, 296).png().toBuffer();
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(420);
  });

  it("renders pastel gradient backgrounds, opacity, subtle patterns, and background photo cleanly into full bleed", async () => {
    const gradient = PASTEL_GRADIENT_PRESETS[1];
    for (const pat of BACKGROUND_PATTERNS) {
      const doc: DesignDocumentState = {
        mode: "designer",
        widthMm: 210,
        heightMm: 148,
        bleedMm: 3,
        dpi: 300,
        printAreaBounds: BOUNDS,
        backgroundColorHex: "#FAF9F5",
        background: {
          fillType: "gradient",
          gradientFromHex: gradient.fromHex,
          gradientToHex: gradient.toHex,
          gradientAngleDeg: gradient.angleDeg,
          opacity: 0.72,
          pattern: pat.id,
          patternColorHex: "#0F172A",
          patternOpacity: 0.16,
          imageDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        },
        elements: [],
      };

      const svg = renderDesignToSvg(doc, { includeBleed: true });
      expect(svg).toContain("<linearGradient");
      expect(svg).toContain(gradient.fromHex);
      expect(svg).toContain(gradient.toHex);
      expect(svg).toContain('opacity="0.72"');
      expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
      if (pat.id !== "none") {
        expect(svg).toContain("<pattern");
      } else {
        expect(svg).not.toContain("<pattern");
      }

      const png = await sharp(Buffer.from(svg)).resize(216, 154).png().toBuffer();
      expect(png.byteLength).toBeGreaterThan(100);
    }

    // Rejects unsafe background image URLs seamlessly
    const unsafeSvg = renderDesignToSvg({
      mode: "designer",
      widthMm: 100,
      heightMm: 100,
      bleedMm: 3,
      dpi: 300,
      printAreaBounds: { xMm: 8, yMm: 8, widthMm: 84, heightMm: 84 },
      backgroundColorHex: "#FFFFFF",
      background: {
        imageDataUrl: "javascript:alert(1)",
      },
      elements: [],
    });
    expect(unsafeSvg).not.toContain("javascript:");
    expect(unsafeSvg).not.toContain("<image");
  });

  it("renders logo borders, drop shadow, opacity, horizontal/vertical flip cleanly and preserves print compatibility", async () => {
    const logo: CanvasElement = {
      id: "logo-fx",
      kind: "logo",
      logoDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      xMm: 40,
      yMm: 40,
      widthMm: 50,
      heightMm: 30,
      rotationDeg: 15,
      opacity: 0.8,
      flipX: true,
      flipY: true,
      borderColorHex: "#C84B1F",
      borderWidthMm: 1.2,
      shadowEnabled: true,
      shadowColorHex: "#18181B",
      shadowOpacity: 0.5,
      shadowBlurMm: 1.0,
      shadowOffsetXMm: 0.8,
      shadowOffsetYMm: 0.8,
    };

    const svg = renderDesignToSvg({
      mode: "designer",
      widthMm: 210,
      heightMm: 148,
      bleedMm: 3,
      dpi: 300,
      printAreaBounds: BOUNDS,
      backgroundColorHex: "#FFFFFF",
      elements: [logo],
    });

    expect(svg).toContain("rotate(15 65.00 55.00)");
    expect(svg).toContain("scale(-1 -1)");
    expect(svg).toContain('stroke="#C84B1F"');
    expect(svg).toContain('stroke-width="1.20"');
    expect(svg).toContain("<feDropShadow");
    expect(svg).toContain('opacity="0.80"');

    const png = await sharp(Buffer.from(svg)).resize(300, 210).png().toBuffer();
    expect(png.byteLength).toBeGreaterThan(100);
  });

  it("renders all shape enhancements and curated icons/badges/stickers cleanly with borderless option", async () => {
    const elements: CanvasElement[] = DESIGN_ELEMENT_PRESETS.map((preset, idx) => ({
      id: `preset-${preset.shapeType}`,
      kind: "shape",
      shapeType: preset.shapeType,
      fillColorHex: "#C84B1F",
      strokeColorHex: "#18181B",
      strokeWidthMm: preset.shapeType === "rect" ? 0 : 0.6,
      cornerRadiusMm: preset.shapeType === "rect" ? 3 : 0,
      opacity: 0.9,
      xMm: 15 + (idx % 6) * 24,
      yMm: 15 + Math.floor(idx / 6) * 28,
      widthMm: 18,
      heightMm: preset.shapeType === "line" ? 4 : 18,
      rotationDeg: 0,
    }));

    const svg = renderDesignToSvg({
      mode: "designer",
      widthMm: 210,
      heightMm: 148,
      bleedMm: 3,
      dpi: 300,
      printAreaBounds: BOUNDS,
      backgroundColorHex: "#FFFFFF",
      elements,
    });

    expect(svg).toContain('stroke="none"'); // borderless rect supported cleanly
    expect(svg).toContain('rx="3.00"');
    expect(svg).toContain("<path ");
    expect(svg).toContain('opacity="0.90"');

    const png = await sharp(Buffer.from(svg)).resize(420, 296).png().toBuffer();
    expect(png.byteLength).toBeGreaterThan(200);
  });

  it("normalizes custom HEX inputs and distributes 3+ unlocked selected elements evenly", () => {
    expect(normalizeHexColor("#c84b1f")).toBe("#C84B1F");
    expect(normalizeHexColor("2563eb")).toBe("#2563EB");
    expect(normalizeHexColor("abc")).toBe("#AABBCC");
    expect(normalizeHexColor("not-a-color")).toBeNull();

    const base: CanvasElement[] = [
      {
        id: "el-left",
        kind: "shape",
        shapeType: "rect",
        xMm: 20,
        yMm: 20,
        widthMm: 20,
        heightMm: 20,
        rotationDeg: 0,
      },
      {
        id: "el-mid",
        kind: "shape",
        shapeType: "rect",
        xMm: 35,
        yMm: 30,
        widthMm: 20,
        heightMm: 20,
        rotationDeg: 0,
      },
      {
        id: "el-right",
        kind: "shape",
        shapeType: "rect",
        xMm: 120,
        yMm: 90,
        widthMm: 20,
        heightMm: 20,
        rotationDeg: 0,
      },
      {
        id: "el-locked",
        kind: "shape",
        shapeType: "rect",
        locked: true,
        xMm: 45,
        yMm: 45,
        widthMm: 20,
        heightMm: 20,
        rotationDeg: 0,
      },
    ];

    const hDistributed = distributeElementsEvenly({
      elements: base,
      selectedIds: ["el-left", "el-mid", "el-right", "el-locked"],
      axis: "horizontal",
      bounds: BOUNDS,
    });

    // Total span 20..140 = 120mm, 3 items of 20mm = 60mm => gap = 30mm => x = 20, 70, 120; locked stays 45
    expect(hDistributed.find((e) => e.id === "el-left")?.xMm).toBe(20);
    expect(hDistributed.find((e) => e.id === "el-mid")?.xMm).toBe(70);
    expect(hDistributed.find((e) => e.id === "el-right")?.xMm).toBe(120);
    expect(hDistributed.find((e) => e.id === "el-locked")?.xMm).toBe(45);

    const vDistributed = distributeElementsEvenly({
      elements: base,
      selectedIds: ["el-left", "el-mid", "el-right"],
      axis: "vertical",
      bounds: BOUNDS,
    });
    // Vertical span 20..110 = 90mm, 3 items of 20mm = 60mm => gap = 15mm => y = 20, 55, 90
    expect(vDistributed.find((e) => e.id === "el-left")?.yMm).toBe(20);
    expect(vDistributed.find((e) => e.id === "el-mid")?.yMm).toBe(55);
    expect(vDistributed.find((e) => e.id === "el-right")?.yMm).toBe(90);
  });
});
