import { clampElementToPrintArea, fitTextToBox } from "@/lib/domain/fitting";
import type { CanvasElement, DesignDocumentState } from "@/types/domain";

function escapeXml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function resolveSvgFontFamily(family?: CanvasElement["fontFamily"]): string {
  switch (family) {
    case "mono":
      return "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    case "display":
      return "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    default:
      return "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  }
}

export interface SvgRenderOptions {
  includeBleed?: boolean;
  showPrintGuides?: boolean;
  variableRow?: Record<string, string>;
  columnMapping?: Record<string, string>;
}

/**
 * Deterministic SVG Renderer (PRD §06, §07).
 * Produces exact physical-millimetre SVG shared identically by:
 *   1) Real-time browser proof preview ("what is approved matches what is printed")
 *   2) Versioned proof snapshots (v1, v2...)
 *   3) Server-side high-resolution PNG/PDF/CSV print engine
 */
export function renderDesignToSvg(
  doc: DesignDocumentState,
  options: SvgRenderOptions = {},
): string {
  const bleed = options.includeBleed ? doc.bleedMm : 0;
  const totalWidth = doc.widthMm + bleed * 2;
  const totalHeight = doc.heightMm + bleed * 2;

  const elementsMarkup = doc.elements
    .map((rawEl) => {
      const el = clampElementToPrintArea(rawEl, doc.printAreaBounds);
      const offsetX = el.xMm + bleed;
      const offsetY = el.yMm + bleed;
      const cx = offsetX + el.widthMm / 2;
      const cy = offsetY + el.heightMm / 2;
      const transform =
        el.rotationDeg !== 0
          ? ` transform="rotate(${el.rotationDeg} ${cx.toFixed(2)} ${cy.toFixed(2)})"`
          : "";

      if (el.kind === "logo" && el.logoDataUrl) {
        return `<g${transform}><image href="${escapeXml(
          el.logoDataUrl,
        )}" x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(2)}" width="${el.widthMm.toFixed(
          2,
        )}" height="${el.heightMm.toFixed(2)}" preserveAspectRatio="xMidYMid meet" /></g>`;
      }

      // Apply CSV variable replacement if row & mapping are supplied
      let rawText = el.text ?? "";
      if (
        options.variableRow &&
        el.placeholderKey &&
        options.columnMapping?.[el.placeholderKey]
      ) {
        const csvColumn = options.columnMapping[el.placeholderKey];
        const mappedVal = options.variableRow[csvColumn];
        if (mappedVal !== undefined && mappedVal !== "") {
          rawText = mappedVal;
        }
      }

      const fitted = fitTextToBox({
        text: rawText,
        boxWidthMm: el.widthMm,
        boxHeightMm: el.heightMm,
        fontFamily: el.fontFamily,
        minFontSizePt: el.minFontSizePt,
        maxFontSizePt: el.maxFontSizePt ?? el.fontSizePt,
        preferredFontSizePt: el.fontSizePt,
        shrinkToFit: el.shrinkToFit ?? true,
        minTrackingEm: el.minTrackingEm,
        maxTrackingEm: el.maxTrackingEm,
      });

      const fontSizeMm = fitted.fontSizePt * (25.4 / 72);
      const lineStepMm = fontSizeMm * 1.18;
      const totalTextHeight = fitted.lines.length * lineStepMm;
      const startY =
        offsetY + (el.heightMm - totalTextHeight) / 2 + fontSizeMm * 0.85;

      const anchor =
        el.align === "left"
          ? "start"
          : el.align === "right"
            ? "end"
            : "middle";
      const anchorX =
        el.align === "left"
          ? offsetX + 1
          : el.align === "right"
            ? offsetX + el.widthMm - 1
            : offsetX + el.widthMm / 2;

      const tspans = fitted.lines
        .map((line, idx) => {
          const lineY = startY + idx * lineStepMm;
          return `<tspan x="${anchorX.toFixed(2)}" y="${lineY.toFixed(2)}">${escapeXml(
            line,
          )}</tspan>`;
        })
        .join("");

      return `<g${transform}><text font-family="${resolveSvgFontFamily(
        el.fontFamily,
      )}" font-size="${fontSizeMm.toFixed(2)}" font-weight="${
        el.fontWeight === "bold" ? "700" : "400"
      }" letter-spacing="${fitted.letterSpacingEm}em" fill="${escapeXml(
        el.colorHex ?? "#18181B",
      )}" text-anchor="${anchor}">${tspans}</text></g>`;
    })
    .join("");

  const uploadBannerMarkup =
    doc.mode === "upload" && doc.uploadedArtwork
      ? `<g>
          <rect x="${(bleed + doc.printAreaBounds.xMm + 4).toFixed(2)}" y="${(
            bleed +
            doc.printAreaBounds.yMm +
            doc.printAreaBounds.heightMm / 2 -
            14
          ).toFixed(2)}" width="${Math.max(
            10,
            doc.printAreaBounds.widthMm - 8,
          ).toFixed(
            2,
          )}" height="28" rx="3" fill="#18181B" fill-opacity="0.06" stroke="#18181B" stroke-width="0.6" stroke-dasharray="2 1.5"/>
          <text x="${(totalWidth / 2).toFixed(2)}" y="${(totalHeight / 2 - 2).toFixed(
            2,
          )}" text-anchor="middle" font-family="monospace" font-size="4.2" font-weight="700" fill="#18181B">FINISHED ARTWORK: ${escapeXml(
            doc.uploadedArtwork.fileName,
          )}</text>
          <text x="${(totalWidth / 2).toFixed(2)}" y="${(totalHeight / 2 + 5).toFixed(
            2,
          )}" text-anchor="middle" font-family="monospace" font-size="3.2" fill="#C84B1F">${doc.uploadedArtwork.fileFormat.toUpperCase()} · ${doc.widthMm}×${doc.heightMm}MM · ${doc.dpi} DPI</text>
        </g>`
      : "";

  const guidesMarkup = options.showPrintGuides
    ? `
      <rect x="${bleed.toFixed(2)}" y="${bleed.toFixed(2)}" width="${doc.widthMm.toFixed(
        2,
      )}" height="${doc.heightMm.toFixed(
        2,
      )}" fill="none" stroke="#18181B" stroke-width="0.4" stroke-dasharray="2 1.5"/>
      <rect x="${(bleed + doc.printAreaBounds.xMm).toFixed(2)}" y="${(
        bleed + doc.printAreaBounds.yMm
      ).toFixed(2)}" width="${doc.printAreaBounds.widthMm.toFixed(
        2,
      )}" height="${doc.printAreaBounds.heightMm.toFixed(
        2,
      )}" fill="none" stroke="#C84B1F" stroke-width="0.5" stroke-dasharray="1.5 1"/>
    `
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth.toFixed(
    2,
  )} ${totalHeight.toFixed(2)}" width="${totalWidth.toFixed(
    2,
  )}mm" height="${totalHeight.toFixed(2)}mm">
    <rect x="0" y="0" width="${totalWidth.toFixed(2)}" height="${totalHeight.toFixed(
      2,
    )}" fill="${escapeXml(doc.backgroundColorHex || "#FFFFFF")}" />
    ${elementsMarkup}
    ${uploadBannerMarkup}
    ${guidesMarkup}
  </svg>`;
}
