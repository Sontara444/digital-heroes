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
  const maxTrackingEm = options.maxTrackingEm ?? 0.04;

  const safeWidthMm = Math.max(4, options.boxWidthMm - 1);
  const safeHeightMm = Math.max(4, options.boxHeightMm - 1);

  if (!cleanText) {
    return {
      text: "",
      fontSizePt: startPt,
      letterSpacingEm: 0,
      lines: [""],
      fitsInsideBox: true,
    };
  }

  // Try from preferred/max size down to minFontPt
  const stepPt = 0.5;
  for (let pt = startPt; pt >= minFontPt; pt -= stepPt) {
    const lineHeightMm = pt * MM_PER_PT * 1.18;
    if (lineHeightMm > safeHeightMm && shrinkToFit) {
      continue;
    }

    // 1) Try single line with normal or slightly compressed horizontal tracking
    for (let track = 0; track >= minTrackingEm; track -= 0.01) {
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
      const lines: string[] = [];
      let current = words[0];
      for (let i = 1; i < words.length; i++) {
        const candidate = `${current} ${words[i]}`;
        if (estimateTextWidthMm(candidate, pt, 0, fontFamily) <= safeWidthMm) {
          current = candidate;
        } else {
          lines.push(current);
          current = words[i];
        }
      }
      lines.push(current);

      const allLinesFitWidth = lines.every(
        (line) => estimateTextWidthMm(line, pt, minTrackingEm, fontFamily) <= safeWidthMm,
      );
      if (allLinesFitWidth && lines.length * lineHeightMm <= safeHeightMm) {
        return {
          text: cleanText,
          fontSizePt: Number(pt.toFixed(1)),
          letterSpacingEm: 0,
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
  const fallbackWidth = estimateTextWidthMm(
    cleanText,
    minFontPt,
    minTrackingEm,
    fontFamily,
  );
  return {
    text: cleanText,
    fontSizePt: minFontPt,
    letterSpacingEm: minTrackingEm,
    lines: [cleanText],
    fitsInsideBox: fallbackWidth <= safeWidthMm,
  };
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
