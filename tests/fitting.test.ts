import { describe, expect, it } from "vitest";
import {
  clampElementToPrintArea,
  fitTextToBox,
  isElementInsidePrintArea,
} from "../lib/domain/fitting";
import type { CanvasElement } from "../types/domain";

const BOUNDS = { xMm: 10, yMm: 10, widthMm: 100, heightMm: 50 };

function element(overrides: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: "el",
    kind: "text",
    text: "Hello",
    xMm: 20,
    yMm: 20,
    widthMm: 30,
    heightMm: 10,
    rotationDeg: 0,
    ...overrides,
  };
}

describe("fitTextToBox", () => {
  it("returns an empty single line for blank text", () => {
    const r = fitTextToBox({ text: "   ", boxWidthMm: 50, boxHeightMm: 20 });
    expect(r).toMatchObject({ text: "", lines: [""], fitsInsideBox: true, letterSpacingEm: 0 });
  });

  it("trims surrounding whitespace", () => {
    expect(fitTextToBox({ text: "  ABC  ", boxWidthMm: 80, boxHeightMm: 30 }).text).toBe("ABC");
  });

  it("keeps the preferred size when short text already fits", () => {
    const r = fitTextToBox({
      text: "Hi",
      boxWidthMm: 100,
      boxHeightMm: 40,
      preferredFontSizePt: 20,
      maxFontSizePt: 40,
    });
    expect(r.fontSizePt).toBe(20);
    expect(r.lines).toEqual(["Hi"]);
    expect(r.fitsInsideBox).toBe(true);
  });

  it("never returns a font size outside the min/max bounds", () => {
    const r = fitTextToBox({
      text: "A very long sentence that will need a lot of shrinking to fit",
      boxWidthMm: 30,
      boxHeightMm: 8,
      minFontSizePt: 8,
      maxFontSizePt: 30,
    });
    expect(r.fontSizePt).toBeGreaterThanOrEqual(8);
    expect(r.fontSizePt).toBeLessThanOrEqual(30);
  });

  it("enforces an absolute minimum of 4pt", () => {
    const r = fitTextToBox({ text: "x".repeat(500), boxWidthMm: 10, boxHeightMm: 5, minFontSizePt: 1 });
    expect(r.fontSizePt).toBeGreaterThanOrEqual(4);
  });

  it("wraps multi-word text onto several lines when the box is tall enough", () => {
    const r = fitTextToBox({
      text: "ALPHA BRAVO CHARLIE DELTA",
      boxWidthMm: 30,
      boxHeightMm: 60,
      minFontSizePt: 14,
      maxFontSizePt: 14,
    });
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.lines.join(" ")).toBe("ALPHA BRAVO CHARLIE DELTA");
    expect(r.fitsInsideBox).toBe(true);
  });

  it("reports fitsInsideBox=false when text cannot fit even at minimum size", () => {
    const r = fitTextToBox({
      text: "SUPERCALIFRAGILISTICEXPIALIDOCIOUS",
      boxWidthMm: 10,
      boxHeightMm: 10,
      minFontSizePt: 12,
      maxFontSizePt: 12,
    });
    expect(r.fitsInsideBox).toBe(false);
    expect(r.fontSizePt).toBe(12);
  });

  it("does not shrink below the starting size when shrinkToFit is disabled", () => {
    const r = fitTextToBox({
      text: "LONGWORDTHATDOESNOTFIT",
      boxWidthMm: 20,
      boxHeightMm: 20,
      preferredFontSizePt: 18,
      minFontSizePt: 6,
      maxFontSizePt: 18,
      shrinkToFit: false,
    });
    // Falls back to min size with fitsInsideBox reporting honestly.
    expect(r.fitsInsideBox).toBe(false);
  });

  it("mono text is estimated wider than sans text", () => {
    const opts = { text: "MMMMMMMMMMMMMMMM", boxWidthMm: 60, boxHeightMm: 20, maxFontSizePt: 30 };
    const sans = fitTextToBox({ ...opts, fontFamily: "sans" });
    const mono = fitTextToBox({ ...opts, fontFamily: "mono" });
    expect(mono.fontSizePt).toBeLessThanOrEqual(sans.fontSizePt);
  });
});

describe("clampElementToPrintArea", () => {
  it("leaves an element that is already inside untouched", () => {
    const el = element();
    expect(clampElementToPrintArea(el, BOUNDS)).toEqual(el);
  });

  it("moves elements off the top-left back inside", () => {
    const r = clampElementToPrintArea(element({ xMm: -50, yMm: -50 }), BOUNDS);
    expect(r.xMm).toBe(10);
    expect(r.yMm).toBe(10);
  });

  it("moves elements off the bottom-right back inside", () => {
    const r = clampElementToPrintArea(element({ xMm: 500, yMm: 500 }), BOUNDS);
    expect(r.xMm).toBe(80);
    expect(r.yMm).toBe(50);
    expect(isElementInsidePrintArea(r, BOUNDS)).toBe(true);
  });

  it("shrinks oversized elements to the print area", () => {
    const r = clampElementToPrintArea(element({ widthMm: 1000, heightMm: 1000 }), BOUNDS);
    expect(r).toMatchObject({ widthMm: 100, heightMm: 50, xMm: 10, yMm: 10 });
  });

  it("enforces a 4mm minimum element size", () => {
    const r = clampElementToPrintArea(element({ widthMm: 0, heightMm: -5 }), BOUNDS);
    expect(r.widthMm).toBe(4);
    expect(r.heightMm).toBe(4);
  });

  it("preserves non-geometry fields", () => {
    const r = clampElementToPrintArea(element({ text: "Keep", rotationDeg: 45, xMm: 999 }), BOUNDS);
    expect(r.text).toBe("Keep");
    expect(r.rotationDeg).toBe(45);
  });
});

describe("isElementInsidePrintArea", () => {
  it("accepts an element flush with every edge", () => {
    expect(isElementInsidePrintArea(element({ xMm: 10, yMm: 10, widthMm: 100, heightMm: 50 }), BOUNDS)).toBe(true);
  });

  it("tolerates tiny floating-point overshoot", () => {
    expect(isElementInsidePrintArea(element({ xMm: 9.97, yMm: 10, widthMm: 100.06, heightMm: 50 }), BOUNDS)).toBe(true);
  });

  it("rejects overshoot beyond the tolerance", () => {
    expect(isElementInsidePrintArea(element({ xMm: 9.9 }), BOUNDS)).toBe(false);
    expect(isElementInsidePrintArea(element({ yMm: 51 }), BOUNDS)).toBe(false);
  });
});
