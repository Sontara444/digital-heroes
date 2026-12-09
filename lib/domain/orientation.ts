import type { Orientation, ProductParameterSchema } from "@/types/domain";

const DEFAULT_RECT_ASPECT_RATIO = 1.4;

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Infers geometric canvas orientation directly from physical trim dimensions.
 */
export function inferOrientationFromDimensions(
  widthMm: number,
  heightMm: number,
): Orientation {
  if (Math.abs(widthMm - heightMm) < 0.01) return "square";
  return widthMm > heightMm ? "landscape" : "portrait";
}

/**
 * Resolves the active orientation allowed by the product's parameter schema
 * while keeping width/height and UI selection synchronized.
 */
export function resolveOrientationFromDimensions(
  widthMm: number,
  heightMm: number,
  allowedOrientations: Orientation[],
  fallback?: Orientation,
): Orientation {
  const inferred = inferOrientationFromDimensions(widthMm, heightMm);
  if (allowedOrientations.length === 0) return inferred;
  if (allowedOrientations.includes(inferred)) return inferred;
  if (fallback && allowedOrientations.includes(fallback)) return fallback;
  return allowedOrientations[0];
}

function resolveRectangularDimensions(options: {
  currentLongMm: number;
  currentShortMm: number;
  minLongMm: number;
  maxLongMm: number;
  minShortMm: number;
  maxShortMm: number;
  defaultLongMm: number;
  defaultShortMm: number;
}): { longMm: number; shortMm: number } {
  const {
    currentLongMm,
    currentShortMm,
    minLongMm,
    maxLongMm,
    minShortMm,
    maxShortMm,
    defaultLongMm,
    defaultShortMm,
  } = options;

  const targetRatio =
    defaultLongMm > defaultShortMm
      ? defaultLongMm / Math.max(1, defaultShortMm)
      : DEFAULT_RECT_ASPECT_RATIO;

  let longMm: number;
  let shortMm: number;

  if (currentShortMm > currentLongMm) {
    // Flipping from the opposite orientation: swap existing axes directly.
    longMm = currentShortMm;
    shortMm = currentLongMm;
  } else if (currentLongMm > currentShortMm) {
    // Already in the requested orientation.
    longMm = currentLongMm;
    shortMm = currentShortMm;
  } else {
    // Expanding from a square canvas into a non-square aspect within schema bounds.
    shortMm = clampInt(currentShortMm, minShortMm, maxShortMm);
    longMm = clampInt(shortMm * targetRatio, minLongMm, maxLongMm);
    if (longMm <= shortMm) {
      longMm = maxLongMm;
      shortMm = clampInt(longMm / targetRatio, minShortMm, maxShortMm);
    }
  }

  longMm = clampInt(longMm, minLongMm, maxLongMm);
  shortMm = clampInt(shortMm, minShortMm, maxShortMm);

  // Guarantee longMm > shortMm even after asymmetric min/max clamping.
  if (longMm <= shortMm && maxLongMm > minShortMm) {
    shortMm = clampInt(
      Math.min(longMm - 1, Math.round(longMm / targetRatio)),
      minShortMm,
      maxShortMm,
    );
    if (longMm <= shortMm) {
      longMm = clampInt(shortMm + 1, minLongMm, maxLongMm);
    }
  }

  return { longMm, shortMm };
}

/**
 * Computes valid physical trim dimensions `(widthMm, heightMm)` when switching
 * between Square, Portrait, and Landscape within the product's parameter limits.
 */
export function resolveDimensionsForOrientation(options: {
  currentWidthMm: number;
  currentHeightMm: number;
  nextOrientation: Orientation;
  schema: ProductParameterSchema;
}): { widthMm: number; heightMm: number; orientation: Orientation } {
  const { currentWidthMm, currentHeightMm, nextOrientation, schema } = options;

  if (nextOrientation === "square") {
    const minSquare = Math.max(schema.minWidthMm, schema.minHeightMm);
    const maxSquare = Math.min(schema.maxWidthMm, schema.maxHeightMm);
    if (minSquare <= maxSquare) {
      const candidate =
        Math.abs(currentWidthMm - currentHeightMm) < 0.01
          ? currentWidthMm
          : (currentWidthMm + currentHeightMm) / 2;
      const side = clampInt(candidate, minSquare, maxSquare);
      return { widthMm: side, heightMm: side, orientation: "square" };
    }
    const widthMm = clampInt(currentWidthMm, schema.minWidthMm, schema.maxWidthMm);
    const heightMm = clampInt(currentHeightMm, schema.minHeightMm, schema.maxHeightMm);
    return {
      widthMm,
      heightMm,
      orientation: resolveOrientationFromDimensions(
        widthMm,
        heightMm,
        schema.allowedOrientations,
        nextOrientation,
      ),
    };
  }

  const isPortrait = nextOrientation === "portrait";
  const rect = resolveRectangularDimensions({
    currentLongMm: isPortrait ? currentHeightMm : currentWidthMm,
    currentShortMm: isPortrait ? currentWidthMm : currentHeightMm,
    minLongMm: isPortrait ? schema.minHeightMm : schema.minWidthMm,
    maxLongMm: isPortrait ? schema.maxHeightMm : schema.maxWidthMm,
    minShortMm: isPortrait ? schema.minWidthMm : schema.minHeightMm,
    maxShortMm: isPortrait ? schema.maxWidthMm : schema.maxHeightMm,
    defaultLongMm: isPortrait ? schema.defaultHeightMm : schema.defaultWidthMm,
    defaultShortMm: isPortrait ? schema.defaultWidthMm : schema.defaultHeightMm,
  });

  const widthMm = isPortrait ? rect.shortMm : rect.longMm;
  const heightMm = isPortrait ? rect.longMm : rect.shortMm;

  return {
    widthMm,
    heightMm,
    orientation: resolveOrientationFromDimensions(
      widthMm,
      heightMm,
      schema.allowedOrientations,
      nextOrientation,
    ),
  };
}
