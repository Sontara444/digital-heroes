import { clampElementToPrintArea, fitTextToBox } from "@/lib/domain/fitting";
import { findDesignElementPreset } from "@/lib/domain/designer-elements";
import type { CanvasElement, PrintAreaBounds } from "@/types/domain";

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export type CanvasAlignment =
  | "left"
  | "center-h"
  | "right"
  | "top"
  | "center-v"
  | "bottom"
  | "center";

export interface SnapGuide {
  axis: "x" | "y";
  positionMm: number;
}

const MIN_ELEMENT_MM = 4;

/** Generates a human-friendly fallback layer name when `layerName` is unset. */
export function getElementDisplayName(el: CanvasElement, index = 0): string {
  if (el.layerName && el.layerName.trim()) {
    return el.layerName.trim();
  }
  if (el.kind === "text") {
    const snippet = (el.text ?? "").trim();
    return snippet ? snippet.slice(0, 24) : `Text layer ${index + 1}`;
  }
  if (el.kind === "logo") {
    return `Image / Logo ${index + 1}`;
  }
  switch (el.shapeType) {
    case "circle":
      return `Circle ${index + 1}`;
    case "line":
      return `Line ${index + 1}`;
    default: {
      const preset = findDesignElementPreset(el.shapeType);
      return preset ? `${preset.label} ${index + 1}` : `Rectangle ${index + 1}`;
    }
  }
}

/**
 * Computes smart alignment snap guides and snapped coordinates during element drag,
 * always clamping the resulting element strictly inside `printAreaBounds`.
 */
export function computeSnapPosition(options: {
  candidateXMm: number;
  candidateYMm: number;
  element: CanvasElement;
  printAreaBounds: PrintAreaBounds;
  canvasWidthMm: number;
  canvasHeightMm: number;
  otherElements: CanvasElement[];
  snapToGrid?: boolean;
  gridSizeMm?: number;
  enableSmartGuides?: boolean;
  snapThresholdMm?: number;
}): { xMm: number; yMm: number; guides: SnapGuide[] } {
  const {
    candidateXMm,
    candidateYMm,
    element,
    printAreaBounds,
    canvasWidthMm,
    canvasHeightMm,
    otherElements,
    snapToGrid = false,
    gridSizeMm = 5,
    enableSmartGuides = true,
    snapThresholdMm = 1.6,
  } = options;

  let xMm = candidateXMm;
  let yMm = candidateYMm;

  if (snapToGrid && gridSizeMm > 0) {
    xMm = Math.round(xMm / gridSizeMm) * gridSizeMm;
    yMm = Math.round(yMm / gridSizeMm) * gridSizeMm;
  }

  const guides: SnapGuide[] = [];

  if (enableSmartGuides) {
    const xTargets: number[] = [
      canvasWidthMm / 2,
      printAreaBounds.xMm,
      printAreaBounds.xMm + printAreaBounds.widthMm / 2,
      printAreaBounds.xMm + printAreaBounds.widthMm,
    ];
    const yTargets: number[] = [
      canvasHeightMm / 2,
      printAreaBounds.yMm,
      printAreaBounds.yMm + printAreaBounds.heightMm / 2,
      printAreaBounds.yMm + printAreaBounds.heightMm,
    ];

    for (const other of otherElements) {
      if (other.id === element.id || other.visible === false) continue;
      xTargets.push(other.xMm, other.xMm + other.widthMm / 2, other.xMm + other.widthMm);
      yTargets.push(other.yMm, other.yMm + other.heightMm / 2, other.yMm + other.heightMm);
    }

    let bestXDelta = snapThresholdMm + 0.001;
    let snappedXGuide: number | null = null;
    for (const anchorOffset of [0, element.widthMm / 2, element.widthMm]) {
      for (const target of xTargets) {
        const delta = target - (xMm + anchorOffset);
        if (Math.abs(delta) < Math.abs(bestXDelta)) {
          bestXDelta = delta;
          snappedXGuide = target;
        }
      }
    }
    if (snappedXGuide !== null && Math.abs(bestXDelta) <= snapThresholdMm) {
      xMm += bestXDelta;
      guides.push({ axis: "x", positionMm: Number(snappedXGuide.toFixed(2)) });
    }

    let bestYDelta = snapThresholdMm + 0.001;
    let snappedYGuide: number | null = null;
    for (const anchorOffset of [0, element.heightMm / 2, element.heightMm]) {
      for (const target of yTargets) {
        const delta = target - (yMm + anchorOffset);
        if (Math.abs(delta) < Math.abs(bestYDelta)) {
          bestYDelta = delta;
          snappedYGuide = target;
        }
      }
    }
    if (snappedYGuide !== null && Math.abs(bestYDelta) <= snapThresholdMm) {
      yMm += bestYDelta;
      guides.push({ axis: "y", positionMm: Number(snappedYGuide.toFixed(2)) });
    }
  }

  const clamped = clampElementToPrintArea({ ...element, xMm, yMm }, printAreaBounds);
  return { xMm: clamped.xMm, yMm: clamped.yMm, guides };
}

/**
 * Converts client screen coordinates inside any rendered canvas bounding box
 * back into exact physical canvas millimeters (invariant across zoom and screen sizes).
 */
export function clientPointToCanvasMm(options: {
  clientX: number;
  clientY: number;
  rect: { left: number; top: number; width: number; height: number };
  canvasWidthMm: number;
  canvasHeightMm: number;
}): { xMm: number; yMm: number } {
  const { clientX, clientY, rect, canvasWidthMm, canvasHeightMm } = options;
  return {
    xMm: ((clientX - rect.left) / Math.max(1, rect.width)) * canvasWidthMm,
    yMm: ((clientY - rect.top) / Math.max(1, rect.height)) * canvasHeightMm,
  };
}

/**
 * Computes initial width and height in millimeters for a placed logo while
 * respecting its natural aspect ratio and fitting cleanly inside `bounds`.
 */
export function fitLogoDimensionsToBounds(options: {
  aspectRatio?: number;
  bounds: PrintAreaBounds;
}): { widthMm: number; heightMm: number } {
  const { bounds } = options;
  const ratio =
    options.aspectRatio && Number.isFinite(options.aspectRatio) && options.aspectRatio > 0
      ? options.aspectRatio
      : 1;

  const maxW = Math.min(48, Math.max(MIN_ELEMENT_MM, bounds.widthMm * 0.45));
  const maxH = Math.min(48, Math.max(MIN_ELEMENT_MM, bounds.heightMm * 0.45));

  let widthMm = maxW;
  let heightMm = widthMm / ratio;
  if (heightMm > maxH) {
    heightMm = maxH;
    widthMm = heightMm * ratio;
  }

  // Enforce printable minimum while scaling the paired axis cleanly within full print bounds
  if (widthMm < MIN_ELEMENT_MM && bounds.widthMm >= MIN_ELEMENT_MM) {
    widthMm = MIN_ELEMENT_MM;
    heightMm = Math.min(bounds.heightMm, Math.max(MIN_ELEMENT_MM, widthMm / ratio));
  }
  if (heightMm < MIN_ELEMENT_MM && bounds.heightMm >= MIN_ELEMENT_MM) {
    heightMm = MIN_ELEMENT_MM;
    widthMm = Math.min(bounds.widthMm, Math.max(MIN_ELEMENT_MM, heightMm * ratio));
  }

  return {
    widthMm: Number(widthMm.toFixed(2)),
    heightMm: Number(heightMm.toFixed(2)),
  };
}

/**
 * Resizes an element cleanly from any corner or edge handle in local rotated space
 * while keeping opposite corners anchored when aspect-locked and strictly inside `printAreaBounds`.
 */
export function resizeElementFromHandle(options: {
  startElement: CanvasElement;
  handle: ResizeHandle;
  deltaXMm: number;
  deltaYMm: number;
  printAreaBounds: PrintAreaBounds;
  preserveAspectRatio?: boolean;
}): CanvasElement {
  const {
    startElement,
    handle,
    deltaXMm,
    deltaYMm,
    printAreaBounds,
    preserveAspectRatio = false,
  } = options;

  const rad = (startElement.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // Project world delta onto element local axes
  const localDx = deltaXMm * cos + deltaYMm * sin;
  const localDy = -deltaXMm * sin + deltaYMm * cos;

  const signX = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const signY = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;

  let nextW = Math.max(MIN_ELEMENT_MM, startElement.widthMm + signX * localDx);
  let nextH = Math.max(MIN_ELEMENT_MM, startElement.heightMm + signY * localDy);

  if (preserveAspectRatio) {
    const ratio =
      startElement.naturalAspectRatio &&
      Number.isFinite(startElement.naturalAspectRatio) &&
      startElement.naturalAspectRatio > 0
        ? startElement.naturalAspectRatio
        : startElement.widthMm / Math.max(MIN_ELEMENT_MM, startElement.heightMm);

    const minW = Math.min(
      printAreaBounds.widthMm,
      ratio >= 1 ? MIN_ELEMENT_MM * ratio : MIN_ELEMENT_MM,
    );
    const minH = minW / ratio;

    // For axis-aligned elements, anchor opposite corner/edge directly against bounds
    let availW = printAreaBounds.widthMm;
    let availH = printAreaBounds.heightMm;
    if (Math.abs(startElement.rotationDeg % 360) < 0.01) {
      if (handle.includes("e")) {
        availW = Math.max(minW, printAreaBounds.xMm + printAreaBounds.widthMm - startElement.xMm);
      } else if (handle.includes("w")) {
        availW = Math.max(minW, startElement.xMm + startElement.widthMm - printAreaBounds.xMm);
      }
      if (handle.includes("s")) {
        availH = Math.max(minH, printAreaBounds.yMm + printAreaBounds.heightMm - startElement.yMm);
      } else if (handle.includes("n")) {
        availH = Math.max(minH, startElement.yMm + startElement.heightMm - printAreaBounds.yMm);
      }
    }

    const effectiveMaxW = Math.max(minW, Math.min(availW, availH * ratio));

    let rawW = nextW;
    if (handle === "n" || handle === "s") {
      rawW = nextH * ratio;
    } else if (handle === "e" || handle === "w") {
      rawW = nextW;
    } else {
      const wFromDx = startElement.widthMm + signX * localDx;
      const wFromDy = (startElement.heightMm + signY * localDy) * ratio;
      rawW = Math.abs(localDx) >= Math.abs(localDy * ratio) ? wFromDx : wFromDy;
    }

    nextW = Math.min(effectiveMaxW, Math.max(minW, rawW));
    nextH = nextW / ratio;
  } else {
    nextW = Math.min(nextW, printAreaBounds.widthMm);
    nextH = Math.min(nextH, printAreaBounds.heightMm);
  }

  // Compute local center shift from finalized dimensions so anchored edges never drift
  const localShiftX = (signX * (nextW - startElement.widthMm)) / 2;
  const localShiftY = (signY * (nextH - startElement.heightMm)) / 2;

  const startCx = startElement.xMm + startElement.widthMm / 2;
  const startCy = startElement.yMm + startElement.heightMm / 2;
  const worldShiftX = localShiftX * cos - localShiftY * sin;
  const worldShiftY = localShiftX * sin + localShiftY * cos;

  const nextX = startCx + worldShiftX - nextW / 2;
  const nextY = startCy + worldShiftY - nextH / 2;

  return clampElementToPrintArea(
    {
      ...startElement,
      xMm: nextX,
      yMm: nextY,
      widthMm: nextW,
      heightMm: nextH,
    },
    printAreaBounds,
  );
}

/** Resolves whether aspect ratio locking is active for an element (default on for logos). */
export function shouldMaintainAspectRatio(element: CanvasElement): boolean {
  return element.lockAspectRatio ?? element.kind === "logo";
}

/** Normalizes any numeric degree value cleanly into [-180, 180]. */
export function normalizeRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let normalized = Math.round(deg) % 360;
  if (normalized > 180) normalized -= 360;
  if (normalized < -180) normalized += 360;
  return normalized === -180 && deg > 0 ? 180 : normalized;
}

/** Computes a normalized [-180, 180] rotation angle from center to pointer coordinates. */
export function computeAngleDegFromCenter(
  centerX: number,
  centerY: number,
  pointerX: number,
  pointerY: number,
  snap15Deg = false,
): number {
  const angleRad = Math.atan2(pointerX - centerX, -(pointerY - centerY));
  let deg = Math.round((angleRad * 180) / Math.PI);
  if (snap15Deg) {
    deg = Math.round(deg / 15) * 15;
  }
  return normalizeRotationDeg(deg);
}

/** Aligns an element relative to the printable area bounds cleanly. */
export function alignElementInPrintArea(
  element: CanvasElement,
  bounds: PrintAreaBounds,
  alignment: CanvasAlignment,
): CanvasElement {
  let xMm = element.xMm;
  let yMm = element.yMm;
  switch (alignment) {
    case "left":
      xMm = bounds.xMm;
      break;
    case "center-h":
      xMm = bounds.xMm + (bounds.widthMm - element.widthMm) / 2;
      break;
    case "right":
      xMm = bounds.xMm + bounds.widthMm - element.widthMm;
      break;
    case "top":
      yMm = bounds.yMm;
      break;
    case "center-v":
      yMm = bounds.yMm + (bounds.heightMm - element.heightMm) / 2;
      break;
    case "bottom":
      yMm = bounds.yMm + bounds.heightMm - element.heightMm;
      break;
    case "center":
      xMm = bounds.xMm + (bounds.widthMm - element.widthMm) / 2;
      yMm = bounds.yMm + (bounds.heightMm - element.heightMm) / 2;
      break;
  }
  return clampElementToPrintArea({ ...element, xMm, yMm }, bounds);
}

/**
 * Updates element width or height cleanly while preserving aspect ratio (by default
 * for logos) and clamping strictly inside `bounds` without distorting proportions.
 */
export function resizeElementDimensionsWithAspect(options: {
  element: CanvasElement;
  nextWidthMm?: number;
  nextHeightMm?: number;
  bounds: PrintAreaBounds;
  maintainAspect: boolean;
}): CanvasElement {
  const { element, bounds, maintainAspect } = options;
  const ratio =
    element.naturalAspectRatio &&
    Number.isFinite(element.naturalAspectRatio) &&
    element.naturalAspectRatio > 0
      ? element.naturalAspectRatio
      : element.widthMm / Math.max(MIN_ELEMENT_MM, element.heightMm);

  let w = options.nextWidthMm ?? element.widthMm;
  let h = options.nextHeightMm ?? element.heightMm;

  if (maintainAspect) {
    const minW = Math.min(
      bounds.widthMm,
      ratio >= 1 ? MIN_ELEMENT_MM * ratio : MIN_ELEMENT_MM,
    );
    const maxW = Math.max(minW, Math.min(bounds.widthMm, bounds.heightMm * ratio));
    if (options.nextWidthMm !== undefined && options.nextHeightMm === undefined) {
      w = Math.min(maxW, Math.max(minW, options.nextWidthMm));
      h = w / ratio;
    } else if (options.nextHeightMm !== undefined && options.nextWidthMm === undefined) {
      const clampedH = Math.min(
        bounds.heightMm,
        Math.max(minW / ratio, options.nextHeightMm),
      );
      w = Math.min(maxW, Math.max(minW, clampedH * ratio));
      h = w / ratio;
    }
    return clampElementToPrintArea(
      {
        ...element,
        widthMm: w,
        heightMm: h,
      },
      bounds,
    );
  }

  const clamped = clampElementToPrintArea(
    {
      ...element,
      widthMm: w,
      heightMm: h,
    },
    bounds,
  );
  return {
    ...clamped,
    naturalAspectRatio: Number(
      (clamped.widthMm / Math.max(MIN_ELEMENT_MM, clamped.heightMm)).toFixed(4),
    ),
  };
}

/**
 * Proportionally adapts and clamps every canvas element into updated print-area
 * bounds (e.g. when flipping between Portrait, Landscape, and Square) while
 * keeping aspect-locked artwork proportional and text fitted inside the safe area.
 */
export function reflowElementsForPrintArea(options: {
  elements: CanvasElement[];
  prevBounds: PrintAreaBounds;
  nextBounds: PrintAreaBounds;
}): CanvasElement[] {
  const { elements, prevBounds, nextBounds } = options;
  if (elements.length === 0) return elements;

  if (
    prevBounds.widthMm === nextBounds.widthMm &&
    prevBounds.heightMm === nextBounds.heightMm &&
    prevBounds.xMm === nextBounds.xMm &&
    prevBounds.yMm === nextBounds.yMm
  ) {
    return elements.map((el) => clampElementToPrintArea(el, nextBounds));
  }

  const prevW = Math.max(1, prevBounds.widthMm);
  const prevH = Math.max(1, prevBounds.heightMm);
  const scaleX = nextBounds.widthMm / prevW;
  const scaleY = nextBounds.heightMm / prevH;
  const shortAxisScale =
    Math.min(nextBounds.widthMm, nextBounds.heightMm) / Math.max(1, Math.min(prevW, prevH));

  return elements.map((el) => {
    const relCx = (el.xMm + el.widthMm / 2 - prevBounds.xMm) / prevW;
    const relCy = (el.yMm + el.heightMm / 2 - prevBounds.yMm) / prevH;
    const centerX = nextBounds.xMm + relCx * nextBounds.widthMm;
    const centerY = nextBounds.yMm + relCy * nextBounds.heightMm;

    const keepUniformAspect =
      shouldMaintainAspectRatio(el) ||
      (el.kind === "shape" && el.shapeType === "circle");

    let nextW: number;
    let nextH: number;

    if (keepUniformAspect) {
      const ratio =
        el.naturalAspectRatio &&
        Number.isFinite(el.naturalAspectRatio) &&
        el.naturalAspectRatio > 0
          ? el.naturalAspectRatio
          : el.widthMm / Math.max(MIN_ELEMENT_MM, el.heightMm);

      nextW = Math.max(MIN_ELEMENT_MM, el.widthMm * shortAxisScale);
      nextH = Math.max(MIN_ELEMENT_MM, nextW / ratio);
      if (nextW > nextBounds.widthMm) {
        nextW = nextBounds.widthMm;
        nextH = Math.max(MIN_ELEMENT_MM, nextW / ratio);
      }
      if (nextH > nextBounds.heightMm) {
        nextH = nextBounds.heightMm;
        nextW = Math.max(MIN_ELEMENT_MM, nextH * ratio);
      }
    } else {
      nextW = Math.min(nextBounds.widthMm, Math.max(MIN_ELEMENT_MM, el.widthMm * scaleX));
      nextH = Math.min(nextBounds.heightMm, Math.max(MIN_ELEMENT_MM, el.heightMm * scaleY));
    }

    let nextElement: CanvasElement = {
      ...el,
      widthMm: Number(nextW.toFixed(2)),
      heightMm: Number(nextH.toFixed(2)),
      xMm: centerX - nextW / 2,
      yMm: centerY - nextH / 2,
    };

    if (nextElement.kind === "text") {
      const fitted = fitTextToBox({
        text: nextElement.text ?? "",
        boxWidthMm: nextElement.widthMm,
        boxHeightMm: nextElement.heightMm,
        fontFamily: nextElement.fontFamily,
        minFontSizePt: nextElement.minFontSizePt,
        maxFontSizePt: nextElement.maxFontSizePt ?? nextElement.fontSizePt,
        preferredFontSizePt: nextElement.maxFontSizePt ?? nextElement.fontSizePt,
        shrinkToFit: nextElement.shrinkToFit ?? true,
        minTrackingEm: nextElement.minTrackingEm,
        maxTrackingEm: nextElement.maxTrackingEm,
      });
      nextElement = {
        ...nextElement,
        fontSizePt: fitted.fontSizePt,
      };
    }

    return clampElementToPrintArea(nextElement, nextBounds);
  });
}

export type DistributionAxis = "horizontal" | "vertical";

/**
 * Distributes 3+ unlocked selected elements evenly between the outermost pair
 * along `axis` while keeping every element strictly inside `bounds`.
 */
export function distributeElementsEvenly(options: {
  elements: CanvasElement[];
  selectedIds: string[];
  axis: DistributionAxis;
  bounds: PrintAreaBounds;
}): CanvasElement[] {
  const { elements, selectedIds, axis, bounds } = options;
  const targets = elements.filter((el) => selectedIds.includes(el.id) && !el.locked);
  if (targets.length < 3) {
    return elements;
  }

  const sorted = [...targets].sort((a, b) =>
    axis === "horizontal" ? a.xMm - b.xMm : a.yMm - b.yMm,
  );

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const spanStart = axis === "horizontal" ? first.xMm : first.yMm;
  const spanEnd =
    axis === "horizontal" ? last.xMm + last.widthMm : last.yMm + last.heightMm;
  const totalOccupied = sorted.reduce(
    (sum, item) => sum + (axis === "horizontal" ? item.widthMm : item.heightMm),
    0,
  );
  const gap = (spanEnd - spanStart - totalOccupied) / (sorted.length - 1);

  const updatedPositions = new Map<string, CanvasElement>();
  let cursor = spanStart;
  for (const item of sorted) {
    const placed =
      axis === "horizontal"
        ? clampElementToPrintArea({ ...item, xMm: cursor }, bounds)
        : clampElementToPrintArea({ ...item, yMm: cursor }, bounds);
    updatedPositions.set(item.id, placed);
    cursor += (axis === "horizontal" ? item.widthMm : item.heightMm) + gap;
  }

  return elements.map((el) => updatedPositions.get(el.id) ?? el);
}
