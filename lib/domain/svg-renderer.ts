import { clampElementToPrintArea, fitTextToBox } from "@/lib/domain/fitting";
import { isSafeImageDataUrl } from "@/lib/security/svg-safety";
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

  // In upload mode the customer's finished artwork replaces the template entirely,
  // and the print engine prints only that file — so template layers are not drawn,
  // keeping the preview identical to what is printed (PRD §06).
  const isUploadMode = doc.mode === "upload" && Boolean(doc.uploadedArtwork);

  const elementsMarkup = (isUploadMode ? [] : doc.elements)
    .filter((rawEl) => rawEl.visible !== false)
    .map((rawEl) => {
      const el = clampElementToPrintArea(rawEl, doc.printAreaBounds);
      const offsetX = el.xMm + bleed;
      const offsetY = el.yMm + bleed;
      const cx = offsetX + el.widthMm / 2;
      const cy = offsetY + el.heightMm / 2;
      const opacity =
        typeof el.opacity === "number"
          ? Math.max(0, Math.min(1, el.opacity))
          : 1;
      const attrs: string[] = [];
      if (el.rotationDeg !== 0) {
        attrs.push(`transform="rotate(${el.rotationDeg} ${cx.toFixed(2)} ${cy.toFixed(2)})"`);
      }
      if (opacity < 0.999) {
        attrs.push(`opacity="${opacity.toFixed(2)}"`);
      }
      const groupAttrs = attrs.length > 0 ? ` ${attrs.join(" ")}` : "";

      if (el.kind === "shape") {
        const fill = escapeXml(el.fillColorHex ?? "#F1F5F9");
        const stroke = escapeXml(el.strokeColorHex ?? "#0F172A");
        const strokeWidth = Math.max(0.1, Math.min(10, el.strokeWidthMm ?? 0.6));

        if (el.shapeType === "line") {
          const midY = offsetY + el.heightMm / 2;
          return `<g${groupAttrs}><line x1="${offsetX.toFixed(2)}" y1="${midY.toFixed(
            2,
          )}" x2="${(offsetX + el.widthMm).toFixed(2)}" y2="${midY.toFixed(
            2,
          )}" stroke="${stroke}" stroke-width="${strokeWidth.toFixed(
            2,
          )}" stroke-linecap="round" /></g>`;
        }

        if (el.shapeType === "circle") {
          return `<g${groupAttrs}><ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(
            2,
          )}" rx="${(el.widthMm / 2).toFixed(2)}" ry="${(el.heightMm / 2).toFixed(
            2,
          )}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth.toFixed(
            2,
          )}" /></g>`;
        }

        const rx = Math.max(0, Math.min(el.widthMm / 2, el.heightMm / 2, el.cornerRadiusMm ?? 0));
        return `<g${groupAttrs}><rect x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(
          2,
        )}" width="${el.widthMm.toFixed(2)}" height="${el.heightMm.toFixed(
          2,
        )}"${rx > 0 ? ` rx="${rx.toFixed(2)}"` : ""} fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth.toFixed(
          2,
        )}" /></g>`;
      }

      if (el.kind === "logo") {
        if (!isSafeImageDataUrl(el.logoDataUrl)) {
          return "";
        }
        return `<g${groupAttrs}><image href="${escapeXml(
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

      return `<g${groupAttrs}><text font-family="${resolveSvgFontFamily(
        el.fontFamily,
      )}" font-size="${fontSizeMm.toFixed(2)}" font-weight="${
        el.fontWeight === "bold" ? "700" : "400"
      }" letter-spacing="${fitted.letterSpacingEm}em" fill="${escapeXml(
        el.colorHex ?? "#18181B",
      )}" text-anchor="${anchor}">${tspans}</text></g>`;
    })
    .join("");

  const uploadBannerMarkup = (() => {
    if (!isUploadMode || !doc.uploadedArtwork) return "";
    const area = doc.printAreaBounds;
    const boxX = bleed + area.xMm + area.widthMm * 0.06;
    const boxY = bleed + area.yMm + area.heightMm * 0.18;
    const boxW = area.widthMm * 0.88;
    const boxH = area.heightMm * 0.64;
    const centreX = bleed + area.xMm + area.widthMm / 2;
    const centreY = bleed + area.yMm + area.heightMm / 2;

    // Middle-truncate long file names and size text so it always fits the box.
    const rawName = doc.uploadedArtwork.fileName;
    const fileName =
      rawName.length > 26 ? `${rawName.slice(0, 14)}…${rawName.slice(-9)}` : rawName;
    const specLine = `${doc.uploadedArtwork.fileFormat.toUpperCase()} · ${doc.widthMm}×${doc.heightMm}MM · ${doc.dpi} DPI`;
    const fitFont = (text: string, max: number) =>
      Math.max(1.2, Math.min(max, (boxW * 0.82) / (Math.max(1, text.length) * 0.62), boxH / 4));
    const labelSize = fitFont("FINISHED ARTWORK", 4.2);
    const nameSize = fitFont(fileName, 4);
    const specSize = fitFont(specLine, 3.2);
    const gap = Math.max(labelSize, nameSize, specSize) * 1.25;

    return `<g>
          <rect x="${boxX.toFixed(2)}" y="${boxY.toFixed(2)}" width="${boxW.toFixed(2)}" height="${boxH.toFixed(
            2,
          )}" rx="2" fill="#18181B" fill-opacity="0.04" stroke="#18181B" stroke-width="0.4" stroke-dasharray="2 1.5"/>
          <text x="${centreX.toFixed(2)}" y="${(centreY - gap).toFixed(2)}" text-anchor="middle" font-family="monospace" font-size="${labelSize.toFixed(
            2,
          )}" font-weight="700" fill="#18181B">FINISHED ARTWORK</text>
          <text x="${centreX.toFixed(2)}" y="${centreY.toFixed(2)}" text-anchor="middle" font-family="monospace" font-size="${nameSize.toFixed(
            2,
          )}" fill="#18181B">${escapeXml(fileName)}</text>
          <text x="${centreX.toFixed(2)}" y="${(centreY + gap).toFixed(2)}" text-anchor="middle" font-family="monospace" font-size="${specSize.toFixed(
            2,
          )}" fill="#C84B1F">${escapeXml(specLine)}</text>
        </g>`;
  })();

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
