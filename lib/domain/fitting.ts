import type { CanvasElement, PrintAreaBounds } from "@/types/domain";

export interface FittedTextResult {
  text: string;
  fontSizePt: number;
  letterSpacingEm: number;
  lines: string[];
  fitsInsideBox: boolean;
}

const MM_PER_PT = 25.4 / 72;

function estimateTextWidthMm(
  text: string,
  fontSizePt: number,
  letterSpacingEm: number,
  fontFamily: "sans" | "mono" | "display",
): number {
  const charAdvanceFactor = fontFamily === "mono" ? 0.62 : 0.56;
  const fontHeightMm = fontSizePt * MM_PER_PT;
  const baseAdvance = fontHeightMm * charAdvanceFactor;
  const trackingMm = fontHeightMm * letterSpacingEm;
  if (text.length === 0) return 0;
  return text.length * baseAdvance + Math.max(0, text.length - 1) * trackingMm;
}

/**
 * Per-placeholder fitting engine (PRD §04, §07).
 * Applies shrink-to-fit, horizontal tracking compression, and min/max font size bounds
 * identically across the browser designer and server-side PDF/PNG/CSV print engine.
 */
export function fitTextToBox(options: {
  text: string;
  boxWidthMm: number;
  boxHeightMm: number;
  fontFamily?: "sans" | "mono" | "display";
  minFontSizePt?: number;
  maxFontSizePt?: number;
  preferredFontSizePt?: number;
  shrinkToFit?: boolean;
  minTrackingEm?: number;
  maxTrackingEm?: number;
  customLetterSpacingEm?: number;
  lineHeightMultiplier?: number;
}): FittedTextResult {
  const cleanText = options.text.trim();
  const fontFamily = options.fontFamily ?? "sans";
  const minFontPt = Math.max(4, options.minFontSizePt ?? 7);
  const maxFontPt = Math.max(minFontPt, options.maxFontSizePt ?? 64);
  const startPt = Math.min(
    maxFontPt,
    Math.max(minFontPt, options.preferredFontSizePt ?? maxFontPt),
  );
  const shrinkToFit = options.shrinkToFit ?? true;
  const minTrackingEm = options.minTrackingEm ?? -0.04;
  const customTrack =
    typeof options.customLetterSpacingEm === "number" &&
    Number.isFinite(options.customLetterSpacingEm)
      ? Math.max(-0.08, Math.min(0.35, options.customLetterSpacingEm))
      : undefined;
  const maxTrackingEm = Math.max(
    options.maxTrackingEm ?? 0.04,
    customTrack ?? -0.04,
  );
  const lineHeightMult =
    typeof options.lineHeightMultiplier === "number" &&
    Number.isFinite(options.lineHeightMultiplier)
      ? Math.max(0.85, Math.min(2.4, options.lineHeightMultiplier))
      : 1.18;

  const safeWidthMm = Math.max(4, options.boxWidthMm - 1);
  const safeHeightMm = Math.max(4, options.boxHeightMm - 1);

  if (!cleanText) {
    return {
      text: "",
      fontSizePt: startPt,
      letterSpacingEm: customTrack ?? 0,
      lines: [""],
      fitsInsideBox: true,
    };
  }

  const startTrack = customTrack ?? 0;

  // Try from preferred/max size down to minFontPt
  const stepPt = 0.5;
  for (let pt = startPt; pt >= minFontPt; pt -= stepPt) {
    const lineHeightMm = pt * MM_PER_PT * lineHeightMult;
    if (lineHeightMm > safeHeightMm && shrinkToFit) {
      continue;
    }

    // 1) Try single line starting from custom/default tracking down to tightest allowed tracking
    if (
      customTrack !== undefined &&
      estimateTextWidthMm(cleanText, pt, customTrack, fontFamily) <= safeWidthMm &&
      lineHeightMm <= safeHeightMm
    ) {
      return {
        text: cleanText,
        fontSizePt: Number(pt.toFixed(1)),
        letterSpacingEm: Number(customTrack.toFixed(3)),
        lines: [cleanText],
        fitsInsideBox: true,
      };
    }

    for (let track = startTrack; track >= minTrackingEm; track -= 0.01) {
      const width = estimateTextWidthMm(cleanText, pt, track, fontFamily);
      if (width <= safeWidthMm && lineHeightMm <= safeHeightMm) {
        return {
          text: cleanText,
          fontSizePt: Number(pt.toFixed(1)),
          letterSpacingEm: Number(Math.min(maxTrackingEm, track).toFixed(3)),
          lines: [cleanText],
          fitsInsideBox: true,
        };
      }
    }

    // 2) Try word-wrapping across multiple lines if box height permits
    const words = cleanText.split(/\s+/);
    if (words.length > 1) {
      const wrapTrack = customTrack ?? 0;
      const lines: string[] = [];
      let current = words[0];
      for (let i = 1; i < words.length; i++) {
        const candidate = `${current} ${words[i]}`;
        if (estimateTextWidthMm(candidate, pt, wrapTrack, fontFamily) <= safeWidthMm) {
          current = candidate;
        } else {
          lines.push(current);
          current = words[i];
        }
      }
      lines.push(current);

      const allLinesFitWidth = lines.every(
        (line) =>
          estimateTextWidthMm(line, pt, Math.min(wrapTrack, minTrackingEm), fontFamily) <=
          safeWidthMm,
      );
      if (allLinesFitWidth && lines.length * lineHeightMm <= safeHeightMm) {
        return {
          text: cleanText,
          fontSizePt: Number(pt.toFixed(1)),
          letterSpacingEm: Number(wrapTrack.toFixed(3)),
          lines,
          fitsInsideBox: true,
        };
      }
    }

    if (!shrinkToFit) {
      break;
    }
  }

  // Fallback at minimum font size & tightest tracking
  const fallbackTrack = customTrack ?? minTrackingEm;
  const fallbackWidth = estimateTextWidthMm(
    cleanText,
    minFontPt,
    fallbackTrack,
    fontFamily,
  );
  return {
    text: cleanText,
    fontSizePt: minFontPt,
    letterSpacingEm: Number(fallbackTrack.toFixed(3)),
    lines: [cleanText],
    fitsInsideBox: fallbackWidth <= safeWidthMm,
  };
}

/** Computes consistent SVG text baseline/step/anchor metrics shared across canvas and export. */
export function resolveTextSvgMetrics(options: {
  element: CanvasElement;
  displayText: string;
  offsetX?: number;
  offsetY?: number;
}) {
  const { element, displayText, offsetX = element.xMm, offsetY = element.yMm } = options;
  const fitted = fitTextToBox({
    text: displayText,
    boxWidthMm: element.widthMm,
    boxHeightMm: element.heightMm,
    fontFamily: element.fontFamily,
    minFontSizePt: element.minFontSizePt,
    maxFontSizePt: element.maxFontSizePt ?? element.fontSizePt,
    preferredFontSizePt: element.fontSizePt,
    shrinkToFit: element.shrinkToFit ?? true,
    minTrackingEm: element.minTrackingEm,
    maxTrackingEm: element.maxTrackingEm,
    customLetterSpacingEm: element.letterSpacingEm,
    lineHeightMultiplier: element.lineHeight,
  });

  const lineHeightMult =
    typeof element.lineHeight === "number" && Number.isFinite(element.lineHeight)
      ? Math.max(0.85, Math.min(2.4, element.lineHeight))
      : 1.18;
  const fontSizeMm = fitted.fontSizePt * MM_PER_PT;
  const lineStepMm = fontSizeMm * lineHeightMult;
  const totalTextHeight = fitted.lines.length * lineStepMm;
  const startY = offsetY + (element.heightMm - totalTextHeight) / 2 + fontSizeMm * 0.85;
  const anchor: "start" | "middle" | "end" =
    element.align === "left" ? "start" : element.align === "right" ? "end" : "middle";
  const anchorX =
    element.align === "left"
      ? offsetX + 1
      : element.align === "right"
        ? offsetX + element.widthMm - 1
        : offsetX + element.widthMm / 2;

  return { fitted, fontSizeMm, lineStepMm, startY, anchor, anchorX };
}

/**
 * Clamps any canvas element strictly inside the defined print-area bounds (PRD §06).
 * Unprintable elements outside the printable zone cannot be created or saved.
 */
export function clampElementToPrintArea(
  element: CanvasElement,
  bounds: PrintAreaBounds,
): CanvasElement {
  const clampedWidth = Math.min(Math.max(4, element.widthMm), bounds.widthMm);
  const clampedHeight = Math.min(Math.max(4, element.heightMm), bounds.heightMm);

  const minX = bounds.xMm;
  const maxX = bounds.xMm + bounds.widthMm - clampedWidth;
  const minY = bounds.yMm;
  const maxY = bounds.yMm + bounds.heightMm - clampedHeight;

  return {
    ...element,
    widthMm: Number(clampedWidth.toFixed(2)),
    heightMm: Number(clampedHeight.toFixed(2)),
    xMm: Number(Math.min(Math.max(element.xMm, minX), maxX).toFixed(2)),
    yMm: Number(Math.min(Math.max(element.yMm, minY), maxY).toFixed(2)),
  };
}

export function isElementInsidePrintArea(
  element: CanvasElement,
  bounds: PrintAreaBounds,
): boolean {
  const tolerance = 0.05;
  return (
    element.xMm >= bounds.xMm - tolerance &&
    element.yMm >= bounds.yMm - tolerance &&
    element.xMm + element.widthMm <= bounds.xMm + bounds.widthMm + tolerance &&
    element.yMm + element.heightMm <= bounds.yMm + bounds.heightMm + tolerance
  );
}
