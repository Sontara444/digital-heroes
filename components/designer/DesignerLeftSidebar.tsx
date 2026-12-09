"use client";

import { useState, type ChangeEvent } from "react";
import {
  CheckCircle2,
  Circle,
  FileSpreadsheet,
  FileUp,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Loader2,
  Minus,
  Palette,
  Shapes,
  Square,
  Type,
} from "lucide-react";
import { DesignerLayersPanel } from "@/components/designer/DesignerLayersPanel";
import type { CanvasElement, ProductTemplate } from "@/types/domain";

export type LeftSidebarSection =
  | "text"
  | "uploads"
  | "shapes"
  | "background"
  | "templates"
  | "layers"
  | "csv";

export interface UploadedLogoAsset {
  dataUrl: string;
  storagePath?: string;
  fileName: string;
  aspectRatio?: number;
}

export interface TextPresetPayload {
  kind: "text";
  label: string;
  text: string;
  fontSizePt: number;
  fontWeight: "normal" | "bold";
  fontFamily: "display" | "sans" | "mono";
}

export interface ShapePresetPayload {
  kind: "shape";
  shapeType: "rect" | "circle" | "line";
  label: string;
}

const TEXT_PRESETS: TextPresetPayload[] = [
  {
    kind: "text",
    label: "Add heading",
    text: "BOLD HEADLINE",
    fontSizePt: 22,
    fontWeight: "bold",
    fontFamily: "display",
  },
  {
    kind: "text",
    label: "Add subheading",
    text: "Product tagline or subhead",
    fontSizePt: 14,
    fontWeight: "bold",
    fontFamily: "sans",
  },
  {
    kind: "text",
    label: "Add body text",
    text: "Custom print details or serial text",
    fontSizePt: 10,
    fontWeight: "normal",
    fontFamily: "sans",
  },
];

const BACKGROUND_SWATCHES = [
  "#FFFFFF",
  "#FAF9F5",
  "#F1F5F9",
  "#E2E8F0",
  "#0F172A",
  "#18181B",
  "#C84B1F",
  "#2563EB",
  "#059669",
  "#D97706",
];

interface DesignerLeftSidebarProps {
  activeSection: LeftSidebarSection;
  onChangeSection: (section: LeftSidebarSection) => void;
  elements: CanvasElement[];
  selectedIds: string[];
  templates: ProductTemplate[];
  supportsCsv: boolean;
  backgroundColorHex: string;
  onChangeBackground: (hex: string) => void;
  onAddTextPreset: (preset: TextPresetPayload) => void;
  onAddShapePreset: (shapeType: "rect" | "circle" | "line") => void;
  onApplyTemplate: (template: ProductTemplate) => void;
  uploadedLogos: UploadedLogoAsset[];
  onPlaceLogo: (
    dataUrl: string,
    storagePath?: string,
    fileName?: string,
    aspectRatio?: number,
  ) => void;
  onLogoUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onLogoFileDrop?: (file: File) => void;
  onFinishedArtworkUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  uploadedArtwork?: {
    fileName: string;
    fileFormat: "pdf" | "svg" | "ai" | "png";
    fileSizeBytes: number;
  };
  onSwitchToDesignerMode: () => void;
  csvHeaders: string[];
  csvRowCount: number;
  csvRowsLength: number;
  columnMapping: Record<string, string>;
  onChangeColumnMapping: (placeholderKey: string, column: string) => void;
  onCsvUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onLoadSampleCsv: () => void;
  busyAction: string | null;
  onSelectLayer: (id: string, additive: boolean) => void;
  onReorderLayers: (fromIndex: number, toIndex: number) => void;
  onRenameLayer: (id: string, name: string) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDuplicateElement: (id: string) => void;
  onDeleteElement: (id: string) => void;
}

const RAIL_ITEMS: Array<{
  id: LeftSidebarSection;
  label: string;
  icon: typeof Type;
}> = [
  { id: "text", label: "Text", icon: Type },
  { id: "uploads", label: "Uploads", icon: ImagePlus },
  { id: "shapes", label: "Shapes", icon: Shapes },
  { id: "background", label: "Canvas", icon: Palette },
  { id: "templates", label: "Templates", icon: LayoutTemplate },
  { id: "layers", label: "Layers", icon: Layers },
  { id: "csv", label: "CSV", icon: FileSpreadsheet },
];

export function DesignerLeftSidebar({
  activeSection,
  onChangeSection,
  elements,
  selectedIds,
  templates,
  supportsCsv,
  backgroundColorHex,
  onChangeBackground,
  onAddTextPreset,
  onAddShapePreset,
  onApplyTemplate,
  uploadedLogos,
  onPlaceLogo,
  onLogoUpload,
  onLogoFileDrop,
  onFinishedArtworkUpload,
  uploadedArtwork,
  onSwitchToDesignerMode,
  csvHeaders,
  csvRowCount,
  csvRowsLength,
  columnMapping,
  onChangeColumnMapping,
  onCsvUpload,
  onLoadSampleCsv,
  busyAction,
  onSelectLayer,
  onReorderLayers,
  onRenameLayer,
  onToggleVisibility,
  onToggleLock,
  onDuplicateElement,
  onDeleteElement,
}: DesignerLeftSidebarProps) {
  const [isLogoDropOver, setIsLogoDropOver] = useState(false);

  return (
    <aside
      aria-label="Design tools"
      className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:flex-row"
    >
      {/* Icon Rail */}
      <nav
        aria-label="Tool categories"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 p-1.5 lg:w-16 lg:flex-col lg:border-r lg:border-b-0"
      >
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeSection(item.id)}
              aria-pressed={active}
              className={`flex shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-2 text-[10px] font-medium transition-colors lg:w-full lg:px-1 ${
                active
                  ? "bg-white text-brand-600 shadow-xs ring-1 ring-slate-200"
                  : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Tool Drawer */}
      <div className="min-w-0 flex-1 overflow-y-auto p-3.5 lg:max-h-[700px] lg:w-64">
        {activeSection === "text" && (
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Typography</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Click or drag onto the canvas. Double-click text on the canvas to edit inline.
              </p>
            </div>
            <div className="space-y-2">
              {TEXT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      "application/x-dh-element",
                      JSON.stringify(preset),
                    );
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  onClick={() => onAddTextPreset(preset)}
                  className="flex w-full cursor-grab items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/30 active:cursor-grabbing"
                >
                  <div>
                    <p
                      className={
                        preset.fontWeight === "bold"
                          ? "text-xs font-bold text-slate-900"
                          : "text-xs font-normal text-slate-800"
                      }
                    >
                      {preset.label}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                      {preset.fontSizePt}pt · {preset.fontFamily}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-brand-600">+ Add</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSection === "uploads" && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Upload Logo</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Upload PNG, JPG, JPEG, SVG, or WebP logos — or drop files directly onto the canvas.
              </p>
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                  setIsLogoDropOver(true);
                }}
                onDragLeave={() => setIsLogoDropOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsLogoDropOver(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped && onLogoFileDrop) {
                    onLogoFileDrop(dropped);
                  }
                }}
                className={`mt-2.5 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-4 text-center transition-colors ${
                  isLogoDropOver
                    ? "border-brand-500 bg-brand-50/40"
                    : "border-slate-300 bg-slate-50 hover:border-brand-500 hover:bg-brand-50/20"
                }`}
              >
                {busyAction === "Uploading logo..." ? (
                  <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
                ) : (
                  <ImagePlus className="h-5 w-5 text-brand-600" />
                )}
                <span className="mt-1.5 text-xs font-semibold text-brand-700">
                  {busyAction === "Uploading logo..."
                    ? "Uploading logo..."
                    : "Upload Logo"}
                </span>
                <span className="mt-0.5 text-[10px] text-slate-500">
                  PNG, JPG, JPEG, SVG, WebP
                </span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,.webp"
                  disabled={Boolean(busyAction)}
                  onChange={onLogoUpload}
                  className="hidden"
                />
              </label>

              {uploadedLogos.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1.5 text-[11px] font-medium text-slate-600">
                    Click or drag onto canvas
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {uploadedLogos.map((asset, idx) => (
                      <button
                        key={`${asset.fileName}-${idx}`}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            "application/x-dh-element",
                            JSON.stringify({
                              kind: "logo",
                              dataUrl: asset.dataUrl,
                              storagePath: asset.storagePath,
                              fileName: asset.fileName,
                              aspectRatio: asset.aspectRatio,
                            }),
                          );
                          e.dataTransfer.effectAllowed = "copy";
                        }}
                        onClick={() =>
                          onPlaceLogo(
                            asset.dataUrl,
                            asset.storagePath,
                            asset.fileName,
                            asset.aspectRatio,
                          )
                        }
                        className="group flex flex-col items-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5 transition hover:border-brand-400"
                        title={asset.fileName}
                      >
                        <div className="flex h-12 w-full items-center justify-center rounded bg-slate-50 p-1">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={asset.dataUrl}
                            alt={asset.fileName}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <span className="mt-1 w-full truncate text-[10px] text-slate-600">
                          {asset.fileName}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Finished press file
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Have print-ready PDF, SVG, AI, or PNG? Attach it directly instead of layer editing.
              </p>
              <label className="mt-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
                {busyAction === "Uploading artwork..." ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
                ) : (
                  <FileUp className="h-3.5 w-3.5 text-brand-600" />
                )}
                <span>
                  {busyAction === "Uploading artwork..."
                    ? "Uploading file..."
                    : "Upload finished PDF/SVG/AI/PNG"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.svg,.ai,.png"
                  disabled={Boolean(busyAction)}
                  onChange={onFinishedArtworkUpload}
                  className="hidden"
                />
              </label>

              {uploadedArtwork && (
                <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate">{uploadedArtwork.fileName}</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px]">
                    {uploadedArtwork.fileFormat.toUpperCase()} ·{" "}
                    {Math.round(uploadedArtwork.fileSizeBytes / 1024)} KB
                  </p>
                  <button
                    type="button"
                    onClick={onSwitchToDesignerMode}
                    className="mt-1.5 font-medium underline"
                  >
                    Switch back to canvas layers
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {activeSection === "shapes" && (
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Shapes &amp; dividers</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Click or drag shapes onto the print zone. Vector SVG crispness is preserved at export DPI.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { shapeType: "rect", label: "Rectangle", icon: Square },
                  { shapeType: "circle", label: "Circle", icon: Circle },
                  { shapeType: "line", label: "Line", icon: Minus },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.shapeType}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "application/x-dh-element",
                        JSON.stringify({ kind: "shape", shapeType: item.shapeType }),
                      );
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => onAddShapePreset(item.shapeType)}
                    className="flex cursor-grab flex-col items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs font-medium text-slate-800 transition-colors hover:border-brand-300 hover:bg-brand-50/30 active:cursor-grabbing"
                  >
                    <Icon className="h-5 w-5 text-slate-700" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeSection === "background" && (
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Background fill</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Extends cleanly into full bleed on press outputs.
              </p>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {BACKGROUND_SWATCHES.map((hex) => {
                const active = backgroundColorHex.toUpperCase() === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeBackground(hex)}
                    aria-label={`Set background ${hex}`}
                    title={hex}
                    className={`h-8 w-full rounded-lg border transition-transform hover:scale-105 ${
                      active
                        ? "border-brand-500 ring-2 ring-brand-500/30"
                        : "border-slate-300"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
            <label className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span>Custom hex color</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-slate-500">
                  {backgroundColorHex.toUpperCase()}
                </span>
                <input
                  type="color"
                  aria-label="Background color"
                  value={backgroundColorHex}
                  onChange={(e) => onChangeBackground(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-slate-300 bg-white"
                />
              </span>
            </label>
          </div>
        )}

        {activeSection === "templates" && (
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">Product templates</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Apply a pre-configured safe-zone template to your canvas.
              </p>
            </div>
            <div className="space-y-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/30"
                >
                  <p className="text-xs font-semibold text-slate-900">{tpl.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {tpl.trimWidthMm} × {tpl.trimHeightMm} mm · {tpl.orientation}
                  </p>
                  <p className="mt-1 text-[11px] text-brand-600">
                    Apply {tpl.placeholders.length} editable placeholder
                    {tpl.placeholders.length === 1 ? "" : "s"} →
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSection === "layers" && (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-900">Layers</h2>
            <DesignerLayersPanel
              elements={elements}
              selectedIds={selectedIds}
              onSelect={onSelectLayer}
              onReorder={onReorderLayers}
              onRename={onRenameLayer}
              onToggleVisibility={onToggleVisibility}
              onToggleLock={onToggleLock}
              onDuplicate={onDuplicateElement}
              onDelete={onDeleteElement}
            />
          </div>
        )}

        {activeSection === "csv" && (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-slate-900">Variable data (CSV)</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {supportsCsv
                    ? "Print engine outputs one fitted PDF/PNG per row."
                    : "Map CSV columns to any placeholder layer below."}
                </p>
              </div>
              <button
                type="button"
                onClick={onLoadSampleCsv}
                className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[10px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Sample
              </button>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3.5 text-center transition hover:border-brand-500 hover:bg-brand-50/20">
              {busyAction === "Parsing CSV..." ? (
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 text-brand-600" />
              )}
              <span className="mt-1 text-xs font-medium text-slate-800">
                {busyAction === "Parsing CSV..."
                  ? "Parsing CSV rows..."
                  : "Upload .csv numbering sheet"}
              </span>
              <input
                type="file"
                accept=".csv"
                disabled={Boolean(busyAction)}
                onChange={onCsvUpload}
                className="hidden"
              />
            </label>

            {csvHeaders.length > 0 && (
              <div className="space-y-2 border-t border-slate-200 pt-2.5">
                <p className="text-[11px] font-semibold text-slate-700">
                  Column mapping ({csvRowCount || csvRowsLength} rows):
                </p>
                {elements
                  .filter((el) => el.placeholderKey)
                  .map((el) => (
                    <div
                      key={el.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-mono text-[11px] text-slate-600">
                        {el.placeholderKey}
                      </span>
                      <select
                        value={columnMapping[el.placeholderKey!] ?? ""}
                        onChange={(e) =>
                          onChangeColumnMapping(el.placeholderKey!, e.target.value)
                        }
                        className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] outline-none focus:border-brand-500"
                      >
                        <option value="">(Static)</option>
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
      </div>
    </aside>
  );
}
