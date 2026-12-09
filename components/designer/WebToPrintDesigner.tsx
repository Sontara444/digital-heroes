"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { clampElementToPrintArea, fitTextToBox } from "@/lib/domain/fitting";
import { renderDesignToSvg } from "@/lib/domain/svg-renderer";
import { calculateConfigurationPrice } from "@/lib/domain/pricing";
import {
  alignElementInPrintArea,
  distributeElementsEvenly,
  fitLogoDimensionsToBounds,
  getElementDisplayName,
  normalizeRotationDeg,
  reflowElementsForPrintArea,
  type CanvasAlignment,
  type DistributionAxis,
} from "@/lib/domain/designer-geometry";
import {
  findDesignElementPreset,
  normalizeHexColor,
} from "@/lib/domain/designer-elements";
import {
  resolveDimensionsForOrientation,
  resolveOrientationFromDimensions,
} from "@/lib/domain/orientation";
import { buildLoginRedirectUrl } from "@/lib/auth/redirect-url";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";
import type {
  BackgroundSettings,
  CanvasElement,
  DesignDocumentState,
  Orientation,
  PrintAreaBounds,
  ProductTemplate,
  ShapeElementType,
} from "@/types/domain";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { DesignerToolbar } from "@/components/designer/DesignerToolbar";
import {
  DesignerLeftSidebar,
  type LeftSidebarSection,
  type TextPresetPayload,
  type UploadedLogoAsset,
} from "@/components/designer/DesignerLeftSidebar";
import { DesignerCanvas } from "@/components/designer/DesignerCanvas";
import {
  DesignerPropertiesPanel,
  type ProofItemState,
} from "@/components/designer/DesignerPropertiesPanel";

export type ProofState = ProofItemState;

export interface InitialSavedDesignData {
  id: string;
  title: string;
  productSlug: string;
  materialCode?: string;
  orientation?: Orientation;
  quantity?: number;
  designState: DesignDocumentState;
  proofs: ProofState[];
}

interface WebToPrintDesignerProps {
  bundles: ProductConfigurationBundle[];
  initialProductSlug?: string;
  initialWidthMm?: number;
  initialHeightMm?: number;
  initialOrientation?: Orientation;
  initialMaterialCode?: string;
  initialQuantity?: number;
  initialTemplateId?: string;
  initialSavedDesign?: InitialSavedDesignData;
}

interface CanvasHistorySnapshot {
  elements: CanvasElement[];
  backgroundColorHex: string;
  background?: BackgroundSettings;
}

const DESIGNER_DRAFT_STORAGE_KEY = "dh_designer_draft_v1";
const RECENT_COLORS_STORAGE_KEY = "dh_designer_recent_colors_v1";
const MAX_HISTORY_SNAPSHOTS = 40;

function computePrintAreaBounds(w: number, h: number): PrintAreaBounds {
  const m = Math.min(10, Math.max(3, Math.round(Math.min(w, h) * 0.08)));
  return {
    xMm: m,
    yMm: m,
    widthMm: Math.max(10, w - m * 2),
    heightMm: Math.max(10, h - m * 2),
  };
}

function buildTemplateElements(
  template: ProductTemplate | undefined,
  bounds: PrintAreaBounds,
): CanvasElement[] {
  if (!template) return [];
  const scaleX = bounds.widthMm / Math.max(1, template.printAreaBounds.widthMm);
  const scaleY = bounds.heightMm / Math.max(1, template.printAreaBounds.heightMm);

  return template.placeholders.map((ph) => {
    const raw: CanvasElement = {
      id: ph.id,
      kind: "text",
      placeholderKey: ph.key,
      text: ph.defaultText,
      fontFamily: ph.fontFamily,
      fontSizePt: ph.maxFontSizePt,
      fontWeight: ph.fontWeight,
      colorHex: ph.colorHex,
      align: ph.align,
      xMm: bounds.xMm + (ph.xMm - template.printAreaBounds.xMm) * scaleX,
      yMm: bounds.yMm + (ph.yMm - template.printAreaBounds.yMm) * scaleY,
      widthMm: ph.widthMm * scaleX,
      heightMm: ph.heightMm * scaleY,
      rotationDeg: 0,
      shrinkToFit: true,
      minFontSizePt: ph.minFontSizePt,
      maxFontSizePt: ph.maxFontSizePt,
    };
    const clamped = clampElementToPrintArea(raw, bounds);
    const fitted = fitTextToBox({
      text: clamped.text ?? "",
      boxWidthMm: clamped.widthMm,
      boxHeightMm: clamped.heightMm,
      fontFamily: clamped.fontFamily,
      minFontSizePt: clamped.minFontSizePt,
      maxFontSizePt: clamped.maxFontSizePt,
      preferredFontSizePt: clamped.fontSizePt,
      shrinkToFit: clamped.shrinkToFit,
    });
    return { ...clamped, fontSizePt: fitted.fontSizePt };
  });
}

function buildInitialElements(
  bundle: ProductConfigurationBundle,
  bounds: PrintAreaBounds,
  templateId?: string,
): CanvasElement[] {
  const template =
    (templateId ? bundle.templates.find((t) => t.id === templateId) : undefined) ??
    bundle.templates[0];
  return buildTemplateElements(template, bounds);
}

function createUniqueElementId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function WebToPrintDesigner({
  bundles,
  initialProductSlug,
  initialWidthMm,
  initialHeightMm,
  initialOrientation,
  initialMaterialCode,
  initialQuantity,
  initialTemplateId,
  initialSavedDesign,
}: WebToPrintDesignerProps) {
  const defaultSlug = initialSavedDesign?.productSlug ?? initialProductSlug;
  const initialBundle =
    bundles.find((b) => b.product.slug === defaultSlug) ?? bundles[0];

  const [selectedSlug, setSelectedSlug] = useState(initialBundle.product.slug);
  const bundle =
    bundles.find((b) => b.product.slug === selectedSlug) ?? initialBundle;
  const schema = bundle.product.parameterSchema;
  const initialSchema = initialBundle.product.parameterSchema;

  const [widthMm, setWidthMm] = useState<number>(() =>
    Math.min(
      initialSchema.maxWidthMm,
      Math.max(
        initialSchema.minWidthMm,
        initialWidthMm ?? initialSchema.defaultWidthMm,
      ),
    ),
  );
  const [heightMm, setHeightMm] = useState<number>(() =>
    Math.min(
      initialSchema.maxHeightMm,
      Math.max(
        initialSchema.minHeightMm,
        initialHeightMm ?? initialSchema.defaultHeightMm,
      ),
    ),
  );
  const [orientation, setOrientation] = useState<Orientation>(() => {
    const initW = Math.min(
      initialSchema.maxWidthMm,
      Math.max(
        initialSchema.minWidthMm,
        initialWidthMm ?? initialSchema.defaultWidthMm,
      ),
    );
    const initH = Math.min(
      initialSchema.maxHeightMm,
      Math.max(
        initialSchema.minHeightMm,
        initialHeightMm ?? initialSchema.defaultHeightMm,
      ),
    );
    return resolveOrientationFromDimensions(
      initW,
      initH,
      initialSchema.allowedOrientations,
      initialOrientation,
    );
  });
  const [materialCode, setMaterialCode] = useState<string>(
    () =>
      initialBundle.materials.find((m) => m.code === initialMaterialCode)?.code ??
      initialBundle.materials[0]?.code ??
      "std",
  );
  const [quantity, setQuantity] = useState<number>(() =>
    Math.max(
      initialSchema.minQuantity,
      initialQuantity ?? Math.max(initialSchema.minQuantity, 50),
    ),
  );

  const material =
    bundle.materials.find((m) => m.code === materialCode) ?? bundle.materials[0];

  const printAreaBounds: PrintAreaBounds = useMemo(
    () => computePrintAreaBounds(widthMm, heightMm),
    [widthMm, heightMm],
  );

  const [designTitle, setDesignTitle] = useState(
    initialSavedDesign?.title ?? `${initialBundle.product.name} Run`,
  );
  const [mode, setMode] = useState<"designer" | "upload">(
    initialSavedDesign?.designState.mode ?? "designer",
  );
  const [backgroundColorHex, setBackgroundColorHex] = useState(
    initialSavedDesign?.designState.backgroundColorHex ?? "#FAF9F5",
  );
  const [background, setBackground] = useState<BackgroundSettings | undefined>(
    initialSavedDesign?.designState.background,
  );
  const [recentColors, setRecentColors] = useState<string[]>([
    "#18181B",
    "#C84B1F",
    "#2563EB",
    "#059669",
  ]);
  const [elements, setElements] = useState<CanvasElement[]>(() => {
    if (initialSavedDesign?.designState.elements?.length) {
      return initialSavedDesign.designState.elements;
    }
    return buildInitialElements(
      initialBundle,
      computePrintAreaBounds(
        Math.min(
          initialSchema.maxWidthMm,
          Math.max(
            initialSchema.minWidthMm,
            initialWidthMm ?? initialSchema.defaultWidthMm,
          ),
        ),
        Math.min(
          initialSchema.maxHeightMm,
          Math.max(
            initialSchema.minHeightMm,
            initialHeightMm ?? initialSchema.defaultHeightMm,
          ),
        ),
      ),
      initialTemplateId,
    );
  });

  // UI workspace state
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    elements[0]?.id ? [elements[0].id] : [],
  );
  const [leftSection, setLeftSection] = useState<LeftSidebarSection>("text");
  const [rightTab, setRightTab] = useState<"properties" | "proofs">(() =>
    initialSavedDesign?.proofs?.some((p) => p.status === "changes_requested")
      ? "proofs"
      : "properties",
  );
  const [showPreview, setShowPreview] = useState(false);

  // Undo / Redo snapshot history
  const [pastSnapshots, setPastSnapshots] = useState<CanvasHistorySnapshot[]>([]);
  const [futureSnapshots, setFutureSnapshots] = useState<CanvasHistorySnapshot[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const transformBaselineRef = useRef<CanvasHistorySnapshot | null>(null);
  const didMutateDuringTransformRef = useRef(false);

  // Uploaded assets library & Finished artwork upload state
  const [uploadedLogos, setUploadedLogos] = useState<UploadedLogoAsset[]>(() =>
    (initialSavedDesign?.designState.elements ?? [])
      .filter((el) => el.kind === "logo" && Boolean(el.logoDataUrl))
      .map((el, idx) => ({
        dataUrl: el.logoDataUrl!,
        storagePath: el.logoStoragePath,
        fileName: el.layerName ?? `Logo ${idx + 1}`,
        aspectRatio:
          el.naturalAspectRatio ??
          el.widthMm / Math.max(4, el.heightMm),
      })),
  );
  const [uploadedArtwork, setUploadedArtwork] = useState<
    DesignDocumentState["uploadedArtwork"]
  >(initialSavedDesign?.designState.uploadedArtwork);

  // CSV Variable-Data state
  const [csvHeaders, setCsvHeaders] = useState<string[]>(() => {
    const sample = initialSavedDesign?.designState.csvMerge?.sampleRows?.[0];
    return sample ? Object.keys(sample) : [];
  });
  const [csvRows, setCsvRows] = useState<Array<Record<string, string>>>(
    initialSavedDesign?.designState.csvMerge?.sampleRows ?? [],
  );
  const [csvFileName, setCsvFileName] = useState<string | null>(
    initialSavedDesign?.designState.csvMerge?.fileName ?? null,
  );
  const [csvStoragePath, setCsvStoragePath] = useState<string | null>(
    initialSavedDesign?.designState.csvMerge?.storagePath ?? null,
  );
  const [csvRowCount, setCsvRowCount] = useState<number>(
    initialSavedDesign?.designState.csvMerge?.rowCount ?? 0,
  );
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>(
    initialSavedDesign?.designState.csvMerge?.columnMapping ?? {},
  );
  const [previewRowIndex, setPreviewRowIndex] = useState(0);

  // Persistence & Proof versioning state
  const [savedDesignId, setSavedDesignId] = useState<string | null>(
    initialSavedDesign?.id ?? null,
  );
  const toast = useToast();
  const [proofs, setProofs] = useState<ProofState[]>(
    initialSavedDesign?.proofs ?? [],
  );
  const [revisionNoteInput, setRevisionNoteInput] = useState("");
  const [modalRevisionNote, setModalRevisionNote] = useState("");
  const [confirmProofAction, setConfirmProofAction] = useState<{
    proof: ProofState;
    action: "approve" | "request_changes";
  } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const pushHistorySnapshot = useCallback(
    (snapshot?: CanvasHistorySnapshot) => {
      const point = snapshot ?? { elements, backgroundColorHex, background };
      setPastSnapshots((prev) => [...prev.slice(-(MAX_HISTORY_SNAPSHOTS - 1)), point]);
      setFutureSnapshots([]);
      setHasUnsavedChanges(true);
    },
    [elements, backgroundColorHex, background],
  );

  const handleUndo = useCallback(() => {
    setPastSnapshots((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setFutureSnapshots((fut) => [
        ...fut.slice(-(MAX_HISTORY_SNAPSHOTS - 1)),
        { elements, backgroundColorHex, background },
      ]);
      setElements(target.elements);
      setBackgroundColorHex(target.backgroundColorHex);
      setBackground(target.background);
      const validIds = new Set(target.elements.map((el) => el.id));
      setSelectedIds((sel) => sel.filter((id) => validIds.has(id)));
      setHasUnsavedChanges(true);
      return prev.slice(0, -1);
    });
  }, [elements, backgroundColorHex, background]);

  const handleRedo = useCallback(() => {
    setFutureSnapshots((prev) => {
      if (prev.length === 0) return prev;
      const target = prev[prev.length - 1];
      setPastSnapshots((past) => [
        ...past.slice(-(MAX_HISTORY_SNAPSHOTS - 1)),
        { elements, backgroundColorHex, background },
      ]);
      setElements(target.elements);
      setBackgroundColorHex(target.backgroundColorHex);
      setBackground(target.background);
      const validIds = new Set(target.elements.map((el) => el.id));
      setSelectedIds((sel) => sel.filter((id) => validIds.has(id)));
      setHasUnsavedChanges(true);
      return prev.slice(0, -1);
    });
  }, [elements, backgroundColorHex, background]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = window.localStorage.getItem(RECENT_COLORS_STORAGE_KEY);
        if (!stored) return;
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const clean = parsed
            .map((item) => (typeof item === "string" ? normalizeHexColor(item) : null))
            .filter((item): item is string => Boolean(item))
            .slice(0, 8);
          if (clean.length > 0) setRecentColors(clean);
        }
      } catch {
        // Ignore storage access errors cleanly.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const recordRecentColor = useCallback((rawHex: string) => {
    const normalized = normalizeHexColor(rawHex);
    if (!normalized) return;
    setRecentColors((prev) => {
      const next = [normalized, ...prev.filter((c) => c !== normalized)].slice(0, 8);
      try {
        window.localStorage.setItem(RECENT_COLORS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors cleanly.
      }
      return next;
    });
  }, []);

  const redirectToAuthWithDraft = useCallback(() => {
    try {
      const compactElements = elements.map((el) =>
        el.kind === "logo" && el.logoDataUrl && el.logoDataUrl.length > 200_000
          ? { ...el, logoDataUrl: undefined }
          : el,
      );
      window.sessionStorage.setItem(
        DESIGNER_DRAFT_STORAGE_KEY,
        JSON.stringify({
          productSlug: bundle.product.slug,
          designTitle,
          mode,
          backgroundColorHex,
          background,
          widthMm,
          heightMm,
          orientation,
          materialCode,
          quantity,
          elements: compactElements,
          columnMapping,
        }),
      );
    } catch {
      // Ignore storage quota / privacy errors; URL params still preserve product & specs.
    }
    const targetPath = `${window.location.pathname}${window.location.search}`;
    window.location.assign(buildLoginRedirectUrl(targetPath));
  }, [
    bundle.product.slug,
    designTitle,
    mode,
    backgroundColorHex,
    background,
    widthMm,
    heightMm,
    orientation,
    materialCode,
    quantity,
    elements,
    columnMapping,
  ]);

  useEffect(() => {
    if (initialSavedDesign) return;
    const timer = window.setTimeout(() => {
      try {
        const raw = window.sessionStorage.getItem(DESIGNER_DRAFT_STORAGE_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw) as {
          productSlug?: string;
          designTitle?: string;
          mode?: "designer" | "upload";
          backgroundColorHex?: string;
          background?: BackgroundSettings;
          widthMm?: number;
          heightMm?: number;
          orientation?: Orientation;
          materialCode?: string;
          quantity?: number;
          elements?: CanvasElement[];
          columnMapping?: Record<string, string>;
        };
        if (draft.productSlug !== initialBundle.product.slug) return;
        window.sessionStorage.removeItem(DESIGNER_DRAFT_STORAGE_KEY);
        if (draft.designTitle) setDesignTitle(draft.designTitle);
        if (draft.mode) setMode(draft.mode);
        if (draft.backgroundColorHex) setBackgroundColorHex(draft.backgroundColorHex);
        if (draft.background) setBackground(draft.background);
        if (typeof draft.widthMm === "number") setWidthMm(draft.widthMm);
        if (typeof draft.heightMm === "number") setHeightMm(draft.heightMm);
        if (draft.orientation) {
          setOrientation(draft.orientation);
        } else if (
          typeof draft.widthMm === "number" &&
          typeof draft.heightMm === "number"
        ) {
          setOrientation(
            resolveOrientationFromDimensions(
              draft.widthMm,
              draft.heightMm,
              initialSchema.allowedOrientations,
            ),
          );
        }
        if (draft.materialCode) setMaterialCode(draft.materialCode);
        if (typeof draft.quantity === "number") setQuantity(draft.quantity);
        if (Array.isArray(draft.elements) && draft.elements.length > 0) {
          setElements(draft.elements);
          setSelectedIds(draft.elements[0]?.id ? [draft.elements[0].id] : []);
        }
        if (draft.columnMapping) setColumnMapping(draft.columnMapping);
        toast.info("Draft restored", "Recovered your unsaved designer edits.");
      } catch {
        // Ignore corrupt draft payloads.
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // Restore only once on initial mount when no saved design ID is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchProduct(slug: string) {
    const next = bundles.find((b) => b.product.slug === slug);
    if (!next) return;
    const nextSchema = next.product.parameterSchema;
    const w = nextSchema.defaultWidthMm;
    const h = nextSchema.defaultHeightMm;
    const nextBounds = computePrintAreaBounds(w, h);
    const nextEls = buildInitialElements(next, nextBounds);
    setSelectedSlug(slug);
    setWidthMm(w);
    setHeightMm(h);
    setOrientation(
      resolveOrientationFromDimensions(w, h, nextSchema.allowedOrientations),
    );
    setMaterialCode(next.materials[0]?.code ?? "std");
    setQuantity(Math.max(nextSchema.minQuantity, 50));
    setElements(nextEls);
    setSelectedIds(nextEls[0]?.id ? [nextEls[0].id] : []);
    setDesignTitle(`${next.product.name} Run`);
    setSavedDesignId(null);
    setProofs([]);
    setPastSnapshots([]);
    setFutureSnapshots([]);
    setHasUnsavedChanges(false);
    setShowPreview(false);
    setBackground(undefined);
    toast.info(`Switched to ${next.product.name}`);
  }

  function handleDimensionsChange(
    nextW: number,
    nextH: number,
    nextOri?: Orientation,
  ) {
    const clampedW = Math.min(
      schema.maxWidthMm,
      Math.max(schema.minWidthMm, Math.round(nextW)),
    );
    const clampedH = Math.min(
      schema.maxHeightMm,
      Math.max(schema.minHeightMm, Math.round(nextH)),
    );
    const resolvedOri = resolveOrientationFromDimensions(
      clampedW,
      clampedH,
      schema.allowedOrientations,
      nextOri ?? orientation,
    );
    const prevBounds = computePrintAreaBounds(widthMm, heightMm);
    const nextBounds = computePrintAreaBounds(clampedW, clampedH);
    pushHistorySnapshot();
    setWidthMm(clampedW);
    setHeightMm(clampedH);
    setOrientation(resolvedOri);
    setHasUnsavedChanges(true);
    setElements((prev) =>
      reflowElementsForPrintArea({
        elements: prev,
        prevBounds,
        nextBounds,
      }),
    );
  }

  function handleOrientationChange(nextOri: Orientation) {
    const resolved = resolveDimensionsForOrientation({
      currentWidthMm: widthMm,
      currentHeightMm: heightMm,
      nextOrientation: nextOri,
      schema,
    });
    handleDimensionsChange(
      resolved.widthMm,
      resolved.heightMm,
      resolved.orientation,
    );
  }

  function updateElementCommit(id: string, patch: Partial<CanvasElement>) {
    pushHistorySnapshot();
    setElements((prev) =>
      prev.map((el) => {
        if (el.id !== id) return el;
        const normalizedPatch: Partial<CanvasElement> = {
          ...patch,
          ...(patch.rotationDeg !== undefined
            ? { rotationDeg: normalizeRotationDeg(patch.rotationDeg) }
            : {}),
          ...(patch.opacity !== undefined
            ? { opacity: Math.max(0, Math.min(1, patch.opacity)) }
            : {}),
        };
        const merged = { ...el, ...normalizedPatch };
        return clampElementToPrintArea(merged, printAreaBounds);
      }),
    );
  }

  function handleStartTransform() {
    transformBaselineRef.current = { elements, backgroundColorHex, background };
    didMutateDuringTransformRef.current = false;
  }

  function handleUpdateElementsTransient(
    updater: (prev: CanvasElement[]) => CanvasElement[],
  ) {
    didMutateDuringTransformRef.current = true;
    setElements(updater);
  }

  function handleEndTransform() {
    const baseline = transformBaselineRef.current;
    const mutated = didMutateDuringTransformRef.current;
    transformBaselineRef.current = null;
    didMutateDuringTransformRef.current = false;
    if (baseline && mutated) {
      pushHistorySnapshot(baseline);
    }
  }

  function changeBackground(hex: string) {
    pushHistorySnapshot();
    setBackgroundColorHex(hex);
    setBackground((prev) =>
      prev?.fillType === "gradient" ? { ...prev, fillType: "solid" } : prev,
    );
  }

  function changeBackgroundSettings(patch: Partial<BackgroundSettings>) {
    pushHistorySnapshot();
    setBackground((prev) => ({ ...(prev ?? {}), ...patch }));
  }

  function clearBackgroundImage() {
    pushHistorySnapshot();
    setBackground((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      delete next.imageDataUrl;
      delete next.imageStoragePath;
      return next;
    });
  }

  async function handleBackgroundImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction("Uploading background...");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "background_image");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      if (res.status === 401) {
        redirectToAuthWithDraft();
        return;
      }
      const data = (await res.json()) as {
        dataUrl?: string;
        storagePath?: string;
        error?: string;
      };
      if (!res.ok || !data.dataUrl) {
        toast.error(
          "Background upload failed",
          data.error ?? "Please upload a PNG, JPG, JPEG, SVG, or WebP image.",
        );
        return;
      }
      changeBackgroundSettings({
        imageDataUrl: data.dataUrl,
        imageStoragePath: data.storagePath,
      });
      toast.success("Background image added", file.name);
    } catch {
      toast.error("Network error", "Could not upload background image right now.");
    } finally {
      setBusyAction(null);
      e.target.value = "";
    }
  }

  function addTextElement(
    preset?: TextPresetPayload,
    position?: { xMm: number; yMm: number },
  ) {
    const boxW = Math.min(70, printAreaBounds.widthMm * 0.65);
    const boxH = Math.min(20, printAreaBounds.heightMm * 0.28);
    const rawX = position
      ? position.xMm - boxW / 2
      : printAreaBounds.xMm + (printAreaBounds.widthMm - boxW) / 2;
    const rawY = position
      ? position.yMm - boxH / 2
      : printAreaBounds.yMm + 6;

    const newEl = clampElementToPrintArea(
      {
        id: createUniqueElementId("txt"),
        kind: "text",
        layerName: preset?.label ?? "Text layer",
        text: preset?.text ?? "NEW PRINT TEXT",
        fontFamily: preset?.fontFamily ?? "sans",
        fontSizePt: preset?.fontSizePt ?? 16,
        fontWeight: preset?.fontWeight ?? "bold",
        colorHex: "#18181B",
        align: "center",
        xMm: rawX,
        yMm: rawY,
        widthMm: boxW,
        heightMm: boxH,
        rotationDeg: 0,
        shrinkToFit: true,
        minFontSizePt: 6,
        maxFontSizePt: 48,
      },
      printAreaBounds,
    );
    pushHistorySnapshot();
    setElements((prev) => [...prev, newEl]);
    setSelectedIds([newEl.id]);
    setMode("designer");
    setShowPreview(false);
  }

  function addShapeElement(
    shapeType: ShapeElementType,
    position?: { xMm: number; yMm: number },
  ) {
    const preset = findDesignElementPreset(shapeType);
    const ratio = preset?.defaultAspectRatio ?? 1;
    const baseMax = Math.min(28, printAreaBounds.widthMm * 0.35, printAreaBounds.heightMm * 0.35);

    const side =
      shapeType === "line"
        ? Math.min(60, printAreaBounds.widthMm * 0.6)
        : ratio >= 1
          ? baseMax
          : Math.max(8, baseMax * ratio);
    const height =
      shapeType === "line"
        ? 4
        : ratio >= 1
          ? Math.max(8, side / ratio)
          : baseMax;

    const rawX = position
      ? position.xMm - side / 2
      : printAreaBounds.xMm + (printAreaBounds.widthMm - side) / 2;
    const rawY = position
      ? position.yMm - height / 2
      : printAreaBounds.yMm + (printAreaBounds.heightMm - height) / 2;

    const lockAspect =
      shapeType !== "rect" && shapeType !== "line" && shapeType !== "pill" && shapeType !== "ribbon";

    const newEl = clampElementToPrintArea(
      {
        id: createUniqueElementId("shp"),
        kind: "shape",
        shapeType,
        layerName: preset?.label ?? "Rectangle",
        fillColorHex: preset?.defaultFill ?? (shapeType === "line" ? "transparent" : "#C84B1F"),
        strokeColorHex: preset?.defaultStroke ?? "#18181B",
        strokeWidthMm: preset?.defaultStrokeWidthMm ?? (shapeType === "line" ? 1 : 0),
        cornerRadiusMm: shapeType === "rect" ? 2 : 0,
        lockAspectRatio: lockAspect,
        naturalAspectRatio: Number((side / Math.max(4, height)).toFixed(4)),
        opacity: 1,
        xMm: rawX,
        yMm: rawY,
        widthMm: side,
        heightMm: height,
        rotationDeg: 0,
      },
      printAreaBounds,
    );
    pushHistorySnapshot();
    setElements((prev) => [...prev, newEl]);
    setSelectedIds([newEl.id]);
    setMode("designer");
    setShowPreview(false);
  }

  function placeLogoElement(
    dataUrl: string,
    storagePath?: string,
    fileName?: string,
    position?: { xMm: number; yMm: number },
    aspectRatio?: number,
  ) {
    const resolvedRatio =
      aspectRatio && Number.isFinite(aspectRatio) && aspectRatio > 0
        ? aspectRatio
        : 1;
    const { widthMm: logoW, heightMm: logoH } = fitLogoDimensionsToBounds({
      aspectRatio: resolvedRatio,
      bounds: printAreaBounds,
    });
    const rawX = position
      ? position.xMm - logoW / 2
      : printAreaBounds.xMm + (printAreaBounds.widthMm - logoW) / 2;
    const rawY = position
      ? position.yMm - logoH / 2
      : printAreaBounds.yMm + (printAreaBounds.heightMm - logoH) / 2;

    const logoEl = clampElementToPrintArea(
      {
        id: createUniqueElementId("logo"),
        kind: "logo",
        layerName: fileName ?? "Uploaded logo",
        logoDataUrl: dataUrl,
        logoStoragePath: storagePath,
        naturalAspectRatio: resolvedRatio,
        xMm: rawX,
        yMm: rawY,
        widthMm: logoW,
        heightMm: logoH,
        rotationDeg: 0,
        opacity: 1,
      },
      printAreaBounds,
    );
    pushHistorySnapshot();
    setElements((prev) => [...prev, logoEl]);
    setSelectedIds([logoEl.id]);
    setMode("designer");
    setShowPreview(false);
  }

  function addLogoToLibrary(asset: UploadedLogoAsset) {
    setUploadedLogos((prev) => {
      if (
        prev.some(
          (item) =>
            (asset.storagePath && item.storagePath === asset.storagePath) ||
            item.dataUrl === asset.dataUrl,
        )
      ) {
        return prev;
      }
      return [asset, ...prev];
    });
  }

  async function uploadLogoFile(
    file: File,
    dropPosition?: { xMm: number; yMm: number },
  ) {
    setBusyAction("Uploading logo...");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "logo");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      if (res.status === 401) {
        redirectToAuthWithDraft();
        return;
      }
      const data = (await res.json()) as {
        dataUrl?: string;
        storagePath?: string;
        aspectRatio?: number;
        error?: string;
      };
      if (!res.ok || !data.dataUrl) {
        toast.error(
          "Logo upload failed",
          data.error ?? "Please try a PNG, JPG, JPEG, SVG, or WebP file.",
        );
        return;
      }
      const ratio =
        typeof data.aspectRatio === "number" && data.aspectRatio > 0
          ? data.aspectRatio
          : 1;
      addLogoToLibrary({
        dataUrl: data.dataUrl,
        storagePath: data.storagePath,
        fileName: file.name,
        aspectRatio: ratio,
      });
      placeLogoElement(
        data.dataUrl,
        data.storagePath,
        file.name,
        dropPosition,
        ratio,
      );
      toast.success("Logo added to canvas", file.name);
    } catch {
      toast.error("Network error", "Could not upload image right now.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadLogoFile(file);
    } finally {
      e.target.value = "";
    }
  }

  async function uploadFinishedArtworkFile(file: File) {
    setBusyAction("Uploading artwork...");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "finished_artwork");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      if (res.status === 401) {
        redirectToAuthWithDraft();
        return;
      }
      const data = (await res.json()) as {
        fileName?: string;
        fileFormat?: "pdf" | "svg" | "ai" | "png";
        fileSizeBytes?: number;
        storagePath?: string;
        error?: string;
      };
      if (!res.ok) {
        toast.error("Artwork upload failed", data.error ?? "Upload failed.");
        return;
      }
      setUploadedArtwork({
        fileName: data.fileName!,
        fileFormat: data.fileFormat!,
        fileSizeBytes: data.fileSizeBytes!,
        storagePath: data.storagePath!,
      });
      setMode("upload");
      setHasUnsavedChanges(true);
      toast.success(
        "Artwork attached",
        `Finished artwork "${data.fileName}" verified and ready.`,
      );
    } catch {
      toast.error("Network error", "Could not upload finished artwork.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFinishedArtworkUpload(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadFinishedArtworkFile(file);
    } finally {
      e.target.value = "";
    }
  }

  function handleDropImageFile(file: File, xMm: number, yMm: number) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".pdf") || lower.endsWith(".ai")) {
      void uploadFinishedArtworkFile(file);
      return;
    }
    void uploadLogoFile(file, { xMm, yMm });
  }

  function handleDropSidebarPayload(
    payloadJson: string,
    xMm: number,
    yMm: number,
  ) {
    try {
      const payload = JSON.parse(payloadJson) as
        | (TextPresetPayload & { kind: "text" })
        | { kind: "shape"; shapeType: ShapeElementType }
        | {
            kind: "logo";
            dataUrl: string;
            storagePath?: string;
            fileName?: string;
            aspectRatio?: number;
          };

      if (payload.kind === "text") {
        addTextElement(payload, { xMm, yMm });
      } else if (payload.kind === "shape") {
        addShapeElement(payload.shapeType, { xMm, yMm });
      } else if (payload.kind === "logo" && payload.dataUrl) {
        placeLogoElement(
          payload.dataUrl,
          payload.storagePath,
          payload.fileName,
          { xMm, yMm },
          payload.aspectRatio,
        );
      }
    } catch {
      // Ignore invalid drag payload
    }
  }

  function handleApplyTemplate(template: ProductTemplate) {
    const nextEls = buildTemplateElements(template, printAreaBounds);
    pushHistorySnapshot();
    setElements(nextEls);
    setSelectedIds(nextEls[0]?.id ? [nextEls[0].id] : []);
    setMode("designer");
    toast.success("Template applied", template.name);
  }

  const handleDuplicateIds = useCallback(
    (ids: string[]) => {
      const targets = elements.filter((el) => ids.includes(el.id));
      if (targets.length === 0) return;

      const clones = targets.map((el, idx) => {
        const maxX = printAreaBounds.xMm + printAreaBounds.widthMm - el.widthMm;
        const maxY = printAreaBounds.yMm + printAreaBounds.heightMm - el.heightMm;
        const nextX = el.xMm + 4 <= maxX ? el.xMm + 4 : el.xMm - 4;
        const nextY = el.yMm + 4 <= maxY ? el.yMm + 4 : el.yMm - 4;
        return clampElementToPrintArea(
          {
            ...el,
            id: createUniqueElementId(el.kind),
            layerName: `${getElementDisplayName(el, idx)} copy`,
            xMm: nextX,
            yMm: nextY,
            locked: false,
          },
          printAreaBounds,
        );
      });
      pushHistorySnapshot();
      setElements((prev) => [...prev, ...clones]);
      setSelectedIds(clones.map((c) => c.id));
    },
    [elements, printAreaBounds, pushHistorySnapshot],
  );

  const handleDeleteIds = useCallback(
    (ids: string[]) => {
      const deletable = new Set(
        elements
          .filter((el) => ids.includes(el.id) && !el.locked)
          .map((el) => el.id),
      );
      if (deletable.size === 0) {
        if (ids.length > 0) {
          toast.info("Layer locked", "Unlock the layer before deleting it.");
        }
        return;
      }
      pushHistorySnapshot();
      setElements((prev) => prev.filter((el) => !deletable.has(el.id)));
      setSelectedIds((prev) => prev.filter((id) => !deletable.has(id)));
    },
    [elements, pushHistorySnapshot, toast],
  );

  function handleReorderLayers(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= elements.length ||
      toIndex >= elements.length
    ) {
      return;
    }
    pushHistorySnapshot();
    setElements((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return prev;
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function handleBringForward(id: string) {
    const idx = elements.findIndex((el) => el.id === id);
    if (idx !== -1 && idx < elements.length - 1) {
      handleReorderLayers(idx, idx + 1);
    }
  }

  function handleSendBackward(id: string) {
    const idx = elements.findIndex((el) => el.id === id);
    if (idx > 0) {
      handleReorderLayers(idx, idx - 1);
    }
  }

  function handleBringToFront(id: string) {
    const idx = elements.findIndex((el) => el.id === id);
    if (idx !== -1 && idx < elements.length - 1) {
      handleReorderLayers(idx, elements.length - 1);
    }
  }

  function handleSendToBack(id: string) {
    const idx = elements.findIndex((el) => el.id === id);
    if (idx > 0) {
      handleReorderLayers(idx, 0);
    }
  }

  function handleRenameLayer(id: string, name: string) {
    updateElementCommit(id, { layerName: name });
  }

  function handleToggleVisibility(id: string) {
    const target = elements.find((el) => el.id === id);
    if (!target) return;
    updateElementCommit(id, { visible: target.visible === false ? true : false });
  }

  function handleToggleLock(id: string) {
    const target = elements.find((el) => el.id === id);
    if (!target) return;
    updateElementCommit(id, { locked: !target.locked });
  }

  function handleAlignSelected(alignment: CanvasAlignment) {
    const movableIds = new Set(
      elements
        .filter((el) => selectedIds.includes(el.id) && !el.locked)
        .map((el) => el.id),
    );
    if (movableIds.size === 0) return;
    pushHistorySnapshot();
    setElements((prev) =>
      prev.map((el) =>
        movableIds.has(el.id)
          ? alignElementInPrintArea(el, printAreaBounds, alignment)
          : el,
      ),
    );
  }

  function handleDistributeSelected(axis: DistributionAxis) {
    const movable = elements.filter(
      (el) => selectedIds.includes(el.id) && !el.locked,
    );
    if (movable.length < 3) return;
    pushHistorySnapshot();
    setElements((prev) =>
      distributeElementsEvenly({
        elements: prev,
        selectedIds,
        axis,
        bounds: printAreaBounds,
      }),
    );
  }

  function handleSelectLayer(id: string, additive: boolean) {
    if (additive) {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
      return;
    }
    setSelectedIds([id]);
    setRightTab("properties");
  }

  // Global keyboard shortcuts (Undo/Redo, Duplicate, Delete, Arrow nudge, Escape)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        if (showPreview) {
          setShowPreview(false);
          return;
        }
        if (!isEditingField && selectedIds.length > 0) {
          setSelectedIds([]);
        }
        return;
      }

      if (isEditingField) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (mod && e.key.toLowerCase() === "d") {
        if (selectedIds.length > 0 && mode === "designer" && !showPreview) {
          e.preventDefault();
          handleDuplicateIds(selectedIds);
        }
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedIds.length > 0 && mode === "designer" && !showPreview) {
          e.preventDefault();
          handleDeleteIds(selectedIds);
        }
        return;
      }

      if (
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight") &&
        selectedIds.length > 0 &&
        mode === "designer" &&
        !showPreview
      ) {
        const step = e.shiftKey ? 2 : 0.5;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const movable = new Set(
          elements
            .filter((el) => selectedIds.includes(el.id) && !el.locked)
            .map((el) => el.id),
        );
        if (movable.size === 0) return;
        e.preventDefault();
        pushHistorySnapshot();
        setElements((prev) =>
          prev.map((el) =>
            movable.has(el.id)
              ? clampElementToPrintArea(
                  { ...el, xMm: el.xMm + dx, yMm: el.yMm + dy },
                  printAreaBounds,
                )
              : el,
          ),
        );
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showPreview,
    selectedIds,
    mode,
    elements,
    printAreaBounds,
    handleUndo,
    handleRedo,
    handleDuplicateIds,
    handleDeleteIds,
    pushHistorySnapshot,
  ]);

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyAction("Parsing CSV...");
    try {
      const text = await file.text();
      const parsed = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h) => h.trim(),
      });
      const headers = parsed.meta.fields ?? [];
      if (headers.length === 0 || parsed.data.length === 0) {
        toast.warning(
          "Empty CSV",
          "CSV must have a header row and at least 1 data row.",
        );
        return;
      }

      const form = new FormData();
      form.append("file", file);
      form.append("kind", "csv_data");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      if (res.status === 401) {
        redirectToAuthWithDraft();
        return;
      }
      const data = (await res.json()) as {
        storagePath?: string;
        rowCount?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error("CSV upload failed", data.error ?? "Failed to upload CSV file.");
        return;
      }

      setCsvFileName(file.name);
      setCsvStoragePath(data.storagePath ?? `local/${file.name}`);
      setCsvHeaders(headers);
      setCsvRows(parsed.data.slice(0, 50));
      setCsvRowCount(data.rowCount ?? parsed.data.length);
      setPreviewRowIndex(0);

      const autoMap: Record<string, string> = {};
      for (const el of elements) {
        if (!el.placeholderKey) continue;
        const match = headers.find(
          (h) =>
            h.toLowerCase() === el.placeholderKey!.toLowerCase() ||
            (h.toLowerCase().includes("number") &&
              el.placeholderKey!.includes("number")) ||
            (h.toLowerCase().includes("name") &&
              el.placeholderKey!.includes("name")),
        );
        if (match) autoMap[el.placeholderKey] = match;
      }
      setColumnMapping(autoMap);
      setHasUnsavedChanges(true);
      toast.success(
        "CSV dataset loaded",
        `Loaded ${parsed.data.length} rows from ${file.name}.`,
      );
    } catch {
      toast.error("Network error", "Could not process CSV upload.");
    } finally {
      setBusyAction(null);
      e.target.value = "";
    }
  }

  function loadSampleRaceCsv() {
    const sampleRows = [
      {
        bib_number: "0101",
        runner_name: "WAVE A · ELENA ROSTOVA",
        rider_number: "101",
        rider_name: "ELITE WOMEN · E. ROSTOVA",
        award_rank: "1ST PLACE",
        winner_name: "ELENA ROSTOVA",
      },
      {
        bib_number: "0102",
        runner_name: "WAVE A · MARCUS VANCE",
        rider_number: "102",
        rider_name: "ELITE MEN · M. VANCE",
        award_rank: "2ND PLACE",
        winner_name: "MARCUS VANCE",
      },
      {
        bib_number: "0103",
        runner_name: "WAVE B · JONAS LINDQVIST-BERGMAN",
        rider_number: "103",
        rider_name: "MASTERS · J. LINDQVIST-BERGMAN",
        award_rank: "3RD PLACE",
        winner_name: "JONAS LINDQVIST-BERGMAN",
      },
    ];
    const headers = Object.keys(sampleRows[0]);
    setCsvFileName("sample-race-entries.csv");
    setCsvStoragePath("sample/sample-race-entries.csv");
    setCsvHeaders(headers);
    setCsvRows(sampleRows);
    setCsvRowCount(sampleRows.length);
    setPreviewRowIndex(0);
    const autoMap: Record<string, string> = {};
    for (const el of elements) {
      if (el.placeholderKey && headers.includes(el.placeholderKey)) {
        autoMap[el.placeholderKey] = el.placeholderKey;
      }
    }
    setColumnMapping(autoMap);
    setHasUnsavedChanges(true);
    toast.success(
      "Sample CSV loaded",
      "Loaded 3-row race dataset with shrink-to-fit stress test.",
    );
  }

  const priceBreakdown = useMemo(
    () =>
      calculateConfigurationPrice({
        parameterSchema: schema,
        pricingRule: bundle.pricingRule,
        discountTiers: bundle.discountTiers,
        materialMultiplier: material?.costMultiplier ?? 1,
        widthMm,
        heightMm,
        quantity,
      }),
    [schema, bundle, material, widthMm, heightMm, quantity],
  );

  const designDocument: DesignDocumentState = useMemo(
    () => ({
      mode,
      orientation,
      widthMm,
      heightMm,
      bleedMm: schema.defaultBleedMm,
      dpi: schema.targetDpi,
      printAreaBounds,
      backgroundColorHex,
      background,
      elements,
      uploadedArtwork,
      csvMerge:
        csvFileName && csvRows.length > 0
          ? {
              fileName: csvFileName,
              storagePath: csvStoragePath ?? `local/${csvFileName}`,
              rowCount: csvRowCount || csvRows.length,
              columnMapping,
              sampleRows: csvRows.slice(0, 50),
            }
          : undefined,
    }),
    [
      mode,
      orientation,
      widthMm,
      heightMm,
      schema.defaultBleedMm,
      schema.targetDpi,
      printAreaBounds,
      backgroundColorHex,
      background,
      elements,
      uploadedArtwork,
      csvFileName,
      csvRows,
      csvRowCount,
      csvStoragePath,
      columnMapping,
    ],
  );

  const activeVariableRow =
    csvRows.length > 0 ? csvRows[previewRowIndex % csvRows.length] : undefined;

  const previewSvgMarkup = useMemo(
    () =>
      showPreview
        ? renderDesignToSvg(designDocument, {
            includeBleed: false,
            showPrintGuides: false,
            variableRow: activeVariableRow,
            columnMapping,
          })
        : "",
    [showPreview, designDocument, activeVariableRow, columnMapping],
  );

  async function saveCurrentDesign(): Promise<string | null> {
    const saveRes = await fetch("/api/designs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        designId: savedDesignId,
        productId: bundle.product.id,
        templateId: bundle.templates[0]?.id,
        title: designTitle,
        configurationSnapshot: {
          productSlug: bundle.product.slug,
          productName: bundle.product.name,
          divisionName: bundle.division?.name ?? "",
          materialCode: material?.code ?? "std",
          materialName: material?.name ?? "Standard",
          widthMm,
          heightMm,
          orientation,
          quantity,
          totalIncVat: priceBreakdown.totalIncVat,
        },
        designState: designDocument,
      }),
    });
    const saveData = (await saveRes.json()) as {
      design?: { id: string };
      error?: string;
    };
    if (saveRes.status === 401) {
      redirectToAuthWithDraft();
      return null;
    }
    if (!saveRes.ok || !saveData.design) {
      toast.error(
        "Could not save design",
        saveData.error ?? "Please sign in to save designs and generate proofs.",
      );
      return null;
    }
    setSavedDesignId(saveData.design.id);
    setHasUnsavedChanges(false);
    return saveData.design.id;
  }

  async function handleSaveDesignOnly() {
    setBusyAction("Saving design...");
    try {
      const id = await saveCurrentDesign();
      if (id) {
        toast.success("Design saved", `"${designTitle}" saved to your account.`);
      }
    } catch {
      toast.error("Network error", "Could not save design right now.");
    } finally {
      setBusyAction(null);
    }
  }

  async function saveDesignAndGenerateProof() {
    setBusyAction("Saving design & generating proof...");
    try {
      const id = await saveCurrentDesign();
      if (!id) return;

      const proofRes = await fetch("/api/proofs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ savedDesignId: id }),
      });
      if (proofRes.status === 401) {
        redirectToAuthWithDraft();
        return;
      }
      const proofData = (await proofRes.json()) as {
        proof?: {
          id: string;
          version_number: number;
          version_label: string;
          status: ProofState["status"];
          preview_svg: string;
        };
        error?: string;
      };
      if (!proofRes.ok || !proofData.proof) {
        toast.error(
          "Proof generation failed",
          proofData.error ?? "Failed to create proof version.",
        );
        return;
      }

      setProofs((prev) => [
        {
          id: proofData.proof!.id,
          versionNumber: proofData.proof!.version_number,
          versionLabel: proofData.proof!.version_label,
          status: proofData.proof!.status,
          previewSvg: proofData.proof!.preview_svg,
        },
        ...prev,
      ]);
      setRightTab("proofs");
      toast.success(
        `Proof ${proofData.proof.version_label} generated`,
        "Review and approve your proof to unlock checkout and print files.",
      );
    } catch {
      toast.error("Network error", "Could not generate proof right now.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleProofAction(
    proofId: string,
    action: "approve" | "request_changes",
    notesValue?: string,
  ) {
    const resolvedNotes = notesValue ?? revisionNoteInput;
    setBusyAction(
      action === "approve" ? "Approving proof..." : "Logging revision request...",
    );
    try {
      const res = await fetch(`/api/proofs/${proofId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          notes:
            action === "request_changes"
              ? resolvedNotes
              : "Customer approved final digital proof.",
        }),
      });
      if (res.status === 401) {
        redirectToAuthWithDraft();
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error("Proof action failed", data.error ?? "Action failed.");
        return;
      }
      setProofs((prev) =>
        prev.map((p) =>
          p.id === proofId
            ? {
                ...p,
                status: action === "approve" ? "approved" : "changes_requested",
                revisionNotes:
                  action === "request_changes" ? resolvedNotes : null,
              }
            : p,
        ),
      );
      setRevisionNoteInput("");
      setConfirmProofAction(null);
      if (action === "approve") {
        toast.success(
          "Proof approved",
          "Approval Gate unlocked — proceed to checkout below.",
        );
      } else {
        toast.info(
          "Revision request logged",
          "Edit your design and generate the next proof version.",
        );
      }
    } catch {
      toast.error("Network error", "Could not update proof status.");
    } finally {
      setBusyAction(null);
    }
  }

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.includes(el.id)),
    [elements, selectedIds],
  );

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <DesignerToolbar
        bundles={bundles}
        selectedSlug={bundle.product.slug}
        onSwitchProduct={switchProduct}
        designTitle={designTitle}
        onTitleChange={(title) => {
          setDesignTitle(title);
          setHasUnsavedChanges(true);
        }}
        widthMm={widthMm}
        heightMm={heightMm}
        orientation={orientation}
        bleedMm={schema.defaultBleedMm}
        targetDpi={schema.targetDpi}
        canUndo={pastSnapshots.length > 0}
        canRedo={futureSnapshots.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        showPreview={showPreview}
        onTogglePreview={() => setShowPreview((prev) => !prev)}
        onSaveDesign={() => void handleSaveDesignOnly()}
        onGenerateProof={() => void saveDesignAndGenerateProof()}
        busyAction={busyAction}
        savedDesignId={savedDesignId}
        hasUnsavedChanges={hasUnsavedChanges}
      />

      {/* Main 3-Pane Responsive Editor Workspace */}
      <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1fr)_320px] xl:grid-cols-[auto_minmax(0,1fr)_340px]">
        {/* Left Sidebar */}
        <DesignerLeftSidebar
          activeSection={leftSection}
          onChangeSection={setLeftSection}
          elements={elements}
          selectedIds={selectedIds}
          templates={bundle.templates}
          supportsCsv={schema.supportsCsvVariableData}
          backgroundColorHex={backgroundColorHex}
          background={background}
          recentColors={recentColors}
          onChangeBackground={changeBackground}
          onChangeBackgroundSettings={changeBackgroundSettings}
          onCommitRecentColor={recordRecentColor}
          onBackgroundImageUpload={(e) => void handleBackgroundImageUpload(e)}
          onClearBackgroundImage={clearBackgroundImage}
          onAddTextPreset={(preset) => addTextElement(preset)}
          onAddShapePreset={(shapeType) => addShapeElement(shapeType)}
          onApplyTemplate={handleApplyTemplate}
          uploadedLogos={uploadedLogos}
          onPlaceLogo={(dataUrl, storagePath, fileName, aspectRatio) =>
            placeLogoElement(dataUrl, storagePath, fileName, undefined, aspectRatio)
          }
          onLogoUpload={(e) => void handleLogoUpload(e)}
          onLogoFileDrop={(file) => void uploadLogoFile(file)}
          onFinishedArtworkUpload={(e) => void handleFinishedArtworkUpload(e)}
          uploadedArtwork={uploadedArtwork}
          onSwitchToDesignerMode={() => setMode("designer")}
          csvHeaders={csvHeaders}
          csvRowCount={csvRowCount}
          csvRowsLength={csvRows.length}
          columnMapping={columnMapping}
          onChangeColumnMapping={(key, col) => {
            setColumnMapping((prev) => ({ ...prev, [key]: col }));
            setHasUnsavedChanges(true);
          }}
          onCsvUpload={(e) => void handleCsvUpload(e)}
          onLoadSampleCsv={loadSampleRaceCsv}
          busyAction={busyAction}
          onSelectLayer={handleSelectLayer}
          onReorderLayers={handleReorderLayers}
          onRenameLayer={handleRenameLayer}
          onToggleVisibility={handleToggleVisibility}
          onToggleLock={handleToggleLock}
          onDuplicateElement={(id) => handleDuplicateIds([id])}
          onDeleteElement={(id) => handleDeleteIds([id])}
        />

        {/* Center Canvas Workspace */}
        <DesignerCanvas
          widthMm={widthMm}
          heightMm={heightMm}
          bleedMm={schema.defaultBleedMm}
          printAreaBounds={printAreaBounds}
          backgroundColorHex={backgroundColorHex}
          background={background}
          mode={mode}
          uploadedArtwork={uploadedArtwork}
          elements={elements}
          selectedIds={selectedIds}
          onSelectIds={setSelectedIds}
          onStartTransform={handleStartTransform}
          onUpdateElementsTransient={handleUpdateElementsTransient}
          onUpdateElementCommit={updateElementCommit}
          onEndTransform={handleEndTransform}
          onDropSidebarPayload={handleDropSidebarPayload}
          onDropImageFile={handleDropImageFile}
          onDuplicateSelected={() => handleDuplicateIds(selectedIds)}
          onDeleteSelected={() => handleDeleteIds(selectedIds)}
          onBringForward={handleBringForward}
          onSendBackward={handleSendBackward}
          showPreview={showPreview}
          previewSvgMarkup={previewSvgMarkup}
          activeVariableRow={activeVariableRow}
          columnMapping={columnMapping}
          csvRowIndex={previewRowIndex}
          csvRowTotal={csvRows.length}
          onStepCsvRow={(delta) =>
            setPreviewRowIndex((prev) =>
              csvRows.length > 0
                ? (prev + delta + csvRows.length) % csvRows.length
                : 0,
            )
          }
          busyAction={busyAction}
        />

        {/* Right Properties & Proofs Inspector */}
        <DesignerPropertiesPanel
          rightTab={rightTab}
          onChangeRightTab={setRightTab}
          selectedElements={selectedElements}
          printAreaBounds={printAreaBounds}
          onUpdateElement={updateElementCommit}
          onAlignSelected={handleAlignSelected}
          onDistributeSelected={handleDistributeSelected}
          recentColors={recentColors}
          onCommitRecentColor={recordRecentColor}
          onDuplicateSelected={() => handleDuplicateIds(selectedIds)}
          onDeleteSelected={() => handleDeleteIds(selectedIds)}
          onToggleLock={handleToggleLock}
          onToggleVisibility={handleToggleVisibility}
          selectedLayerIndex={
            selectedElements.length === 1
              ? elements.findIndex((el) => el.id === selectedElements[0].id)
              : -1
          }
          totalLayers={elements.length}
          onBringToFront={handleBringToFront}
          onSendToBack={handleSendToBack}
          onBringForward={handleBringForward}
          onSendBackward={handleSendBackward}
          schema={schema}
          materials={bundle.materials}
          materialCode={materialCode}
          onChangeMaterial={(code) => {
            setMaterialCode(code);
            setHasUnsavedChanges(true);
          }}
          widthMm={widthMm}
          heightMm={heightMm}
          orientation={orientation}
          onChangeOrientation={handleOrientationChange}
          quantity={quantity}
          onChangeQuantity={(qty) => {
            setQuantity(qty);
            setHasUnsavedChanges(true);
          }}
          onChangeDimensions={handleDimensionsChange}
          priceBreakdown={priceBreakdown}
          proofs={proofs}
          revisionNoteInput={revisionNoteInput}
          onChangeRevisionNoteInput={setRevisionNoteInput}
          onGenerateNextProof={() => void saveDesignAndGenerateProof()}
          onOpenConfirmApprove={(proof) =>
            setConfirmProofAction({ proof, action: "approve" })
          }
          onOpenConfirmRevise={(proof) => {
            setModalRevisionNote(revisionNoteInput);
            setConfirmProofAction({ proof, action: "request_changes" });
          }}
          savedDesignId={savedDesignId}
          busyAction={busyAction}
        />
      </div>

      {/* Proof Approval / Revision Confirmation Modal */}
      <ConfirmDialog
        open={confirmProofAction?.action === "approve"}
        title={
          confirmProofAction
            ? `Approve Proof ${confirmProofAction.proof.versionLabel}?`
            : ""
        }
        description="Approving this proof unlocks checkout and locks this artwork version for production."
        confirmLabel="Approve Proof"
        tone="success"
        busy={Boolean(busyAction)}
        onCancel={() => setConfirmProofAction(null)}
        onConfirm={() => {
          if (confirmProofAction) {
            void handleProofAction(confirmProofAction.proof.id, "approve");
          }
        }}
      />

      <ConfirmDialog
        open={confirmProofAction?.action === "request_changes"}
        title={
          confirmProofAction
            ? `Request Revision on ${confirmProofAction.proof.versionLabel}?`
            : ""
        }
        description="Log notes for this proof version, update your canvas or artwork, and generate a new proof version."
        confirmLabel="Submit Revision Request"
        tone="warning"
        busy={Boolean(busyAction)}
        onCancel={() => setConfirmProofAction(null)}
        onConfirm={() => {
          if (confirmProofAction) {
            const trimmed = modalRevisionNote.trim();
            setRevisionNoteInput(trimmed);
            void handleProofAction(
              confirmProofAction.proof.id,
              "request_changes",
              trimmed,
            );
          }
        }}
      >
        <textarea
          rows={3}
          value={modalRevisionNote}
          onChange={(e) => setModalRevisionNote(e.target.value)}
          placeholder="Describe the changes needed..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
        />
      </ConfirmDialog>
    </div>
  );
}
