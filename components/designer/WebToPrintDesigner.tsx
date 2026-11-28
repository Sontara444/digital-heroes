"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileUp,
  ImagePlus,
  Layers,
  Lock,
  MessageSquareWarning,
  Plus,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
  Type,
} from "lucide-react";
import { clampElementToPrintArea, fitTextToBox } from "@/lib/domain/fitting";
import { renderDesignToSvg } from "@/lib/domain/svg-renderer";
import { calculateConfigurationPrice, formatCurrency } from "@/lib/domain/pricing";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";
import type {
  CanvasElement,
  DesignDocumentState,
  Orientation,
  PrintAreaBounds,
} from "@/types/domain";
import { Badge } from "@/components/ui/Badge";

export interface ProofState {
  id: string;
  versionNumber: number;
  versionLabel: string;
  status: "pending_review" | "changes_requested" | "approved";
  previewSvg: string;
  revisionNotes?: string | null;
}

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
  initialSavedDesign?: InitialSavedDesignData;
}

function buildInitialElements(
  bundle: ProductConfigurationBundle,
  bounds: PrintAreaBounds,
): CanvasElement[] {
  const template = bundle.templates[0];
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
      shrinkToFit: ph.shrinkToFit,
      minFontSizePt: ph.minFontSizePt,
      maxFontSizePt: ph.maxFontSizePt,
      minTrackingEm: ph.minTrackingEm,
      maxTrackingEm: ph.maxTrackingEm,
    };
    return clampElementToPrintArea(raw, bounds);
  });
}

export function WebToPrintDesigner({
  bundles,
  initialProductSlug,
  initialWidthMm,
  initialHeightMm,
  initialOrientation,
  initialMaterialCode,
  initialQuantity,
  initialSavedDesign,
}: WebToPrintDesignerProps) {
  const initialBundle =
    bundles.find((b) => b.product.slug === initialProductSlug) ?? bundles[0];
  const initialSchema = initialBundle.product.parameterSchema;

  const [selectedSlug, setSelectedSlug] = useState(initialBundle.product.slug);
  const bundle =
    bundles.find((b) => b.product.slug === selectedSlug) ?? bundles[0];
  const schema = bundle.product.parameterSchema;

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
  const [orientation, setOrientation] = useState<Orientation>(() =>
    initialOrientation &&
    initialSchema.allowedOrientations.includes(initialOrientation)
      ? initialOrientation
      : initialSchema.allowedOrientations[0] ?? "landscape",
  );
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

  const marginMm = Math.min(
    10,
    Math.max(3, Math.round(Math.min(widthMm, heightMm) * 0.08)),
  );
  const printAreaBounds: PrintAreaBounds = useMemo(
    () => ({
      xMm: marginMm,
      yMm: marginMm,
      widthMm: Math.max(10, widthMm - marginMm * 2),
      heightMm: Math.max(10, heightMm - marginMm * 2),
    }),
    [marginMm, widthMm, heightMm],
  );

  const [designTitle, setDesignTitle] = useState(
    initialSavedDesign?.title ?? `${initialBundle.product.name} Run`,
  );
  const [mode, setMode] = useState<"designer" | "upload">(
    initialSavedDesign?.designState.mode ?? "designer",
  );
  const [activeTab, setActiveTab] = useState<"edit" | "upload" | "csv" | "proof">(
    initialSavedDesign?.proofs?.some((p) => p.status === "changes_requested")
      ? "edit"
      : "edit",
  );
  const [backgroundColorHex, setBackgroundColorHex] = useState(
    initialSavedDesign?.designState.backgroundColorHex ?? "#FAF9F5",
  );
  const [elements, setElements] = useState<CanvasElement[]>(() => {
    if (initialSavedDesign?.designState.elements?.length) {
      return initialSavedDesign.designState.elements;
    }
    const initMargin = Math.min(
      10,
      Math.max(3, Math.round(Math.min(widthMm, heightMm) * 0.08)),
    );
    return buildInitialElements(initialBundle, {
      xMm: initMargin,
      yMm: initMargin,
      widthMm: Math.max(10, widthMm - initMargin * 2),
      heightMm: Math.max(10, heightMm - initMargin * 2),
    });
  });
  const [selectedElId, setSelectedElId] = useState<string | null>(
    elements[0]?.id ?? null,
  );
  const [showProofOverlay, setShowProofOverlay] = useState(false);

  // Finished artwork upload state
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
  const [proofs, setProofs] = useState<ProofState[]>(
    initialSavedDesign?.proofs ?? [],
  );
  const [revisionNoteInput, setRevisionNoteInput] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canvasSvgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    startXMm: number;
    startYMm: number;
  } | null>(null);

  function switchProduct(slug: string) {
    const next = bundles.find((b) => b.product.slug === slug);
    if (!next) return;
    const nextSchema = next.product.parameterSchema;
    const w = nextSchema.defaultWidthMm;
    const h = nextSchema.defaultHeightMm;
    const m = Math.min(10, Math.max(3, Math.round(Math.min(w, h) * 0.08)));
    const nextBounds: PrintAreaBounds = {
      xMm: m,
      yMm: m,
      widthMm: Math.max(10, w - m * 2),
      heightMm: Math.max(10, h - m * 2),
    };
    const nextEls = buildInitialElements(next, nextBounds);
    setSelectedSlug(slug);
    setWidthMm(w);
    setHeightMm(h);
    setOrientation(nextSchema.allowedOrientations[0] ?? "landscape");
    setMaterialCode(next.materials[0]?.code ?? "std");
    setQuantity(Math.max(nextSchema.minQuantity, 50));
    setElements(nextEls);
    setSelectedElId(nextEls[0]?.id ?? null);
    setDesignTitle(`${next.product.name} Run`);
    setSavedDesignId(null);
    setProofs([]);
    setStatusMessage(null);
    setErrorMessage(null);
  }

  const selectedElement =
    elements.find((el) => el.id === selectedElId) ?? null;

  function updateElement(id: string, patch: Partial<CanvasElement>) {
    setElements((prev) =>
      prev.map((el) =>
        el.id === id
          ? clampElementToPrintArea({ ...el, ...patch }, printAreaBounds)
          : el,
      ),
    );
  }

  function addTextElement() {
    const newEl = clampElementToPrintArea(
      {
        id: `txt-${Date.now()}`,
        kind: "text",
        text: "NEW PRINT TEXT",
        fontFamily: "sans",
        fontSizePt: 16,
        fontWeight: "bold",
        colorHex: "#18181B",
        align: "center",
        xMm: printAreaBounds.xMm + 4,
        yMm: printAreaBounds.yMm + 4,
        widthMm: Math.min(60, printAreaBounds.widthMm * 0.65),
        heightMm: Math.min(18, printAreaBounds.heightMm * 0.25),
        rotationDeg: 0,
        shrinkToFit: true,
        minFontSizePt: 6,
        maxFontSizePt: 36,
      },
      printAreaBounds,
    );
    setElements((prev) => [...prev, newEl]);
    setSelectedElId(newEl.id);
    setMode("designer");
  }

  function removeElement(id: string) {
    setElements((prev) => prev.filter((el) => el.id !== id));
    if (selectedElId === id) setSelectedElId(null);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setBusyAction("Uploading logo...");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "logo");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      const data = (await res.json()) as {
        dataUrl?: string;
        storagePath?: string;
        error?: string;
      };
      if (!res.ok || !data.dataUrl) {
        if (res.status === 401) {
          // Allow unauthenticated visitor preview via local FileReader
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") {
              placeLogoElement(reader.result);
            }
          };
          reader.readAsDataURL(file);
          return;
        }
        setErrorMessage(data.error ?? "Logo upload failed.");
        return;
      }
      placeLogoElement(data.dataUrl, data.storagePath);
    } finally {
      setBusyAction(null);
      e.target.value = "";
    }
  }

  function placeLogoElement(dataUrl: string, storagePath?: string) {
    const side = Math.min(
      32,
      printAreaBounds.widthMm * 0.4,
      printAreaBounds.heightMm * 0.4,
    );
    const logoEl = clampElementToPrintArea(
      {
        id: `logo-${Date.now()}`,
        kind: "logo",
        logoDataUrl: dataUrl,
        logoStoragePath: storagePath,
        xMm: printAreaBounds.xMm + 3,
        yMm: printAreaBounds.yMm + 3,
        widthMm: side,
        heightMm: side,
        rotationDeg: 0,
      },
      printAreaBounds,
    );
    setElements((prev) => [...prev, logoEl]);
    setSelectedElId(logoEl.id);
    setMode("designer");
  }

  async function handleFinishedArtworkUpload(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setBusyAction("Validating & uploading finished artwork...");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "finished_artwork");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      const data = (await res.json()) as {
        fileName?: string;
        fileFormat?: "pdf" | "svg" | "ai" | "png";
        fileSizeBytes?: number;
        storagePath?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Upload failed.");
        return;
      }
      setUploadedArtwork({
        fileName: data.fileName!,
        fileFormat: data.fileFormat!,
        fileSizeBytes: data.fileSizeBytes!,
        storagePath: data.storagePath!,
      });
      setMode("upload");
      setStatusMessage(`Finished artwork "${data.fileName}" verified & attached.`);
    } finally {
      setBusyAction(null);
      e.target.value = "";
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setBusyAction("Parsing CSV variable data...");
    try {
      const text = await file.text();
      const parsed = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
        transformHeader: (h) => h.trim(),
      });
      const headers = parsed.meta.fields ?? [];
      if (headers.length === 0 || parsed.data.length === 0) {
        setErrorMessage("CSV must have a header row and at least 1 data row.");
        return;
      }

      const form = new FormData();
      form.append("file", file);
      form.append("kind", "csv_data");
      const res = await fetch("/api/assets/upload", { method: "POST", body: form });
      const data = (await res.json()) as {
        storagePath?: string;
        rowCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Failed to upload CSV file.");
        return;
      }

      setCsvFileName(file.name);
      setCsvStoragePath(data.storagePath ?? `local/${file.name}`);
      setCsvHeaders(headers);
      setCsvRows(parsed.data.slice(0, 50));
      setCsvRowCount(data.rowCount ?? parsed.data.length);
      setPreviewRowIndex(0);

      // Auto-map matching placeholder keys
      const autoMap: Record<string, string> = {};
      for (const el of elements) {
        if (!el.placeholderKey) continue;
        const match = headers.find(
          (h) =>
            h.toLowerCase() === el.placeholderKey!.toLowerCase() ||
            h.toLowerCase().includes("number") && el.placeholderKey!.includes("number") ||
            h.toLowerCase().includes("name") && el.placeholderKey!.includes("name"),
        );
        if (match) autoMap[el.placeholderKey] = match;
      }
      setColumnMapping(autoMap);
      setStatusMessage(`Loaded ${parsed.data.length} CSV rows from ${file.name}.`);
    } finally {
      setBusyAction(null);
      e.target.value = "";
    }
  }

  function loadSampleRaceCsv() {
    const sampleRows = [
      { bib_number: "0101", runner_name: "WAVE A · ELENA ROSTOVA", rider_number: "101", rider_name: "ELITE WOMEN · E. ROSTOVA", award_rank: "1ST PLACE", winner_name: "ELENA ROSTOVA" },
      { bib_number: "0102", runner_name: "WAVE A · MARCUS VANCE", rider_number: "102", rider_name: "ELITE MEN · M. VANCE", award_rank: "2ND PLACE", winner_name: "MARCUS VANCE" },
      { bib_number: "0103", runner_name: "WAVE B · JONAS LINDQVIST-BERGMAN", rider_number: "103", rider_name: "MASTERS · J. LINDQVIST-BERGMAN", award_rank: "3RD PLACE", winner_name: "JONAS LINDQVIST-BERGMAN" },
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
    setStatusMessage("Loaded 3-row sample race CSV with shrink-to-fit stress test.");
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
      widthMm,
      heightMm,
      bleedMm: schema.defaultBleedMm,
      dpi: schema.targetDpi,
      printAreaBounds,
      backgroundColorHex,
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
      widthMm,
      heightMm,
      schema.defaultBleedMm,
      schema.targetDpi,
      printAreaBounds,
      backgroundColorHex,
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

  const liveProofSvg = useMemo(
    () =>
      renderDesignToSvg(designDocument, {
        includeBleed: false,
        showPrintGuides: false,
        variableRow: activeVariableRow,
        columnMapping,
      }),
    [designDocument, activeVariableRow, columnMapping],
  );

  function handleCanvasPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const drag = dragStateRef.current;
    const svg = canvasSvgRef.current;
    if (!drag || !svg) return;
    const rect = svg.getBoundingClientRect();
    const mmPerPxX = widthMm / Math.max(1, rect.width);
    const mmPerPxY = heightMm / Math.max(1, rect.height);
    const dxMm = (e.clientX - drag.startClientX) * mmPerPxX;
    const dyMm = (e.clientY - drag.startClientY) * mmPerPxY;
    updateElement(drag.id, {
      xMm: drag.startXMm + dxMm,
      yMm: drag.startYMm + dyMm,
    });
  }

  async function saveDesignAndGenerateProof() {
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyAction("Saving design & generating versioned proof...");
    try {
      const saveRes = await fetch("/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
      if (!saveRes.ok || !saveData.design) {
        setErrorMessage(
          saveData.error ?? "Please sign in to save designs and generate proofs.",
        );
        return;
      }

      setSavedDesignId(saveData.design.id);

      const proofRes = await fetch("/api/proofs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ savedDesignId: saveData.design.id }),
      });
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
        setErrorMessage(proofData.error ?? "Failed to create proof version.");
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
      setActiveTab("proof");
      setStatusMessage(
        `Saved design and generated Proof ${proofData.proof.version_label}. Review & approve to unlock checkout and print files.`,
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function generateNextProofVersion() {
    if (!savedDesignId) {
      await saveDesignAndGenerateProof();
      return;
    }
    setErrorMessage(null);
    setBusyAction("Generating next proof version...");
    try {
      const proofRes = await fetch("/api/proofs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ savedDesignId }),
      });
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
        setErrorMessage(proofData.error ?? "Could not create next proof.");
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
      setStatusMessage(`Generated Proof ${proofData.proof.version_label}.`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleProofAction(
    proofId: string,
    action: "approve" | "request_changes",
  ) {
    setErrorMessage(null);
    setBusyAction(
      action === "approve" ? "Logging approval..." : "Logging revision request...",
    );
    try {
      const res = await fetch(`/api/proofs/${proofId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          notes:
            action === "request_changes"
              ? revisionNoteInput
              : "Customer approved final digital proof.",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error ?? "Action failed.");
        return;
      }
      setProofs((prev) =>
        prev.map((p) =>
          p.id === proofId
            ? {
                ...p,
                status: action === "approve" ? "approved" : "changes_requested",
                revisionNotes:
                  action === "request_changes" ? revisionNoteInput : null,
              }
            : p,
        ),
      );
      setRevisionNoteInput("");
      setStatusMessage(
        action === "approve"
          ? "Proof approved! Approval Gate unlocked — proceed to checkout."
          : "Change request logged. Edit your design and generate the next proof version.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  const latestProof = proofs[0] ?? null;
  const approvedProof = proofs.find((p) => p.status === "approved") ?? null;

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select product"
            value={bundle.product.slug}
            onChange={(e) => switchProduct(e.target.value)}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900"
          >
            {bundles.map((b) => (
              <option key={b.product.id} value={b.product.slug}>
                {b.division?.name} — {b.product.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={designTitle}
            onChange={(e) => setDesignTitle(e.target.value)}
            aria-label="Design title"
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
          />

          <Badge tone="neutral">
            {widthMm} × {heightMm} mm · {schema.defaultBleedMm}mm Bleed ·{" "}
            {schema.targetDpi} DPI
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowProofOverlay((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
              showProofOverlay
                ? "border-gray-900 bg-gray-900 text-white"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {showProofOverlay ? "Editing Guides" : "Preview Proof"}
          </button>

          <button
            type="button"
            onClick={saveDesignAndGenerateProof}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#B85D3B] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#9E4E30] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {busyAction ? busyAction : "Save & Generate Proof"}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {errorMessage}
        </div>
      )}
      {statusMessage && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {statusMessage}
        </div>
      )}

      {/* Main Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Interactive Constrained Canvas / Live Proof */}
        <div className="lg:col-span-7">
          <div className="rounded-lg border border-gray-200 bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-mono text-zinc-600">
                <Lock className="h-3.5 w-3.5 text-[#C84B1F]" />
                <span>
                  Print-area locked: {printAreaBounds.widthMm} ×{" "}
                  {printAreaBounds.heightMm} mm safe zone
                </span>
              </div>
              {activeVariableRow && (
                <div className="flex items-center gap-2 font-mono">
                  <span className="text-zinc-500">
                    Row {(previewRowIndex % csvRows.length) + 1}/{csvRows.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewRowIndex((i) => i + 1)}
                    className="rounded border border-zinc-300 px-2 py-0.5 text-[11px] font-semibold hover:border-zinc-950"
                  >
                    Next Row →
                  </button>
                </div>
              )}
            </div>

            {showProofOverlay || activeTab === "proof" ? (
              <div className="flex min-h-[340px] items-center justify-center rounded-xl border border-zinc-200 bg-[#F4F2ED] p-6">
                <div
                  className="max-h-[440px] w-full max-w-[520px] overflow-hidden rounded shadow-md [&_svg]:h-auto [&_svg]:w-full"
                  dangerouslySetInnerHTML={{
                    __html: latestProof?.previewSvg ?? liveProofSvg,
                  }}
                />
              </div>
            ) : (
              <div className="flex min-h-[340px] items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-[#F4F2ED] p-6">
                <svg
                  ref={canvasSvgRef}
                  viewBox={`0 0 ${widthMm} ${heightMm}`}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={() => {
                    dragStateRef.current = null;
                  }}
                  onPointerLeave={() => {
                    dragStateRef.current = null;
                  }}
                  className="max-h-[440px] w-full max-w-[520px] touch-none select-none rounded shadow-md"
                  style={{ backgroundColor: backgroundColorHex }}
                >
                  {/* Safe Printable Zone Guide */}
                  <rect
                    x={printAreaBounds.xMm}
                    y={printAreaBounds.yMm}
                    width={printAreaBounds.widthMm}
                    height={printAreaBounds.heightMm}
                    fill="none"
                    stroke="#C84B1F"
                    strokeWidth={0.5}
                    strokeDasharray="2 1.5"
                  />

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
                        strokeWidth={0.6}
                      />
                      <text
                        x={widthMm / 2}
                        y={heightMm / 2}
                        textAnchor="middle"
                        fontSize={4.2}
                        fontWeight="bold"
                        fill="#18181B"
                      >
                        {uploadedArtwork.fileName} ({uploadedArtwork.fileFormat.toUpperCase()})
                      </text>
                    </g>
                  ) : (
                    elements.map((el) => {
                      const isSelected = el.id === selectedElId;
                      const cx = el.xMm + el.widthMm / 2;
                      const cy = el.yMm + el.heightMm / 2;
                      const transform =
                        el.rotationDeg !== 0
                          ? `rotate(${el.rotationDeg} ${cx} ${cy})`
                          : undefined;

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

                      const fitted =
                        el.kind === "text"
                          ? fitTextToBox({
                              text: displayText,
                              boxWidthMm: el.widthMm,
                              boxHeightMm: el.heightMm,
                              fontFamily: el.fontFamily,
                              minFontSizePt: el.minFontSizePt,
                              maxFontSizePt: el.maxFontSizePt ?? el.fontSizePt,
                              preferredFontSizePt: el.fontSizePt,
                              shrinkToFit: el.shrinkToFit ?? true,
                              minTrackingEm: el.minTrackingEm,
                              maxTrackingEm: el.maxTrackingEm,
                            })
                          : null;

                      const fontSizeMm = fitted
                        ? fitted.fontSizePt * (25.4 / 72)
                        : 4;
                      const lineStepMm = fontSizeMm * 1.18;
                      const totalH = (fitted?.lines.length ?? 1) * lineStepMm;
                      const startY =
                        el.yMm + (el.heightMm - totalH) / 2 + fontSizeMm * 0.85;

                      const anchor =
                        el.align === "left"
                          ? "start"
                          : el.align === "right"
                            ? "end"
                            : "middle";
                      const anchorX =
                        el.align === "left"
                          ? el.xMm + 1
                          : el.align === "right"
                            ? el.xMm + el.widthMm - 1
                            : el.xMm + el.widthMm / 2;

                      return (
                        <g
                          key={el.id}
                          transform={transform}
                          className="cursor-move"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedElId(el.id);
                            dragStateRef.current = {
                              id: el.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startXMm: el.xMm,
                              startYMm: el.yMm,
                            };
                          }}
                        >
                          <rect
                            x={el.xMm}
                            y={el.yMm}
                            width={el.widthMm}
                            height={el.heightMm}
                            fill="transparent"
                            stroke={isSelected ? "#2563EB" : "rgba(24,24,27,0.18)"}
                            strokeWidth={isSelected ? 0.7 : 0.3}
                            strokeDasharray={isSelected ? undefined : "1 1"}
                          />
                          {el.kind === "logo" && el.logoDataUrl ? (
                            <image
                              href={el.logoDataUrl}
                              x={el.xMm}
                              y={el.yMm}
                              width={el.widthMm}
                              height={el.heightMm}
                              preserveAspectRatio="xMidYMid meet"
                            />
                          ) : (
                            fitted && (
                              <text
                                fontSize={fontSizeMm}
                                fontWeight={el.fontWeight === "bold" ? 700 : 400}
                                fontFamily={
                                  el.fontFamily === "mono"
                                    ? "monospace"
                                    : "sans-serif"
                                }
                                letterSpacing={`${fitted.letterSpacingEm}em`}
                                fill={el.colorHex ?? "#18181B"}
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
                            )
                          )}
                        </g>
                      );
                    })
                  )}
                </svg>
              </div>
            )}
          </div>
        </div>

        {/* Right: Mode Tabs & Inspector */}
        <div className="space-y-4 lg:col-span-5">
          <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#DCD7CC] bg-[#FAF9F5] p-1.5">
            {(
              [
                { id: "edit", label: "Canvas", icon: Layers },
                { id: "upload", label: "Upload", icon: FileUp },
                { id: "csv", label: "CSV Data", icon: FileSpreadsheet },
                { id: "proof", label: `Proof (${proofs.length})`, icon: ShieldCheck },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? "bg-zinc-950 text-white"
                      : "text-zinc-700 hover:bg-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "edit" && (
            <div className="space-y-4 rounded-2xl border border-[#DCD7CC] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={addTextElement}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-[#FAF9F5] px-3 py-1.5 text-xs font-semibold hover:border-zinc-950"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Text
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-[#FAF9F5] px-3 py-1.5 text-xs font-semibold hover:border-zinc-950">
                    <ImagePlus className="h-3.5 w-3.5" />
                    Upload Logo
                    <input
                      type="file"
                      accept=".png,.svg,.jpg,.jpeg"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 font-mono text-[11px] text-zinc-600">
                  Base
                  <input
                    type="color"
                    value={backgroundColorHex}
                    onChange={(e) => setBackgroundColorHex(e.target.value)}
                    className="h-7 w-7 cursor-pointer rounded border border-zinc-300"
                  />
                </label>
              </div>

              {selectedElement ? (
                <div className="space-y-3 border-t border-zinc-100 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-zinc-700">
                      <Type className="h-3.5 w-3.5 text-[#C84B1F]" />
                      {selectedElement.kind === "logo" ? "Logo Layer" : "Text Layer"}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeElement(selectedElement.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>

                  {selectedElement.kind === "text" && (
                    <>
                      <input
                        type="text"
                        value={selectedElement.text ?? ""}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            text: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium"
                      />

                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={selectedElement.fontFamily ?? "sans"}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              fontFamily: e.target.value as CanvasElement["fontFamily"],
                            })
                          }
                          className="rounded-lg border border-zinc-300 px-2 py-1.5 text-xs font-semibold"
                        >
                          <option value="display">Display</option>
                          <option value="sans">Sans</option>
                          <option value="mono">Mono</option>
                        </select>

                        <input
                          type="number"
                          min={6}
                          max={120}
                          value={selectedElement.fontSizePt ?? 16}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              fontSizePt: Number(e.target.value),
                              maxFontSizePt: Number(e.target.value),
                            })
                          }
                          className="rounded-lg border border-zinc-300 px-2 py-1.5 font-mono text-xs"
                          title="Target Font Size (pt)"
                        />

                        <input
                          type="color"
                          value={selectedElement.colorHex ?? "#18181B"}
                          onChange={(e) =>
                            updateElement(selectedElement.id, {
                              colorHex: e.target.value,
                            })
                          }
                          className="h-8 w-full cursor-pointer rounded border border-zinc-300"
                        />
                      </div>
                    </>
                  )}

                  <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                    <label className="block">
                      <span className="text-zinc-500">X (mm)</span>
                      <input
                        type="number"
                        value={selectedElement.xMm}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            xMm: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full rounded border border-zinc-300 px-2 py-1"
                      />
                    </label>
                    <label className="block">
                      <span className="text-zinc-500">Y (mm)</span>
                      <input
                        type="number"
                        value={selectedElement.yMm}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            yMm: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full rounded border border-zinc-300 px-2 py-1"
                      />
                    </label>
                    <label className="block">
                      <span className="text-zinc-500">Width (mm)</span>
                      <input
                        type="number"
                        value={selectedElement.widthMm}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            widthMm: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full rounded border border-zinc-300 px-2 py-1"
                      />
                    </label>
                    <label className="block">
                      <span className="text-zinc-500">Height (mm)</span>
                      <input
                        type="number"
                        value={selectedElement.heightMm}
                        onChange={(e) =>
                          updateElement(selectedElement.id, {
                            heightMm: Number(e.target.value),
                          })
                        }
                        className="mt-1 w-full rounded border border-zinc-300 px-2 py-1"
                      />
                    </label>
                  </div>

                  <label className="flex items-center gap-2 font-mono text-xs text-zinc-600">
                    <RotateCw className="h-3.5 w-3.5" />
                    Rotate ({selectedElement.rotationDeg}°)
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={selectedElement.rotationDeg}
                      onChange={(e) =>
                        updateElement(selectedElement.id, {
                          rotationDeg: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-[#C84B1F]"
                    />
                  </label>
                </div>
              ) : (
                <p className="py-4 text-center text-xs text-zinc-500">
                  Click any element on the canvas to edit or drag within the safe
                  printable zone.
                </p>
              )}
            </div>
          )}

          {activeTab === "upload" && (
            <div className="rounded-2xl border border-[#DCD7CC] bg-white p-5">
              <h3 className="text-sm font-bold text-zinc-950">
                Upload Finished Artwork (PDF, SVG, AI, PNG)
              </h3>
              <p className="mt-1 text-xs text-zinc-600">
                Already have press-ready files? Upload directly instead of building in
                the canvas editor.
              </p>

              <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-[#FAF9F5] p-6 text-center transition hover:border-[#C84B1F]">
                <FileUp className="h-7 w-7 text-[#C84B1F]" />
                <span className="mt-2 text-xs font-semibold text-zinc-900">
                  Choose PDF, SVG, AI, or PNG (max 25 MB)
                </span>
                <input
                  type="file"
                  accept=".pdf,.svg,.ai,.png"
                  onChange={handleFinishedArtworkUpload}
                  className="hidden"
                />
              </label>

              {uploadedArtwork && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  <p className="font-bold">{uploadedArtwork.fileName}</p>
                  <p className="font-mono">
                    Format: {uploadedArtwork.fileFormat.toUpperCase()} ·{" "}
                    {Math.round(uploadedArtwork.fileSizeBytes / 1024)} KB
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedArtwork(undefined);
                      setMode("designer");
                    }}
                    className="mt-2 text-xs font-semibold underline"
                  >
                    Switch back to in-browser designer
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "csv" && (
            <div className="space-y-4 rounded-2xl border border-[#DCD7CC] bg-white p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950">
                    CSV Variable-Data Merge
                  </h3>
                  <p className="mt-1 text-xs text-zinc-600">
                    Server engine outputs one fitted artwork file per CSV row.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadSampleRaceCsv}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 font-mono text-[11px] font-semibold hover:border-zinc-950"
                >
                  Load Sample CSV
                </button>
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-[#FAF9F5] p-4 text-center hover:border-[#C84B1F]">
                <FileSpreadsheet className="h-5 w-5 text-[#C84B1F]" />
                <span className="mt-1.5 text-xs font-semibold">
                  Upload .csv roster / numbering sheet
                </span>
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </label>

              {csvHeaders.length > 0 && (
                <div className="space-y-2 border-t border-zinc-100 pt-3">
                  <p className="font-mono text-xs font-semibold text-zinc-700">
                    Map CSV Columns ({csvRowCount || csvRows.length} total rows):
                  </p>
                  {elements
                    .filter((el) => el.placeholderKey)
                    .map((el) => (
                      <div
                        key={el.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-mono text-zinc-600">
                          {el.placeholderKey}
                        </span>
                        <select
                          value={columnMapping[el.placeholderKey!] ?? ""}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [el.placeholderKey!]: e.target.value,
                            }))
                          }
                          className="rounded border border-zinc-300 px-2 py-1 font-mono text-xs"
                        >
                          <option value="">(Static text)</option>
                          {csvHeaders.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "proof" && (
            <div className="space-y-4 rounded-2xl border border-[#DCD7CC] bg-white p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-zinc-950">
                  Versioned Proof &amp; Approval Gate
                </h3>
                <button
                  type="button"
                  onClick={generateNextProofVersion}
                  disabled={Boolean(busyAction)}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-semibold hover:border-zinc-950"
                >
                  + New Version
                </button>
              </div>

              {proofs.length === 0 ? (
                <p className="text-xs text-zinc-600">
                  Click <strong>Save &amp; Generate Proof</strong> above to create Proof{" "}
                  <span className="font-mono">v1</span>. Print-ready production files
                  remain locked until a proof version is approved.
                </p>
              ) : (
                <div className="space-y-3">
                  {proofs.map((proof) => (
                    <div
                      key={proof.id}
                      className="rounded-xl border border-zinc-200 bg-[#FAF9F5] p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-zinc-950">
                          Proof {proof.versionLabel}
                        </span>
                        <Badge
                          tone={
                            proof.status === "approved"
                              ? "success"
                              : proof.status === "changes_requested"
                                ? "warning"
                                : "accent"
                          }
                        >
                          {proof.status.replace("_", " ")}
                        </Badge>
                      </div>

                      {proof.revisionNotes && (
                        <p className="mt-2 font-mono text-xs text-amber-800">
                          Note: {proof.revisionNotes}
                        </p>
                      )}

                      {proof.status === "pending_review" && (
                        <div className="mt-3 space-y-2">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleProofAction(proof.id, "approve")}
                              disabled={Boolean(busyAction)}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve Proof {proof.versionLabel}
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={revisionNoteInput}
                              onChange={(e) => setRevisionNoteInput(e.target.value)}
                              placeholder="Revision notes (if requesting changes)..."
                              className="flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleProofAction(proof.id, "request_changes")
                              }
                              disabled={Boolean(busyAction)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900"
                            >
                              <MessageSquareWarning className="h-3.5 w-3.5" />
                              Revise
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Checkout Gate Card */}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-600">
                Order Total ({quantity} units)
              </span>
              <span className="text-lg font-semibold text-gray-900">
                {formatCurrency(priceBreakdown.totalIncVat)}
              </span>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {approvedProof
                ? `Proof ${approvedProof.versionLabel} approved — ready for checkout.`
                : "Approve a proof version to unlock checkout and print files."}
            </p>
            {approvedProof && savedDesignId ? (
              <Link
                href={`/checkout?designId=${savedDesignId}&proofId=${approvedProof.id}&qty=${quantity}&mat=${encodeURIComponent(
                  material?.code ?? "std",
                )}&w=${widthMm}&h=${heightMm}`}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-md bg-[#B85D3B] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9E4E30]"
              >
                Proceed to Checkout
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="mt-4 flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-4 py-2.5 text-xs font-medium text-gray-400"
              >
                <Lock className="h-3.5 w-3.5" />
                Approve Proof to Unlock Checkout
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
