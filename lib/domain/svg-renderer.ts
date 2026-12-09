import { clampElementToPrintArea, resolveTextSvgMetrics } from "@/lib/domain/fitting";
import {
  buildBackgroundPatternMarkup,
  buildDeterministicSvgScopeId,
  buildElementSvgTransform,
  findDesignElementPreset,
  gradientCoordsForAngle,
  normalizeHexColor,
  resolveSvgFontWeight,
} from "@/lib/domain/designer-elements";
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
  const bg = doc.background;
  const scopeId = buildDeterministicSvgScopeId(
    `${doc.widthMm}x${doc.heightMm}:${doc.backgroundColorHex}:${bg?.fillType ?? "solid"}:${bg?.pattern ?? "none"}:${doc.elements.map((e) => e.id).join(",")}`,
  );
  const defsParts: string[] = [];

  // In upload mode the customer's finished artwork replaces the template entirely,
  // and the print engine prints only that file — so template layers are not drawn,
  // keeping the preview identical to what is printed (PRD §06).
  const isUploadMode = doc.mode === "upload" && Boolean(doc.uploadedArtwork);

  const elementsMarkup = (isUploadMode ? [] : doc.elements)
    .filter((rawEl) => rawEl.visible !== false)
    .map((rawEl, idx) => {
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
      const transform = buildElementSvgTransform({
        rotationDeg: el.rotationDeg,
        cx,
        cy,
        flipX: el.kind === "logo" ? el.flipX : false,
        flipY: el.kind === "logo" ? el.flipY : false,
      });
      if (transform) {
        attrs.push(`transform="${transform}"`);
      }
      if (opacity < 0.999) {
        attrs.push(`opacity="${opacity.toFixed(2)}"`);
      }
      if (el.shadowEnabled) {
        const filterId = `${scopeId}_sh_${idx}`;
        const shDx = Math.max(-6, Math.min(6, el.shadowOffsetXMm ?? 0.9));
        const shDy = Math.max(-6, Math.min(6, el.shadowOffsetYMm ?? 0.9));
        const shBlur = Math.max(0, Math.min(5, el.shadowBlurMm ?? 0.8));
        const shColor = normalizeHexColor(el.shadowColorHex ?? "#0F172A") ?? "#0F172A";
        const shOpacity = Math.max(0.05, Math.min(1, el.shadowOpacity ?? 0.35));
        defsParts.push(
          `<filter id="${filterId}" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="${shDx.toFixed(2)}" dy="${shDy.toFixed(2)}" stdDeviation="${shBlur.toFixed(2)}" flood-color="${shColor}" flood-opacity="${shOpacity.toFixed(2)}" /></filter>`,
        );
        attrs.push(`filter="url(#${filterId})"`);
      }
      const groupAttrs = attrs.length > 0 ? ` ${attrs.join(" ")}` : "";

      if (el.kind === "shape") {
        const fill = escapeXml(el.fillColorHex ?? "#F1F5F9");
        const stroke = escapeXml(el.strokeColorHex ?? "#0F172A");
        const strokeWidth =
          el.strokeWidthMm !== undefined
            ? Math.max(0, Math.min(10, el.strokeWidthMm))
            : 0.6;
        const resolvedStroke = strokeWidth > 0 ? stroke : "none";

        if (el.shapeType === "line") {
          const lineStrokeWidth = Math.max(0.2, Math.min(10, el.strokeWidthMm ?? 0.8));
          const midY = offsetY + el.heightMm / 2;
          return `<g${groupAttrs}><line x1="${offsetX.toFixed(2)}" y1="${midY.toFixed(
            2,
          )}" x2="${(offsetX + el.widthMm).toFixed(2)}" y2="${midY.toFixed(
            2,
          )}" stroke="${stroke}" stroke-width="${lineStrokeWidth.toFixed(
            2,
          )}" stroke-linecap="round" /></g>`;
        }

        if (el.shapeType === "circle") {
          return `<g${groupAttrs}><ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(
            2,
          )}" rx="${(el.widthMm / 2).toFixed(2)}" ry="${(el.heightMm / 2).toFixed(
            2,
          )}" fill="${fill}" stroke="${resolvedStroke}" stroke-width="${strokeWidth.toFixed(
            2,
          )}" /></g>`;
        }

        if (el.shapeType === "rect" || !el.shapeType) {
          const rx = Math.max(
            0,
            Math.min(el.widthMm / 2, el.heightMm / 2, el.cornerRadiusMm ?? 0),
          );
          return `<g${groupAttrs}><rect x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(
            2,
          )}" width="${el.widthMm.toFixed(2)}" height="${el.heightMm.toFixed(
            2,
          )}"${rx > 0 ? ` rx="${rx.toFixed(2)}"` : ""} fill="${fill}" stroke="${resolvedStroke}" stroke-width="${strokeWidth.toFixed(
            2,
          )}" /></g>`;
        }

        const preset = findDesignElementPreset(el.shapeType);
        if (preset) {
          const minDim = Math.max(1, Math.min(el.widthMm, el.heightMm));
          const scaledStroke = (strokeWidth * 100) / minDim;
          const detailStroke = Math.max(3.5, scaledStroke * 1.4);
          const scaleX = el.widthMm / 100;
          const scaleY = el.heightMm / 100;
          const pathMarkup = preset.paths
            .map((p) => {
              if (p.variant === "detail-stroke") {
                return `<path d="${p.d}" fill="none" stroke="${
                  el.shapeType === "check-badge" ? "#FFFFFF" : stroke
                }" stroke-width="${detailStroke.toFixed(
                  2,
                )}" stroke-linecap="round" stroke-linejoin="round" />`;
              }
              return `<path d="${p.d}" fill="${fill}" stroke="${resolvedStroke}" stroke-width="${scaledStroke.toFixed(
                2,
              )}" stroke-linejoin="round" />`;
            })
            .join("");

          return `<g${groupAttrs}><g transform="translate(${offsetX.toFixed(
            2,
          )} ${offsetY.toFixed(2)}) scale(${scaleX.toFixed(4)} ${scaleY.toFixed(
            4,
          )})">${pathMarkup}</g></g>`;
        }
      }

      if (el.kind === "logo") {
        if (!isSafeImageDataUrl(el.logoDataUrl)) {
          return "";
        }
        const borderWidth = Math.max(0, Math.min(10, el.borderWidthMm ?? 0));
        const borderMarkup =
          borderWidth > 0
            ? `<rect x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(
                2,
              )}" width="${el.widthMm.toFixed(2)}" height="${el.heightMm.toFixed(
                2,
              )}" fill="none" stroke="${escapeXml(
                el.borderColorHex ?? "#0F172A",
              )}" stroke-width="${borderWidth.toFixed(2)}" />`
            : "";

        return `<g${groupAttrs}><image href="${escapeXml(
          el.logoDataUrl,
        )}" x="${offsetX.toFixed(2)}" y="${offsetY.toFixed(2)}" width="${el.widthMm.toFixed(
          2,
        )}" height="${el.heightMm.toFixed(2)}" preserveAspectRatio="${
          el.lockAspectRatio === false ? "none" : "xMidYMid meet"
        }" />${borderMarkup}</g>`;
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

      const { fitted, fontSizeMm, lineStepMm, startY, anchor, anchorX } =
        resolveTextSvgMetrics({
          element: el,
          displayText: rawText,
          offsetX,
          offsetY,
        });

      const tspans = fitted.lines
        .map((line, lineIdx) => {
          const lineY = startY + lineIdx * lineStepMm;
          return `<tspan x="${anchorX.toFixed(2)}" y="${lineY.toFixed(2)}">${escapeXml(
            line,
          )}</tspan>`;
        })
        .join("");

      const textStrokeW = Math.max(0, Math.min(4, el.textStrokeWidthMm ?? 0));
      const strokeAttrs =
        textStrokeW > 0
          ? ` stroke="${escapeXml(
              el.textStrokeColorHex ?? "#FFFFFF",
            )}" stroke-width="${textStrokeW.toFixed(
              2,
            )}" stroke-linejoin="round" paint-order="stroke"`
          : "";

      return `<g${groupAttrs}><text font-family="${resolveSvgFontFamily(
        el.fontFamily,
      )}" font-size="${fontSizeMm.toFixed(2)}" font-weight="${resolveSvgFontWeight(
        el.fontWeight,
      )}" letter-spacing="${fitted.letterSpacingEm}em" fill="${escapeXml(
        el.colorHex ?? "#18181B",
      )}"${strokeAttrs} text-anchor="${anchor}">${tspans}</text></g>`;
    })
    .join("");

  const bgOpacity =
    typeof bg?.opacity === "number" ? Math.max(0, Math.min(1, bg.opacity)) : 1;
  const useGradient =
    bg?.fillType === "gradient" &&
    Boolean(normalizeHexColor(bg.gradientFromHex ?? "")) &&
    Boolean(normalizeHexColor(bg.gradientToHex ?? ""));

  let bgFill = escapeXml(doc.backgroundColorHex || "#FFFFFF");
  if (useGradient && bg) {
    const gradId = `${scopeId}_bg_grad`;
    const coords = gradientCoordsForAngle(bg.gradientAngleDeg ?? 135);
    const fromHex = normalizeHexColor(bg.gradientFromHex ?? "")!;
    const toHex = normalizeHexColor(bg.gradientToHex ?? "")!;
    defsParts.push(
      `<linearGradient id="${gradId}" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}"><stop offset="0%" stop-color="${fromHex}"/><stop offset="100%" stop-color="${toHex}"/></linearGradient>`,
    );
    bgFill = `url(#${gradId})`;
  }

  const patternSpec =
    bg?.pattern && bg.pattern !== "none"
      ? buildBackgroundPatternMarkup(
          bg.pattern,
          bg.patternColorHex ?? "#0F172A",
          bg.patternOpacity ?? 0.14,
        )
      : null;

  if (patternSpec) {
    const patId = `${scopeId}_bg_pat`;
    defsParts.push(
      `<pattern id="${patId}" width="${patternSpec.size}" height="${patternSpec.size}" patternUnits="userSpaceOnUse">${patternSpec.markup}</pattern>`,
    );
  }

  const hasSafeBgImage = isSafeImageDataUrl(bg?.imageDataUrl);
  const needsCompositeBg =
    bgOpacity < 0.999 || useGradient || hasSafeBgImage || Boolean(patternSpec);

  const backgroundMarkup = (() => {
    if (!needsCompositeBg) {
      return `<rect x="0" y="0" width="${totalWidth.toFixed(
        2,
      )}" height="${totalHeight.toFixed(2)}" fill="${bgFill}" />`;
    }

    const imgTag =
      hasSafeBgImage && bg?.imageDataUrl
        ? `<image href="${escapeXml(
            bg.imageDataUrl,
          )}" x="0" y="0" width="${totalWidth.toFixed(
            2,
          )}" height="${totalHeight.toFixed(2)}" preserveAspectRatio="xMidYMid slice" />`
        : "";
    const patTag = patternSpec
      ? `<rect x="0" y="0" width="${totalWidth.toFixed(
          2,
        )}" height="${totalHeight.toFixed(2)}" fill="url(#${scopeId}_bg_pat)" />`
      : "";
    const groupOpacityAttr =
      bgOpacity < 0.999 ? ` opacity="${bgOpacity.toFixed(2)}"` : "";

    return `<rect x="0" y="0" width="${totalWidth.toFixed(
      2,
    )}" height="${totalHeight.toFixed(2)}" fill="#FFFFFF" /><g${groupOpacityAttr}><rect x="0" y="0" width="${totalWidth.toFixed(
      2,
    )}" height="${totalHeight.toFixed(2)}" fill="${bgFill}" />${imgTag}${patTag}</g>`;
  })();

  const defsMarkup = defsParts.length > 0 ? `<defs>${defsParts.join("")}</defs>` : "";

  const uploadBannerMarkup = (() => {
    if (!isUploadMode || !doc.uploadedArtwork) return "";
    const area = doc.printAreaBounds;
    const boxX = bleed + area.xMm + area.widthMm * 0.06;
    const boxY = bleed + area.yMm + area.heightMm * 0.18;
    const boxW = area.widthMm * 0.88;
    const boxH = area.heightMm * 0.64;
    const centreX = bleed + area.xMm + area.widthMm / 2;
    const centreY = bleed + area.yMm + area.heightMm / 2;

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
    ${defsMarkup}
    ${backgroundMarkup}
    ${elementsMarkup}
    ${uploadBannerMarkup}
    ${guidesMarkup}
  </svg>`;
}
