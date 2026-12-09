"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Grid3X3,
  Loader2,
  Magnet,
  Maximize2,
  RotateCw,
  Ruler,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { clampElementToPrintArea, resolveTextSvgMetrics } from "@/lib/domain/fitting";
import {
  buildDeterministicSvgScopeId,
  findDesignElementPreset,
  gradientCoordsForAngle,
  normalizeHexColor,
  resolveSvgFontWeight,
} from "@/lib/domain/designer-elements";
import { isSafeImageDataUrl } from "@/lib/security/svg-safety";
import {
  clientPointToCanvasMm,
  computeAngleDegFromCenter,
  computeSnapPosition,
  resizeElementFromHandle,
  shouldMaintainAspectRatio,
  type ResizeHandle,
  type SnapGuide,
} from "@/lib/domain/designer-geometry";
import type { BackgroundSettings, CanvasElement, PrintAreaBounds } from "@/types/domain";

interface DesignerCanvasProps {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  printAreaBounds: PrintAreaBounds;
  backgroundColorHex: string;
  background?: BackgroundSettings;
  mode: "designer" | "upload";
  uploadedArtwork?: {
    fileName: string;
    fileFormat: "pdf" | "svg" | "ai" | "png";
    fileSizeBytes: number;
  };
  elements: CanvasElement[];
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onStartTransform: () => void;
  onUpdateElementsTransient: (
    updater: (prev: CanvasElement[]) => CanvasElement[],
  ) => void;
  onUpdateElementCommit: (id: string, patch: Partial<CanvasElement>) => void;
  onEndTransform: () => void;
  onDropSidebarPayload: (
    payloadJson: string,
    xMm: number,
    yMm: number,
  ) => void;
  onDropImageFile: (file: File, xMm: number, yMm: number) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onBringForward: (id: string) => void;
  onSendBackward: (id: string) => void;
  showPreview: boolean;
  previewSvgMarkup: string;
  activeVariableRow?: Record<string, string>;
  columnMapping: Record<string, string>;
  csvRowIndex: number;
  csvRowTotal: number;
  onStepCsvRow: (delta: number) => void;
  busyAction: string | null;
}

type InteractionState =
  | {
      type: "move";
      startXMm: number;
      startYMm: number;
      initialPositions: Record<string, { xMm: number; yMm: number }>;
      initialElements: Record<string, CanvasElement>;
    }
  | {
      type: "resize";
      id: string;
      handle: ResizeHandle;
      startXMm: number;
      startYMm: number;
      startElement: CanvasElement;
    }
  | {
      type: "rotate";
      id: string;
      centerXMm: number;
      centerYMm: number;
    }
  | {
      type: "marquee";
      startXMm: number;
      startYMm: number;
      currentXMm: number;
      currentYMm: number;
    };

const RESIZE_HANDLES: Array<{
  id: ResizeHandle;
  fx: number;
  fy: number;
  cursor: string;
}> = [
  { id: "nw", fx: 0, fy: 0, cursor: "nwse-resize" },
  { id: "n", fx: 0.5, fy: 0, cursor: "ns-resize" },
  { id: "ne", fx: 1, fy: 0, cursor: "nesw-resize" },
  { id: "e", fx: 1, fy: 0.5, cursor: "ew-resize" },
  { id: "se", fx: 1, fy: 1, cursor: "nwse-resize" },
  { id: "s", fx: 0.5, fy: 1, cursor: "ns-resize" },
  { id: "sw", fx: 0, fy: 1, cursor: "nesw-resize" },
  { id: "w", fx: 0, fy: 0.5, cursor: "ew-resize" },
];

export function DesignerCanvas({
  widthMm,
  heightMm,
  bleedMm,
  printAreaBounds,
  backgroundColorHex,
  background,
  mode,
  uploadedArtwork,
  elements,
  selectedIds,
  onSelectIds,
  onStartTransform,
  onUpdateElementsTransient,
  onUpdateElementCommit,
  onEndTransform,
  onDropSidebarPayload,
  onDropImageFile,
  onDuplicateSelected,
  onDeleteSelected,
  onBringForward,
  onSendBackward,
  showPreview,
  previewSvgMarkup,
  activeVariableRow,
  columnMapping,
  csvRowIndex,
  csvRowTotal,
  onStepCsvRow,
  busyAction,
}: DesignerCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const interactionRef = useRef<InteractionState | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 640, height: 500 });
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [smartSnap, setSmartSnap] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marqueeBox, setMarqueeBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [liveAngleReadout, setLiveAngleReadout] = useState<number | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextValue, setEditingTextValue] = useState("");
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setViewportSize({
        width: Math.max(280, entry.contentRect.width),
        height: Math.max(320, entry.contentRect.height),
      });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const basePxPerMm = useMemo(() => {
    const availW = Math.max(220, viewportSize.width - 72);
    const availH = Math.max(240, viewportSize.height - 84);
    const totalW = Math.max(10, widthMm + bleedMm * 2);
    const totalH = Math.max(10, heightMm + bleedMm * 2);
    return Math.max(1.2, Math.min(availW / totalW, availH / totalH));
  }, [viewportSize, widthMm, heightMm, bleedMm]);

  const effectivePxPerMm = basePxPerMm * zoom;
  const artboardWidthPx = Math.round(widthMm * effectivePxPerMm);
  const artboardHeightPx = Math.round(heightMm * effectivePxPerMm);
  const bleedPx = Math.round(bleedMm * effectivePxPerMm);

  // Constant-screen-pixel handle sizes cleanly converted back to SVG mm units
  const handleMm = 9.5 / Math.max(0.4, effectivePxPerMm);
  const strokeUnitMm = 1 / Math.max(0.4, effectivePxPerMm);
  const rotateStemMm = 20 / Math.max(0.4, effectivePxPerMm);

  function captureCanvasPointer(pointerId: number) {
    activePointerIdRef.current = pointerId;
    try {
      svgRef.current?.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic PointerEvent environments without pointer capture support
    }
  }

  function releaseCanvasPointer() {
    const pointerId = activePointerIdRef.current;
    activePointerIdRef.current = null;
    if (pointerId !== null) {
      try {
        if (svgRef.current?.hasPointerCapture?.(pointerId)) {
          svgRef.current.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors when element unmounts or synthetic event ends
      }
    }
  }

  function clientToMm(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { xMm: widthMm / 2, yMm: heightMm / 2 };
    return clientPointToCanvasMm({
      clientX,
      clientY,
      rect: svg.getBoundingClientRect(),
      canvasWidthMm: widthMm,
      canvasHeightMm: heightMm,
    });
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const state = interactionRef.current;
    if (!state) return;
    const pt = clientToMm(e.clientX, e.clientY);

    if (state.type === "move") {
      const dxMm = pt.xMm - state.startXMm;
      const dyMm = pt.yMm - state.startYMm;
      const movingIds = Object.keys(state.initialPositions);

      if (movingIds.length === 1) {
        const id = movingIds[0];
        const target =
          state.initialElements[id] ?? elements.find((el) => el.id === id);
        const startPos = state.initialPositions[id];
        if (!target || !startPos) return;
        const snapped = computeSnapPosition({
          candidateXMm: startPos.xMm + dxMm,
          candidateYMm: startPos.yMm + dyMm,
          element: target,
          printAreaBounds,
          canvasWidthMm: widthMm,
          canvasHeightMm: heightMm,
          otherElements: elements,
          snapToGrid,
          gridSizeMm: 5,
          enableSmartGuides: smartSnap && !e.altKey,
        });
        setSnapGuides(snapped.guides);
        onUpdateElementsTransient((prev) =>
          prev.map((el) =>
            el.id === id ? { ...el, xMm: snapped.xMm, yMm: snapped.yMm } : el,
          ),
        );
      } else if (movingIds.length > 1) {
        setSnapGuides([]);
        onUpdateElementsTransient((prev) =>
          prev.map((el) => {
            const initPos = state.initialPositions[el.id];
            if (!initPos) return el;
            return clampElementToPrintArea(
              {
                ...el,
                xMm: initPos.xMm + dxMm,
                yMm: initPos.yMm + dyMm,
              },
              printAreaBounds,
            );
          }),
        );
      }
      return;
    }

    if (state.type === "resize") {
      const dxMm = pt.xMm - state.startXMm;
      const dyMm = pt.yMm - state.startYMm;
      const maintainAspect =
        e.shiftKey || shouldMaintainAspectRatio(state.startElement);
      const resized = resizeElementFromHandle({
        startElement: state.startElement,
        handle: state.handle,
        deltaXMm: dxMm,
        deltaYMm: dyMm,
        printAreaBounds,
        preserveAspectRatio: maintainAspect,
      });
      const updated = maintainAspect
        ? resized
        : {
            ...resized,
            naturalAspectRatio: Number(
              (resized.widthMm / Math.max(4, resized.heightMm)).toFixed(4),
            ),
          };
      onUpdateElementsTransient((prev) =>
        prev.map((el) => (el.id === state.id ? updated : el)),
      );
      return;
    }

    if (state.type === "rotate") {
      const angle = computeAngleDegFromCenter(
        state.centerXMm,
        state.centerYMm,
        pt.xMm,
        pt.yMm,
        e.shiftKey,
      );
      setLiveAngleReadout(angle);
      onUpdateElementsTransient((prev) =>
        prev.map((el) =>
          el.id === state.id ? { ...el, rotationDeg: angle } : el,
        ),
      );
      return;
    }

    if (state.type === "marquee") {
      state.currentXMm = pt.xMm;
      state.currentYMm = pt.yMm;
      const x = Math.min(state.startXMm, pt.xMm);
      const y = Math.min(state.startYMm, pt.yMm);
      const w = Math.abs(pt.xMm - state.startXMm);
      const h = Math.abs(pt.yMm - state.startYMm);
      setMarqueeBox({ x, y, w, h });
    }
  }

  function finishInteraction() {
    releaseCanvasPointer();
    const state = interactionRef.current;
    if (!state) return;

    if (state.type === "marquee") {
      const x1 = Math.min(state.startXMm, state.currentXMm);
      const y1 = Math.min(state.startYMm, state.currentYMm);
      const x2 = Math.max(state.startXMm, state.currentXMm);
      const y2 = Math.max(state.startYMm, state.currentYMm);
      if (x2 - x1 > 1.5 || y2 - y1 > 1.5) {
        const hitIds = elements
          .filter(
            (el) =>
              el.visible !== false &&
              !el.locked &&
              el.xMm <= x2 &&
              el.xMm + el.widthMm >= x1 &&
              el.yMm <= y2 &&
              el.yMm + el.heightMm >= y1,
          )
          .map((el) => el.id);
        onSelectIds(hitIds);
      }
      setMarqueeBox(null);
      interactionRef.current = null;
      return;
    }

    interactionRef.current = null;
    setSnapGuides([]);
    setLiveAngleReadout(null);
    onEndTransform();
  }

  function commitInlineText() {
    if (!editingTextId) return;
    onUpdateElementCommit(editingTextId, { text: editingTextValue });
    setEditingTextId(null);
  }

  const singleSelected =
    selectedIds.length === 1
      ? elements.find((el) => el.id === selectedIds[0]) ?? null
      : null;

  const activeHandleTarget =
    singleSelected &&
    singleSelected.visible !== false &&
    !singleSelected.locked &&
    mode === "designer" &&
    editingTextId !== singleSelected.id
      ? singleSelected
      : null;

  function handleRotatePointerDown(
    e: React.PointerEvent,
    el: CanvasElement,
    cx: number,
    cy: number,
  ) {
    e.stopPropagation();
    captureCanvasPointer(e.pointerId);
    onStartTransform();
    setLiveAngleReadout(el.rotationDeg);
    interactionRef.current = {
      type: "rotate",
      id: el.id,
      centerXMm: cx,
      centerYMm: cy,
    };
  }

  function handleResizePointerDown(
    e: React.PointerEvent,
    el: CanvasElement,
    handle: ResizeHandle,
  ) {
    e.stopPropagation();
    captureCanvasPointer(e.pointerId);
    const pt = clientToMm(e.clientX, e.clientY);
    onStartTransform();
    interactionRef.current = {
      type: "resize",
      id: el.id,
      handle,
      startXMm: pt.xMm,
      startYMm: pt.yMm,
      startElement: { ...el },
    };
  }

  const visibleResizeHandles =
    activeHandleTarget?.kind === "logo" &&
    shouldMaintainAspectRatio(activeHandleTarget)
      ? RESIZE_HANDLES.filter((h) => h.id.length === 2)
      : RESIZE_HANDLES;

  const editingElement = editingTextId
    ? elements.find((el) => el.id === editingTextId) ?? null
    : null;

  return (
    <section
      aria-label="Design canvas workspace"
      className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      {/* Workspace Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out"
              title="Zoom out"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Reset to Fit"
              className="px-2 font-mono text-[11px] font-semibold text-slate-800 tabular-nums hover:text-brand-600"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.8, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in"
              title="Zoom in"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Fit canvas to screen"
              className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-slate-600 hover:bg-white hover:text-slate-900"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !showGrid;
              setShowGrid(next);
              setSnapToGrid(next);
            }}
            aria-pressed={showGrid}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              showGrid
                ? "border-brand-400 bg-brand-50 text-brand-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Grid3X3 className="h-3 w-3" />
            <span className="hidden sm:inline">5mm Grid</span>
          </button>

          <button
            type="button"
            onClick={() => setSmartSnap((v) => !v)}
            aria-pressed={smartSnap}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              smartSnap
                ? "border-brand-400 bg-brand-50 text-brand-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Magnet className="h-3 w-3" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGuides((v) => !v)}
            aria-pressed={showGuides}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              showGuides
                ? "border-slate-300 bg-slate-100 text-slate-900"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Ruler className="h-3 w-3" />
            <span className="hidden sm:inline">Bleed &amp; Safe</span>
          </button>
        </div>

        {/* Right contextual quick controls: selection actions & CSV pager */}
        <div className="flex items-center gap-2">
          {selectedIds.length > 0 && !showPreview && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {singleSelected && (
                <>
                  <button
                    type="button"
                    onClick={() => onBringForward(singleSelected.id)}
                    title="Bring forward"
                    aria-label="Bring layer forward"
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendBackward(singleSelected.id)}
                    title="Send backward"
                    aria-label="Send layer backward"
                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onDuplicateSelected}
                title="Duplicate selected (Ctrl+D)"
                aria-label="Duplicate selected"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white hover:text-slate-900"
              >
                <Copy className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                title="Delete selected (Delete)"
                aria-label="Delete selected"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}

          {activeVariableRow && csvRowTotal > 0 && (
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px]">
              <span className="font-mono text-slate-600 tabular-nums">
                Row {(csvRowIndex % csvRowTotal) + 1}/{csvRowTotal}
              </span>
              <button
                type="button"
                onClick={() => onStepCsvRow(1)}
                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-medium text-slate-700 hover:bg-slate-100"
              >
                Next →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center Artboard Stage */}
      <div
        ref={viewportRef}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setIsExternalDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsExternalDragOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsExternalDragOver(false);
          const { xMm, yMm } = clientToMm(e.clientX, e.clientY);

          const droppedFile = e.dataTransfer.files?.[0];
          if (droppedFile) {
            onDropImageFile(droppedFile, xMm, yMm);
            return;
          }

          const rawPayload = e.dataTransfer.getData("application/x-dh-element");
          if (rawPayload) {
            onDropSidebarPayload(rawPayload, xMm, yMm);
          }
        }}
        className={`relative flex min-h-[460px] flex-1 items-center justify-center overflow-auto bg-slate-100/90 bg-[radial-gradient(circle,#cbd5e1_1px,transparent_1px)] [background-size:16px_16px] p-8 transition-colors lg:min-h-[620px] ${
          isExternalDragOver ? "ring-2 ring-inset ring-brand-500 bg-brand-50/30" : ""
        }`}
      >
        {showPreview ? (
          <div className="flex flex-col items-center gap-3">
            <div
              className="overflow-hidden rounded-sm bg-white shadow-xl shadow-slate-400/35 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
              style={{ width: artboardWidthPx, height: artboardHeightPx }}
              dangerouslySetInnerHTML={{ __html: previewSvgMarkup }}
            />
            <span className="rounded-full bg-slate-900/85 px-3 py-1 font-mono text-[11px] text-white">
              Print Preview · {widthMm} × {heightMm} mm trim (excludes guides)
            </span>
          </div>
        ) : (
          <div className="relative flex flex-col items-center">
            {/* Outer Bleed Boundary Frame */}
            <div
              className="relative flex items-center justify-center"
              style={{
                width: artboardWidthPx + bleedPx * 2,
                height: artboardHeightPx + bleedPx * 2,
              }}
            >
              {showGuides && bleedPx > 0 && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 rounded-sm border border-dashed border-slate-400/80"
                >
                  <span className="absolute -top-5 left-0 font-mono text-[10px] text-slate-500">
                    Bleed +{bleedMm}mm · Trim {widthMm}×{heightMm}mm · Safe{" "}
                    {printAreaBounds.widthMm}×{printAreaBounds.heightMm}mm
                  </span>
                </div>
              )}

              <div
                className="relative shadow-xl shadow-slate-400/35"
                style={{ width: artboardWidthPx, height: artboardHeightPx }}
              >
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${widthMm} ${heightMm}`}
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    if (e.target === svgRef.current || (e.target as SVGElement).dataset?.bg === "1") {
                      captureCanvasPointer(e.pointerId);
                      const pt = clientToMm(e.clientX, e.clientY);
                      onSelectIds([]);
                      if (editingTextId) commitInlineText();
                      interactionRef.current = {
                        type: "marquee",
                        startXMm: pt.xMm,
                        startYMm: pt.yMm,
                        currentXMm: pt.xMm,
                        currentYMm: pt.yMm,
                      };
                    }
                  }}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishInteraction}
                  onPointerCancel={finishInteraction}
                  className="h-full w-full touch-none select-none overflow-visible rounded-[1px]"
                  style={{ backgroundColor: "#FFFFFF" }}
                >
                  {(() => {
                    const scopeId = buildDeterministicSvgScopeId(
                      `canvas:${widthMm}x${heightMm}:${background?.fillType ?? "solid"}:${background?.pattern ?? "none"}`,
                    );
                    const bgOpacity =
                      typeof background?.opacity === "number"
                        ? Math.max(0, Math.min(1, background.opacity))
                        : 1;
                    const useGradient =
                      background?.fillType === "gradient" &&
                      Boolean(normalizeHexColor(background.gradientFromHex ?? "")) &&
                      Boolean(normalizeHexColor(background.gradientToHex ?? ""));
                    const gradId = `${scopeId}_bg_grad`;
                    const patId = `${scopeId}_bg_pat`;
                    const gradCoords = gradientCoordsForAngle(background?.gradientAngleDeg ?? 135);
                    const patColor = normalizeHexColor(background?.patternColorHex ?? "#0F172A") ?? "#0F172A";
                    const patOpacity = Math.max(0.02, Math.min(0.8, background?.patternOpacity ?? 0.14));
                    const activePattern = background?.pattern && background.pattern !== "none" ? background.pattern : null;
                    const bgFill = useGradient ? `url(#${gradId})` : (backgroundColorHex || "#FFFFFF");
                    const hasBgImg = isSafeImageDataUrl(background?.imageDataUrl);

                    return (
                      <>
                        <defs>
                          <pattern
                            id="dh-mm-grid"
                            width={5}
                            height={5}
                            patternUnits="userSpaceOnUse"
                          >
                            <path
                              d="M 5 0 L 0 0 0 5"
                              fill="none"
                              stroke="rgba(15,23,42,0.09)"
                              strokeWidth={strokeUnitMm * 0.7}
                            />
                          </pattern>

                          {useGradient && (
                            <linearGradient
                              id={gradId}
                              x1={gradCoords.x1}
                              y1={gradCoords.y1}
                              x2={gradCoords.x2}
                              y2={gradCoords.y2}
                            >
                              <stop offset="0%" stopColor={normalizeHexColor(background?.gradientFromHex ?? "") ?? "#FFE4D6"} />
                              <stop offset="100%" stopColor={normalizeHexColor(background?.gradientToHex ?? "") ?? "#FFF7ED"} />
                            </linearGradient>
                          )}

                          {activePattern === "dots" && (
                            <pattern id={patId} width={12} height={12} patternUnits="userSpaceOnUse">
                              <circle cx={3} cy={3} r={0.9} fill={patColor} fillOpacity={patOpacity} />
                              <circle cx={9} cy={9} r={0.9} fill={patColor} fillOpacity={patOpacity} />
                            </pattern>
                          )}
                          {activePattern === "grid" && (
                            <pattern id={patId} width={10} height={10} patternUnits="userSpaceOnUse">
                              <path d="M 10 0 L 0 0 0 10" fill="none" stroke={patColor} strokeOpacity={patOpacity} strokeWidth={0.3} />
                            </pattern>
                          )}
                          {activePattern === "stripes" && (
                            <pattern id={patId} width={10} height={10} patternUnits="userSpaceOnUse">
                              <path d="M -2 2 L 2 -2 M 0 10 L 10 0 M 8 12 L 12 8" stroke={patColor} strokeOpacity={patOpacity} strokeWidth={0.65} />
                            </pattern>
                          )}
                          {activePattern === "confetti" && (
                            <pattern id={patId} width={18} height={18} patternUnits="userSpaceOnUse">
                              <rect x={3} y={3} width={2} height={0.9} rx={0.4} transform="rotate(28 4 3.5)" fill={patColor} fillOpacity={patOpacity} />
                              <circle cx={13} cy={6} r={0.8} fill={patColor} fillOpacity={patOpacity} />
                              <rect x={9} y={13} width={2.2} height={0.9} rx={0.4} transform="rotate(-32 10 13.5)" fill={patColor} fillOpacity={patOpacity} />
                            </pattern>
                          )}
                          {activePattern === "hearts" && (
                            <pattern id={patId} width={16} height={16} patternUnits="userSpaceOnUse">
                              <path
                                d="M8 10.6 C8 10.6 5.2 8.7 5.2 6.8 C5.2 5.8 6 5.1 6.9 5.1 C7.5 5.1 7.8 5.5 8 5.8 C8.2 5.5 8.5 5.1 9.1 5.1 C10 5.1 10.8 5.8 10.8 6.8 C10.8 8.7 8 10.6 8 10.6 Z"
                                fill={patColor}
                                fillOpacity={patOpacity}
                              />
                            </pattern>
                          )}

                          {elements.map((el) =>
                            el.shadowEnabled ? (
                              <filter
                                key={`filter-${el.id}`}
                                id={`${scopeId}_sh_${el.id}`}
                                x="-40%"
                                y="-40%"
                                width="180%"
                                height="180%"
                              >
                                <feDropShadow
                                  dx={Math.max(-6, Math.min(6, el.shadowOffsetXMm ?? 0.9))}
                                  dy={Math.max(-6, Math.min(6, el.shadowOffsetYMm ?? 0.9))}
                                  stdDeviation={Math.max(0, Math.min(5, el.shadowBlurMm ?? 0.8))}
                                  floodColor={normalizeHexColor(el.shadowColorHex ?? "#0F172A") ?? "#0F172A"}
                                  floodOpacity={Math.max(0.05, Math.min(1, el.shadowOpacity ?? 0.35))}
                                />
                              </filter>
                            ) : null,
                          )}
                        </defs>

                        <rect data-bg="1" x={0} y={0} width={widthMm} height={heightMm} fill="#FFFFFF" />
                        <g opacity={bgOpacity}>
                          <rect data-bg="1" x={0} y={0} width={widthMm} height={heightMm} fill={bgFill} />
                          {hasBgImg && background?.imageDataUrl && (
                            <image
                              href={background.imageDataUrl}
                              x={0}
                              y={0}
                              width={widthMm}
                              height={heightMm}
                              preserveAspectRatio="xMidYMid slice"
                              pointerEvents="none"
                            />
                          )}
                          {activePattern && (
                            <rect
                              data-bg="1"
                              x={0}
                              y={0}
                              width={widthMm}
                              height={heightMm}
                              fill={`url(#${patId})`}
                            />
                          )}
                        </g>
                      </>
                    );
                  })()}

                  {showGrid && (
                    <rect
                      data-bg="1"
                      x={0}
                      y={0}
                      width={widthMm}
                      height={heightMm}
                      fill="url(#dh-mm-grid)"
                      pointerEvents="none"
                    />
                  )}

                  {/* Clip artwork cleanly to Trim dimensions while keeping handles outside */}
                  {mode === "upload" && uploadedArtwork ? (
                    <g>
                      <rect
                        x={printAreaBounds.xMm + 4}
                        y={printAreaBounds.yMm + printAreaBounds.heightMm / 2 - 14}
                        width={Math.max(10, printAreaBounds.widthMm - 8)}
                        height={28}
                        fill="#18181B"
                        fillOpacity={0.07}
                        stroke="#18181B"
                        strokeWidth={strokeUnitMm}
                      />
                      <text
                        x={widthMm / 2}
                        y={heightMm / 2}
                        textAnchor="middle"
                        fontSize={4.2}
                        fontWeight="bold"
                        fill="#18181B"
                      >
                        {uploadedArtwork.fileName} (
                        {uploadedArtwork.fileFormat.toUpperCase()})
                      </text>
                    </g>
                  ) : (
                    elements
                      .filter((el) => el.visible !== false)
                      .map((el) => {
                        const isSelected = selectedIds.includes(el.id);
                        const isLocked = Boolean(el.locked);
                        const cx = el.xMm + el.widthMm / 2;
                        const cy = el.yMm + el.heightMm / 2;
                        const transform =
                          el.rotationDeg !== 0
                            ? `rotate(${el.rotationDeg} ${cx} ${cy})`
                            : undefined;
                        const opacity =
                          typeof el.opacity === "number"
                            ? Math.max(0, Math.min(1, el.opacity))
                            : 1;

                        let displayText = el.text ?? "";
                        if (
                          activeVariableRow &&
                          el.placeholderKey &&
                          columnMapping[el.placeholderKey]
                        ) {
                          displayText =
                            activeVariableRow[columnMapping[el.placeholderKey]] ??
                            displayText;
                        }

                        const metrics =
                          el.kind === "text"
                            ? resolveTextSvgMetrics({
                                element: el,
                                displayText,
                              })
                            : null;

                        const fitted = metrics?.fitted ?? null;
                        const fontSizeMm = metrics?.fontSizeMm ?? 4;
                        const lineStepMm = metrics?.lineStepMm ?? 4.72;
                        const startY = metrics?.startY ?? el.yMm;
                        const anchor = metrics?.anchor ?? "middle";
                        const anchorX = metrics?.anchorX ?? el.xMm + el.widthMm / 2;
                        const shadowFilterId = el.shadowEnabled
                          ? `${buildDeterministicSvgScopeId(
                              `canvas:${widthMm}x${heightMm}:${background?.fillType ?? "solid"}:${background?.pattern ?? "none"}`,
                            )}_sh_${el.id}`
                          : undefined;
                        const flipTransform =
                          el.kind === "logo" && (el.flipX || el.flipY)
                            ? `translate(${cx} ${cy}) scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1}) translate(${-cx} ${-cy})`
                            : undefined;

                        return (
                          <g
                            key={el.id}
                            transform={transform}
                            className={isLocked ? "cursor-not-allowed" : "cursor-move"}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              if (editingTextId && editingTextId !== el.id) {
                                commitInlineText();
                              }

                              let nextSelection = selectedIds;
                              if (e.shiftKey) {
                                nextSelection = isSelected
                                  ? selectedIds.filter((sid) => sid !== el.id)
                                  : [...selectedIds, el.id];
                                onSelectIds(nextSelection);
                              } else if (!isSelected) {
                                nextSelection = [el.id];
                                onSelectIds(nextSelection);
                              }

                              if (isLocked) return;

                              const pt = clientToMm(e.clientX, e.clientY);
                              const initialPositions: Record<
                                string,
                                { xMm: number; yMm: number }
                              > = {};
                              const initialElements: Record<
                                string,
                                CanvasElement
                              > = {};
                              for (const sid of nextSelection) {
                                const target = elements.find((item) => item.id === sid);
                                if (target && !target.locked) {
                                  initialPositions[sid] = {
                                    xMm: target.xMm,
                                    yMm: target.yMm,
                                  };
                                  initialElements[sid] = { ...target };
                                }
                              }
                              if (Object.keys(initialPositions).length === 0) return;
                              captureCanvasPointer(e.pointerId);
                              onStartTransform();
                              interactionRef.current = {
                                type: "move",
                                startXMm: pt.xMm,
                                startYMm: pt.yMm,
                                initialPositions,
                                initialElements,
                              };
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (el.kind === "text" && !isLocked) {
                                setEditingTextId(el.id);
                                setEditingTextValue(el.text ?? "");
                              }
                            }}
                          >
                            {/* Hit target */}
                            <rect
                              x={el.xMm}
                              y={el.yMm}
                              width={el.widthMm}
                              height={el.heightMm}
                              fill="transparent"
                              stroke={
                                isSelected
                                  ? "#2563EB"
                                  : showGuides
                                    ? "rgba(15,23,42,0.14)"
                                    : "transparent"
                              }
                              strokeWidth={isSelected ? strokeUnitMm * 1.5 : strokeUnitMm * 0.6}
                              strokeDasharray={
                                isSelected ? undefined : `${strokeUnitMm * 2} ${strokeUnitMm * 2}`
                              }
                            />

                            <g
                              opacity={opacity}
                              filter={shadowFilterId ? `url(#${shadowFilterId})` : undefined}
                            >
                            {el.kind === "shape" && el.shapeType === "line" && (
                              <line
                                x1={el.xMm}
                                y1={el.yMm + el.heightMm / 2}
                                x2={el.xMm + el.widthMm}
                                y2={el.yMm + el.heightMm / 2}
                                stroke={el.strokeColorHex ?? "#0F172A"}
                                strokeWidth={Math.max(0.2, Math.min(10, el.strokeWidthMm ?? 0.8))}
                                strokeLinecap="round"
                              />
                            )}

                            {el.kind === "shape" && el.shapeType === "circle" && (
                              <ellipse
                                cx={cx}
                                cy={cy}
                                rx={el.widthMm / 2}
                                ry={el.heightMm / 2}
                                fill={el.fillColorHex ?? "#F1F5F9"}
                                stroke={(el.strokeWidthMm ?? 0.6) > 0 ? (el.strokeColorHex ?? "#0F172A") : "none"}
                                strokeWidth={Math.max(0, Math.min(10, el.strokeWidthMm ?? 0.6))}
                              />
                            )}

                            {el.kind === "shape" &&
                              (el.shapeType === "rect" || !el.shapeType) && (
                                <rect
                                  x={el.xMm}
                                  y={el.yMm}
                                  width={el.widthMm}
                                  height={el.heightMm}
                                  rx={el.cornerRadiusMm ?? 0}
                                  fill={el.fillColorHex ?? "#F1F5F9"}
                                  stroke={(el.strokeWidthMm ?? 0.6) > 0 ? (el.strokeColorHex ?? "#0F172A") : "none"}
                                  strokeWidth={Math.max(0, Math.min(10, el.strokeWidthMm ?? 0.6))}
                                />
                              )}

                            {el.kind === "shape" &&
                              el.shapeType &&
                              el.shapeType !== "rect" &&
                              el.shapeType !== "circle" &&
                              el.shapeType !== "line" &&
                              (() => {
                                const preset = findDesignElementPreset(el.shapeType);
                                if (!preset) return null;
                                const sw = Math.max(0, Math.min(10, el.strokeWidthMm ?? 0.6));
                                const minDim = Math.max(1, Math.min(el.widthMm, el.heightMm));
                                const scaledSw = (sw * 100) / minDim;
                                const detailSw = Math.max(3.5, scaledSw * 1.4);
                                return (
                                  <g
                                    transform={`translate(${el.xMm} ${el.yMm}) scale(${el.widthMm / 100} ${el.heightMm / 100})`}
                                  >
                                    {preset.paths.map((p, pIdx) =>
                                      p.variant === "detail-stroke" ? (
                                        <path
                                          key={pIdx}
                                          d={p.d}
                                          fill="none"
                                          stroke={
                                            el.shapeType === "check-badge"
                                              ? "#FFFFFF"
                                              : (el.strokeColorHex ?? "#0F172A")
                                          }
                                          strokeWidth={detailSw}
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        />
                                      ) : (
                                        <path
                                          key={pIdx}
                                          d={p.d}
                                          fill={el.fillColorHex ?? preset.defaultFill}
                                          stroke={sw > 0 ? (el.strokeColorHex ?? "#0F172A") : "none"}
                                          strokeWidth={scaledSw}
                                          strokeLinejoin="round"
                                        />
                                      ),
                                    )}
                                  </g>
                                );
                              })()}

                            {el.kind === "logo" && el.logoDataUrl && (
                              <g transform={flipTransform}>
                                <image
                                  href={el.logoDataUrl}
                                  x={el.xMm}
                                  y={el.yMm}
                                  width={el.widthMm}
                                  height={el.heightMm}
                                  preserveAspectRatio={
                                    shouldMaintainAspectRatio(el)
                                      ? "xMidYMid meet"
                                      : "none"
                                  }
                                  pointerEvents="none"
                                />
                                {(el.borderWidthMm ?? 0) > 0 && (
                                  <rect
                                    x={el.xMm}
                                    y={el.yMm}
                                    width={el.widthMm}
                                    height={el.heightMm}
                                    fill="none"
                                    stroke={el.borderColorHex ?? "#0F172A"}
                                    strokeWidth={Math.max(0, Math.min(10, el.borderWidthMm ?? 0))}
                                    pointerEvents="none"
                                  />
                                )}
                              </g>
                            )}

                            {el.kind === "text" &&
                              fitted &&
                              editingTextId !== el.id && (
                                <text
                                  fontSize={fontSizeMm}
                                  fontWeight={Number(resolveSvgFontWeight(el.fontWeight))}
                                  fontFamily={
                                    el.fontFamily === "mono"
                                      ? "monospace"
                                      : "sans-serif"
                                  }
                                  letterSpacing={`${fitted.letterSpacingEm}em`}
                                  fill={el.colorHex ?? "#18181B"}
                                  stroke={
                                    (el.textStrokeWidthMm ?? 0) > 0
                                      ? (el.textStrokeColorHex ?? "#FFFFFF")
                                      : undefined
                                  }
                                  strokeWidth={
                                    (el.textStrokeWidthMm ?? 0) > 0
                                      ? Math.max(0, Math.min(4, el.textStrokeWidthMm ?? 0))
                                      : undefined
                                  }
                                  strokeLinejoin="round"
                                  paintOrder="stroke"
                                  textAnchor={anchor}
                                >
                                  {fitted.lines.map((line, idx) => (
                                    <tspan
                                      key={idx}
                                      x={anchorX}
                                      y={startY + idx * lineStepMm}
                                    >
                                      {line}
                                    </tspan>
                                  ))}
                                </text>
                              )}
                            </g>
                          </g>
                        );
                      })
                  )}

                  {/* Safe Printable Zone Guide */}
                  {showGuides && (
                    <rect
                      x={printAreaBounds.xMm}
                      y={printAreaBounds.yMm}
                      width={printAreaBounds.widthMm}
                      height={printAreaBounds.heightMm}
                      fill="none"
                      stroke="#C84B1F"
                      strokeWidth={strokeUnitMm * 1.1}
                      strokeDasharray={`${strokeUnitMm * 4} ${strokeUnitMm * 3}`}
                      pointerEvents="none"
                    />
                  )}

                  {/* Smart Alignment Snapping Guides */}
                  {snapGuides.map((guide, i) =>
                    guide.axis === "x" ? (
                      <line
                        key={`gx-${i}`}
                        x1={guide.positionMm}
                        y1={0}
                        x2={guide.positionMm}
                        y2={heightMm}
                        stroke="#EC4899"
                        strokeWidth={strokeUnitMm * 1.2}
                        strokeDasharray={`${strokeUnitMm * 3} ${strokeUnitMm * 2}`}
                        pointerEvents="none"
                      />
                    ) : (
                      <line
                        key={`gy-${i}`}
                        x1={0}
                        y1={guide.positionMm}
                        x2={widthMm}
                        y2={guide.positionMm}
                        stroke="#EC4899"
                        strokeWidth={strokeUnitMm * 1.2}
                        strokeDasharray={`${strokeUnitMm * 3} ${strokeUnitMm * 2}`}
                        pointerEvents="none"
                      />
                    ),
                  )}

                  {/* Marquee Selection Box */}
                  {marqueeBox && (
                    <rect
                      x={marqueeBox.x}
                      y={marqueeBox.y}
                      width={marqueeBox.w}
                      height={marqueeBox.h}
                      fill="rgba(37, 99, 235, 0.08)"
                      stroke="#2563EB"
                      strokeWidth={strokeUnitMm}
                      strokeDasharray={`${strokeUnitMm * 3} ${strokeUnitMm * 2}`}
                      pointerEvents="none"
                    />
                  )}

                  {/* Selection Overlay: 8 Resize Handles + Rotation Handle */}
                  {activeHandleTarget && (
                    <g
                      transform={
                        activeHandleTarget.rotationDeg !== 0
                          ? `rotate(${activeHandleTarget.rotationDeg} ${activeHandleTarget.xMm + activeHandleTarget.widthMm / 2} ${activeHandleTarget.yMm + activeHandleTarget.heightMm / 2})`
                          : undefined
                      }
                    >
                      {/* Rotation Stem & Handle */}
                      <line
                        x1={activeHandleTarget.xMm + activeHandleTarget.widthMm / 2}
                        y1={activeHandleTarget.yMm}
                        x2={activeHandleTarget.xMm + activeHandleTarget.widthMm / 2}
                        y2={activeHandleTarget.yMm - rotateStemMm}
                        stroke="#2563EB"
                        strokeWidth={strokeUnitMm * 1.2}
                      />
                      <circle
                        cx={activeHandleTarget.xMm + activeHandleTarget.widthMm / 2}
                        cy={activeHandleTarget.yMm - rotateStemMm}
                        r={handleMm * 0.72}
                        fill="#FFFFFF"
                        stroke="#2563EB"
                        strokeWidth={strokeUnitMm * 1.4}
                        className="cursor-grab active:cursor-grabbing"
                        onPointerDown={(e) =>
                          handleRotatePointerDown(
                            e,
                            activeHandleTarget,
                            activeHandleTarget.xMm + activeHandleTarget.widthMm / 2,
                            activeHandleTarget.yMm + activeHandleTarget.heightMm / 2,
                          )
                        }
                      />

                      {/* Corner Resize Handles (4 corners for logos, 8 corner/edge for text & shapes) */}
                      {visibleResizeHandles.map((h) => {
                        const hx =
                          activeHandleTarget.xMm +
                          activeHandleTarget.widthMm * h.fx -
                          handleMm / 2;
                        const hy =
                          activeHandleTarget.yMm +
                          activeHandleTarget.heightMm * h.fy -
                          handleMm / 2;
                        return (
                          <rect
                            key={h.id}
                            x={hx}
                            y={hy}
                            width={handleMm}
                            height={handleMm}
                            rx={handleMm * 0.2}
                            fill="#FFFFFF"
                            stroke="#2563EB"
                            strokeWidth={strokeUnitMm * 1.4}
                            style={{ cursor: h.cursor }}
                            onPointerDown={(e) =>
                              handleResizePointerDown(e, activeHandleTarget, h.id)
                            }
                          />
                        );
                      })}
                    </g>
                  )}
                </svg>

                {/* Inline Double-Click Text Editor Overlay */}
                {editingElement && (
                  <textarea
                    autoFocus
                    aria-label="Edit text directly"
                    value={editingTextValue}
                    onChange={(e) => setEditingTextValue(e.target.value)}
                    onBlur={commitInlineText}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        commitInlineText();
                      }
                      if (e.key === "Escape") {
                        setEditingTextId(null);
                      }
                    }}
                    style={{
                      position: "absolute",
                      left: `${(editingElement.xMm / widthMm) * 100}%`,
                      top: `${(editingElement.yMm / heightMm) * 100}%`,
                      width: `${(editingElement.widthMm / widthMm) * 100}%`,
                      height: `${(editingElement.heightMm / heightMm) * 100}%`,
                      transform:
                        editingElement.rotationDeg !== 0
                          ? `rotate(${editingElement.rotationDeg}deg)`
                          : undefined,
                    }}
                    className="resize-none rounded border-2 border-brand-500 bg-white/95 p-1 text-center text-xs font-semibold text-slate-900 shadow-lg outline-none"
                  />
                )}
              </div>
            </div>

            {liveAngleReadout !== null && (
              <div className="pointer-events-none mt-2 inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] font-medium text-white shadow">
                <RotateCw className="h-3 w-3" />
                {liveAngleReadout}°
              </div>
            )}
          </div>
        )}

        {busyAction && (
          <div className="pointer-events-none absolute right-4 bottom-4 inline-flex items-center gap-2 rounded-lg bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {busyAction}
          </div>
        )}
      </div>
    </section>
  );
}
