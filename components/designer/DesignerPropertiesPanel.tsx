"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowRight,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Link2,
  Link2Off,
  Loader2,
  Lock,
  MessageSquareWarning,
  RotateCw,
  ShieldCheck,
  Trash2,
  Unlock,
} from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import {
  resizeElementDimensionsWithAspect,
  shouldMaintainAspectRatio,
  type CanvasAlignment,
  type DistributionAxis,
} from "@/lib/domain/designer-geometry";
import { COLOR_PALETTE_SWATCHES } from "@/lib/domain/designer-elements";
import { HexColorField } from "@/components/designer/HexColorField";
import { ProofStatusBadge } from "@/components/ui/StatusBadge";
import type {
  CanvasElement,
  Orientation,
  PriceBreakdown,
  PrintAreaBounds,
  ProductMaterial,
  ProductParameterSchema,
  TextFontWeight,
} from "@/types/domain";

export interface ProofItemState {
  id: string;
  versionNumber: number;
  versionLabel: string;
  status: "pending_review" | "changes_requested" | "approved";
  previewSvg: string;
  revisionNotes?: string | null;
}

interface DesignerPropertiesPanelProps {
  rightTab: "properties" | "proofs";
  onChangeRightTab: (tab: "properties" | "proofs") => void;
  selectedElements: CanvasElement[];
  printAreaBounds: PrintAreaBounds;
  onUpdateElement: (id: string, patch: Partial<CanvasElement>) => void;
  onAlignSelected: (alignment: CanvasAlignment) => void;
  onDistributeSelected: (axis: DistributionAxis) => void;
  recentColors?: string[];
  onCommitRecentColor?: (hex: string) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onToggleLock: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  selectedLayerIndex: number;
  totalLayers: number;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
  onBringForward: (id: string) => void;
  onSendBackward: (id: string) => void;
  schema: ProductParameterSchema;
  materials: ProductMaterial[];
  materialCode: string;
  onChangeMaterial: (code: string) => void;
  widthMm: number;
  heightMm: number;
  orientation: Orientation;
  onChangeOrientation: (orientation: Orientation) => void;
  quantity: number;
  onChangeQuantity: (qty: number) => void;
  onChangeDimensions: (nextW: number, nextH: number, nextOri?: Orientation) => void;
  priceBreakdown: PriceBreakdown;
  proofs: ProofItemState[];
  revisionNoteInput: string;
  onChangeRevisionNoteInput: (note: string) => void;
  onGenerateNextProof: () => void;
  onOpenConfirmApprove: (proof: ProofItemState) => void;
  onOpenConfirmRevise: (proof: ProofItemState) => void;
  savedDesignId: string | null;
  busyAction: string | null;
}

const TEXT_WEIGHT_OPTIONS: Array<{ value: TextFontWeight; label: string }> = [
  { value: "light", label: "Light" },
  { value: "normal", label: "Regular" },
  { value: "medium", label: "Medium" },
  { value: "bold", label: "Bold" },
];

function ShadowControls({
  element,
  disabled,
  recentColors,
  onUpdate,
  onCommitRecentColor,
}: {
  element: CanvasElement;
  disabled: boolean;
  recentColors: string[];
  onUpdate: (patch: Partial<CanvasElement>) => void;
  onCommitRecentColor?: (hex: string) => void;
}) {
  const enabled = Boolean(element.shadowEnabled);
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-700">Drop shadow</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          disabled={disabled}
          onClick={() =>
            onUpdate({
              shadowEnabled: !enabled,
              shadowColorHex: element.shadowColorHex ?? "#0F172A",
              shadowOpacity: element.shadowOpacity ?? 0.35,
              shadowBlurMm: element.shadowBlurMm ?? 0.8,
              shadowOffsetXMm: element.shadowOffsetXMm ?? 0.9,
              shadowOffsetYMm: element.shadowOffsetYMm ?? 0.9,
            })
          }
          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
            enabled
              ? "border-brand-500 bg-brand-50 text-brand-700"
              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          {enabled ? "On" : "Off"}
        </button>
      </div>

      {enabled && (
        <div className="space-y-2 pt-1">
          <HexColorField
            label="Shadow color"
            ariaLabel="Shadow color"
            disabled={disabled}
            value={element.shadowColorHex ?? "#0F172A"}
            presets={[]}
            recentColors={recentColors}
            onChange={(hex) => onUpdate({ shadowColorHex: hex })}
            onCommitRecent={onCommitRecentColor}
          />
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <label className="block">
              <span className="text-[10px] text-slate-500">Offset X</span>
              <MmNumberInput
                ariaLabel="Shadow offset X (mm)"
                step={0.2}
                min={-6}
                max={6}
                disabled={disabled}
                value={element.shadowOffsetXMm ?? 0.9}
                onCommit={(val) => onUpdate({ shadowOffsetXMm: val })}
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-500">Offset Y</span>
              <MmNumberInput
                ariaLabel="Shadow offset Y (mm)"
                step={0.2}
                min={-6}
                max={6}
                disabled={disabled}
                value={element.shadowOffsetYMm ?? 0.9}
                onCommit={(val) => onUpdate({ shadowOffsetYMm: val })}
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-500">Blur (mm)</span>
              <MmNumberInput
                ariaLabel="Shadow blur (mm)"
                step={0.2}
                min={0}
                max={5}
                disabled={disabled}
                value={element.shadowBlurMm ?? 0.8}
                onCommit={(val) => onUpdate({ shadowBlurMm: val })}
              />
            </label>
          </div>
          <label className="block">
            <span className="flex items-center justify-between text-[10px] text-slate-500">
              <span>Shadow opacity</span>
              <span className="font-mono font-medium text-slate-800">
                {Math.round((element.shadowOpacity ?? 0.35) * 100)}%
              </span>
            </span>
            <input
              type="range"
              aria-label="Shadow opacity"
              min={5}
              max={100}
              disabled={disabled}
              value={Math.round((element.shadowOpacity ?? 0.35) * 100)}
              onChange={(e) =>
                onUpdate({ shadowOpacity: Number(e.target.value) / 100 })
              }
              className="mt-1 w-full accent-brand-500"
            />
          </label>
        </div>
      )}
    </div>
  );
}

function MmNumberInput({
  value,
  step = 0.5,
  min,
  max,
  disabled,
  ariaLabel,
  onCommit,
  commitIfValidOnly = false,
  className = "mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs outline-none focus:border-brand-500",
}: {
  value: number;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  ariaLabel?: string;
  onCommit: (next: number) => void;
  commitIfValidOnly?: boolean;
  className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const formatted = String(Number(value.toFixed(1)));

  function clampWithinRange(num: number): number {
    let next = num;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return next;
  }

  return (
    <input
      type="number"
      step={step}
      min={min}
      max={max}
      disabled={disabled}
      aria-label={ariaLabel}
      value={focused ? draft : formatted}
      onFocus={() => {
        setDraft(formatted);
        setFocused(true);
      }}
      onBlur={() => {
        setFocused(false);
        if (commitIfValidOnly) {
          const parsed = Number(draft);
          const committed =
            draft !== "" && Number.isFinite(parsed)
              ? clampWithinRange(parsed)
              : clampWithinRange(value);
          if (committed !== value) {
            onCommit(committed);
          }
        }
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const parsed = Number(raw);
        if (raw === "" || !Number.isFinite(parsed)) return;
        if (
          commitIfValidOnly &&
          ((min !== undefined && parsed < min) || (max !== undefined && parsed > max))
        ) {
          return;
        }
        onCommit(parsed);
      }}
      className={className}
    />
  );
}

export function DesignerPropertiesPanel({
  rightTab,
  onChangeRightTab,
  selectedElements,
  printAreaBounds,
  onUpdateElement,
  onAlignSelected,
  onDistributeSelected,
  recentColors = [],
  onCommitRecentColor,
  onDuplicateSelected,
  onDeleteSelected,
  onToggleLock,
  onToggleVisibility,
  selectedLayerIndex,
  totalLayers,
  onBringToFront,
  onSendToBack,
  onBringForward,
  onSendBackward,
  schema,
  materials,
  materialCode,
  onChangeMaterial,
  widthMm,
  heightMm,
  orientation,
  onChangeOrientation,
  quantity,
  onChangeQuantity,
  onChangeDimensions,
  priceBreakdown,
  proofs,
  revisionNoteInput,
  onChangeRevisionNoteInput,
  onGenerateNextProof,
  onOpenConfirmApprove,
  onOpenConfirmRevise,
  savedDesignId,
  busyAction,
}: DesignerPropertiesPanelProps) {
  const single = selectedElements.length === 1 ? selectedElements[0] : null;
  const approvedProof = proofs.find((p) => p.status === "approved") ?? null;
  const isAspectLocked = single ? shouldMaintainAspectRatio(single) : false;
  const canMoveForward =
    single !== null && selectedLayerIndex >= 0 && selectedLayerIndex < totalLayers - 1;
  const canMoveBackward = single !== null && selectedLayerIndex > 0;

  const jobSpecControls = (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] text-slate-500">
            Width ({schema.minWidthMm}–{schema.maxWidthMm} mm)
          </span>
          <MmNumberInput
            ariaLabel="Canvas width (mm)"
            step={1}
            min={schema.minWidthMm}
            max={schema.maxWidthMm}
            value={widthMm}
            commitIfValidOnly
            onCommit={(val) => onChangeDimensions(Math.round(val), heightMm)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs outline-none focus:border-brand-500"
          />
        </label>
        <label className="block">
          <span className="text-[11px] text-slate-500">
            Height ({schema.minHeightMm}–{schema.maxHeightMm} mm)
          </span>
          <MmNumberInput
            ariaLabel="Canvas height (mm)"
            step={1}
            min={schema.minHeightMm}
            max={schema.maxHeightMm}
            value={heightMm}
            commitIfValidOnly
            onCommit={(val) => onChangeDimensions(widthMm, Math.round(val))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs outline-none focus:border-brand-500"
          />
        </label>
      </div>

      {schema.allowedOrientations.length > 1 && (
        <div>
          <span className="text-[11px] text-slate-500">Orientation</span>
          <div className="mt-1 flex gap-1.5" role="group" aria-label="Canvas orientation">
            {schema.allowedOrientations.map((ori) => (
              <button
                key={ori}
                type="button"
                aria-pressed={orientation === ori}
                onClick={() => onChangeOrientation(ori)}
                className={`flex-1 rounded-lg border py-1.5 text-[11px] font-medium capitalize transition-colors ${
                  orientation === ori
                    ? "border-brand-500 bg-brand-50 text-brand-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {ori}
              </button>
            ))}
          </div>
        </div>
      )}

      {materials.length > 0 && (
        <label className="block">
          <span className="text-[11px] text-slate-500">Substrate / material</span>
          <select
            value={materialCode}
            onChange={(e) => onChangeMaterial(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-brand-500"
          >
            {materials.map((m) => (
              <option key={m.code} value={m.code}>
                {m.name} · {m.finish}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="text-[11px] text-slate-500">
          Run quantity (min {schema.minQuantity})
        </span>
        <MmNumberInput
          ariaLabel="Run quantity"
          step={1}
          min={schema.minQuantity}
          max={100000}
          value={quantity}
          commitIfValidOnly
          onCommit={(val) => onChangeQuantity(Math.round(val))}
          className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs outline-none focus:border-brand-500"
        />
      </label>
    </div>
  );

  return (
    <aside
      aria-label="Properties and proofs panel"
      className="flex w-full shrink-0 flex-col gap-3 lg:w-72 xl:w-80"
    >
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        {/* Top Switcher */}
        <div role="tablist" className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === "properties"}
            onClick={() => onChangeRightTab("properties")}
            className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
              rightTab === "properties"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Properties
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === "proofs"}
            onClick={() => onChangeRightTab("proofs")}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
              rightTab === "proofs"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
            Proofs{proofs.length > 0 ? ` (${proofs.length})` : ""}
          </button>
        </div>

        <div className="max-h-[540px] overflow-y-auto p-4">
          {rightTab === "properties" ? (
            selectedElements.length > 1 ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">
                    {selectedElements.length} elements selected
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      title="Duplicate selected"
                      className="rounded border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteSelected}
                      title="Delete selected"
                      className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-slate-500">
                    Align inside safe zone
                  </p>
                  <div className="grid grid-cols-6 gap-1">
                    {(
                      [
                        { id: "left", icon: AlignLeft, label: "Align left" },
                        { id: "center-h", icon: AlignCenterHorizontal, label: "Center horizontally" },
                        { id: "right", icon: AlignRight, label: "Align right" },
                        { id: "top", icon: AlignStartVertical, label: "Align top" },
                        { id: "center-v", icon: AlignCenterVertical, label: "Center vertically" },
                        { id: "bottom", icon: AlignEndVertical, label: "Align bottom" },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onAlignSelected(item.id)}
                          aria-label={item.label}
                          title={item.label}
                          className="flex h-8 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => onAlignSelected("center")}
                    className="mt-1.5 flex w-full items-center justify-center rounded border border-slate-200 bg-slate-50 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Center H &amp; V in canvas
                  </button>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-slate-500">
                    Distribute evenly{" "}
                    <span className="text-[10px] text-slate-400">(3+ unlocked items)</span>
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={selectedElements.filter((el) => !el.locked).length < 3}
                      onClick={() => onDistributeSelected("horizontal")}
                      title="Distribute horizontally evenly"
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <AlignHorizontalSpaceAround className="h-3.5 w-3.5" />
                      <span>Horizontal</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedElements.filter((el) => !el.locked).length < 3}
                      onClick={() => onDistributeSelected("vertical")}
                      title="Distribute vertically evenly"
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <AlignVerticalSpaceAround className="h-3.5 w-3.5" />
                      <span>Vertical</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : single ? (
              <div className="space-y-4">
                {/* Layer Header & Actions */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {single.kind === "text"
                      ? "Text properties"
                      : single.kind === "logo"
                        ? "Image / logo"
                        : `${single.shapeType ?? "rect"} shape`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleVisibility(single.id)}
                      title={single.visible === false ? "Show layer" : "Hide layer"}
                      aria-label="Toggle layer visibility"
                      className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                    >
                      {single.visible === false ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLock(single.id)}
                      title={single.locked ? "Unlock layer" : "Lock layer"}
                      aria-label="Toggle layer lock"
                      className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                    >
                      {single.locked ? (
                        <Lock className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      title="Duplicate layer"
                      aria-label="Duplicate layer"
                      className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteSelected}
                      disabled={Boolean(single.locked)}
                      title="Delete layer"
                      aria-label="Delete layer"
                      className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Text Controls */}
                {single.kind === "text" && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">
                        Content
                      </label>
                      <textarea
                        rows={2}
                        disabled={Boolean(single.locked)}
                        value={single.text ?? ""}
                        onChange={(e) =>
                          onUpdateElement(single.id, { text: e.target.value })
                        }
                        className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Font</span>
                        <select
                          disabled={Boolean(single.locked)}
                          value={single.fontFamily ?? "sans"}
                          onChange={(e) =>
                            onUpdateElement(single.id, {
                              fontFamily: e.target.value as CanvasElement["fontFamily"],
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium outline-none focus:border-brand-500"
                        >
                          <option value="display">Display</option>
                          <option value="sans">Sans</option>
                          <option value="mono">Mono</option>
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-[11px] text-slate-500">Size (pt)</span>
                        <input
                          type="number"
                          min={4}
                          max={140}
                          disabled={Boolean(single.locked)}
                          value={single.fontSizePt ?? 16}
                          onChange={(e) => {
                            const val = Math.max(4, Number(e.target.value) || 4);
                            onUpdateElement(single.id, {
                              fontSizePt: val,
                              maxFontSizePt: val,
                            });
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs outline-none focus:border-brand-500"
                        />
                      </label>
                    </div>

                    <div>
                      <span className="text-[11px] text-slate-500">Font weight</span>
                      <div className="mt-1 grid grid-cols-4 gap-1" role="group" aria-label="Font weight">
                        {TEXT_WEIGHT_OPTIONS.map((w) => (
                          <button
                            key={w.value}
                            type="button"
                            disabled={Boolean(single.locked)}
                            aria-pressed={(single.fontWeight ?? "normal") === w.value}
                            onClick={() => onUpdateElement(single.id, { fontWeight: w.value })}
                            className={`rounded-md border py-1 text-[10px] font-medium transition-colors ${
                              (single.fontWeight ?? "normal") === w.value
                                ? "border-brand-500 bg-brand-50 text-brand-700"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Letter spacing (em)</span>
                        <MmNumberInput
                          ariaLabel="Letter spacing (em)"
                          step={0.01}
                          min={-0.08}
                          max={0.35}
                          disabled={Boolean(single.locked)}
                          value={single.letterSpacingEm ?? 0}
                          onCommit={(val) =>
                            onUpdateElement(single.id, {
                              letterSpacingEm: Number(Math.max(-0.08, Math.min(0.35, val)).toFixed(2)),
                            })
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Line height</span>
                        <MmNumberInput
                          ariaLabel="Line height"
                          step={0.05}
                          min={0.85}
                          max={2.4}
                          disabled={Boolean(single.locked)}
                          value={single.lineHeight ?? 1.18}
                          onCommit={(val) =>
                            onUpdateElement(single.id, {
                              lineHeight: Number(Math.max(0.85, Math.min(2.4, val)).toFixed(2)),
                            })
                          }
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      {(["left", "center", "right"] as const).map((al) => {
                        const Icon =
                          al === "left"
                            ? AlignLeft
                            : al === "right"
                              ? AlignRight
                              : AlignCenterHorizontal;
                        return (
                          <button
                            key={al}
                            type="button"
                            disabled={Boolean(single.locked)}
                            onClick={() => onUpdateElement(single.id, { align: al })}
                            aria-pressed={(single.align ?? "center") === al}
                            title={`Align ${al}`}
                            className={`flex flex-1 items-center justify-center rounded py-1 ${
                              (single.align ?? "center") === al
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-600"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </button>
                        );
                      })}
                    </div>

                    <HexColorField
                      label="Text color"
                      ariaLabel="Text color"
                      disabled={Boolean(single.locked)}
                      value={single.colorHex ?? "#18181B"}
                      presets={COLOR_PALETTE_SWATCHES}
                      recentColors={recentColors}
                      onChange={(hex) => onUpdateElement(single.id, { colorHex: hex })}
                      onCommitRecent={onCommitRecentColor}
                    />

                    {/* Text Outline / Stroke */}
                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
                      <HexColorField
                        label="Outline color"
                        ariaLabel="Text outline color"
                        disabled={Boolean(single.locked)}
                        value={single.textStrokeColorHex ?? "#FFFFFF"}
                        presets={[]}
                        recentColors={recentColors}
                        onChange={(hex) =>
                          onUpdateElement(single.id, { textStrokeColorHex: hex })
                        }
                        onCommitRecent={onCommitRecentColor}
                      />
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Outline (mm)</span>
                        <MmNumberInput
                          ariaLabel="Text outline thickness (mm)"
                          step={0.1}
                          min={0}
                          max={4}
                          disabled={Boolean(single.locked)}
                          value={single.textStrokeWidthMm ?? 0}
                          onCommit={(val) =>
                            onUpdateElement(single.id, {
                              textStrokeWidthMm: Math.max(0, Math.min(4, val)),
                            })
                          }
                        />
                      </label>
                    </div>

                    <ShadowControls
                      element={single}
                      disabled={Boolean(single.locked)}
                      recentColors={recentColors}
                      onUpdate={(patch) => onUpdateElement(single.id, patch)}
                      onCommitRecentColor={onCommitRecentColor}
                    />
                  </div>
                )}

                {/* Logo / Image Border, Flip & Shadow Controls */}
                {single.kind === "logo" && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(single.locked)}
                        aria-pressed={Boolean(single.flipX)}
                        onClick={() =>
                          onUpdateElement(single.id, { flipX: !single.flipX })
                        }
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                          single.flipX
                            ? "border-brand-500 bg-brand-50 text-brand-700"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <FlipHorizontal2 className="h-3.5 w-3.5" />
                        <span>Flip H</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(single.locked)}
                        aria-pressed={Boolean(single.flipY)}
                        onClick={() =>
                          onUpdateElement(single.id, { flipY: !single.flipY })
                        }
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                          single.flipY
                            ? "border-brand-500 bg-brand-50 text-brand-700"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <FlipVertical2 className="h-3.5 w-3.5" />
                        <span>Flip V</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <HexColorField
                        label="Border color"
                        ariaLabel="Logo border color"
                        disabled={Boolean(single.locked)}
                        value={single.borderColorHex ?? "#0F172A"}
                        presets={[]}
                        recentColors={recentColors}
                        onChange={(hex) =>
                          onUpdateElement(single.id, { borderColorHex: hex })
                        }
                        onCommitRecent={onCommitRecentColor}
                      />
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Border (mm)</span>
                        <MmNumberInput
                          ariaLabel="Logo border thickness (mm)"
                          step={0.2}
                          min={0}
                          max={10}
                          disabled={Boolean(single.locked)}
                          value={single.borderWidthMm ?? 0}
                          onCommit={(val) =>
                            onUpdateElement(single.id, {
                              borderWidthMm: Math.max(0, Math.min(10, val)),
                            })
                          }
                        />
                      </label>
                    </div>

                    <ShadowControls
                      element={single}
                      disabled={Boolean(single.locked)}
                      recentColors={recentColors}
                      onUpdate={(patch) => onUpdateElement(single.id, patch)}
                      onCommitRecentColor={onCommitRecentColor}
                    />
                  </div>
                )}

                {/* Shape & Design Element Controls */}
                {single.kind === "shape" && (
                  <div className="space-y-2.5">
                    {single.shapeType !== "line" && (
                      <HexColorField
                        label="Fill color"
                        ariaLabel="Shape fill color"
                        disabled={Boolean(single.locked)}
                        value={single.fillColorHex ?? "#F1F5F9"}
                        presets={COLOR_PALETTE_SWATCHES}
                        recentColors={recentColors}
                        onChange={(hex) =>
                          onUpdateElement(single.id, { fillColorHex: hex })
                        }
                        onCommitRecent={onCommitRecentColor}
                      />
                    )}
                    <HexColorField
                      label="Border color"
                      ariaLabel="Shape border color"
                      disabled={Boolean(single.locked)}
                      value={single.strokeColorHex ?? "#0F172A"}
                      presets={COLOR_PALETTE_SWATCHES}
                      recentColors={recentColors}
                      onChange={(hex) =>
                        onUpdateElement(single.id, { strokeColorHex: hex })
                      }
                      onCommitRecent={onCommitRecentColor}
                    />

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Border (mm)</span>
                        <MmNumberInput
                          ariaLabel="Shape border thickness (mm)"
                          step={0.2}
                          min={0}
                          max={10}
                          disabled={Boolean(single.locked)}
                          value={single.strokeWidthMm ?? 0.6}
                          onCommit={(val) =>
                            onUpdateElement(single.id, {
                              strokeWidthMm: Math.max(0, Math.min(10, val)),
                            })
                          }
                        />
                      </label>
                      {(single.shapeType === "rect" || !single.shapeType) && (
                        <label className="block">
                          <span className="text-[11px] text-slate-500">Corners (mm)</span>
                          <MmNumberInput
                            ariaLabel="Shape corner radius (mm)"
                            step={0.5}
                            min={0}
                            max={25}
                            disabled={Boolean(single.locked)}
                            value={single.cornerRadiusMm ?? 0}
                            onCommit={(val) =>
                              onUpdateElement(single.id, {
                                cornerRadiusMm: Math.max(0, Math.min(25, val)),
                              })
                            }
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {/* Print-Zone Alignment Controls */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-medium text-slate-500">
                      Alignment
                    </p>
                    <button
                      type="button"
                      disabled={Boolean(single.locked)}
                      onClick={() => onAlignSelected("center")}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      Center H &amp; V
                    </button>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {(
                      [
                        { id: "left", icon: AlignLeft, label: "Align left" },
                        { id: "center-h", icon: AlignCenterHorizontal, label: "Align center horizontally" },
                        { id: "right", icon: AlignRight, label: "Align right" },
                        { id: "top", icon: AlignStartVertical, label: "Align top" },
                        { id: "center-v", icon: AlignCenterVertical, label: "Align middle vertically" },
                        { id: "bottom", icon: AlignEndVertical, label: "Align bottom" },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={Boolean(single.locked)}
                          onClick={() => onAlignSelected(item.id)}
                          aria-label={item.label}
                          title={item.label}
                          className="flex h-7 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Transform Coordinates & Dimensions (mm) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">
                      Position &amp; size (mm)
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(single.locked)}
                      onClick={() =>
                        onUpdateElement(single.id, {
                          lockAspectRatio: !isAspectLocked,
                          naturalAspectRatio: Number(
                            (single.widthMm / Math.max(4, single.heightMm)).toFixed(4),
                          ),
                        })
                      }
                      aria-pressed={isAspectLocked}
                      title={
                        isAspectLocked
                          ? "Maintain aspect ratio enabled (click for independent width/height)"
                          : "Independent width & height (click to lock aspect ratio)"
                      }
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                        isAspectLocked
                          ? "border-brand-300 bg-brand-50 text-brand-700"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {isAspectLocked ? (
                        <Link2 className="h-3 w-3" />
                      ) : (
                        <Link2Off className="h-3 w-3" />
                      )}
                      <span>Maintain aspect ratio</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="block">
                      <span className="text-[11px] text-slate-500">X (mm)</span>
                      <MmNumberInput
                        ariaLabel="Element X position (mm)"
                        disabled={Boolean(single.locked)}
                        value={single.xMm}
                        onCommit={(val) => onUpdateElement(single.id, { xMm: val })}
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Y (mm)</span>
                      <MmNumberInput
                        ariaLabel="Element Y position (mm)"
                        disabled={Boolean(single.locked)}
                        value={single.yMm}
                        onCommit={(val) => onUpdateElement(single.id, { yMm: val })}
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Width (mm)</span>
                      <MmNumberInput
                        ariaLabel="Element width (mm)"
                        min={4}
                        max={printAreaBounds.widthMm}
                        disabled={Boolean(single.locked)}
                        value={single.widthMm}
                        onCommit={(val) => {
                          const resized = resizeElementDimensionsWithAspect({
                            element: single,
                            nextWidthMm: val,
                            bounds: printAreaBounds,
                            maintainAspect: isAspectLocked,
                          });
                          onUpdateElement(single.id, {
                            widthMm: resized.widthMm,
                            heightMm: resized.heightMm,
                            xMm: resized.xMm,
                            yMm: resized.yMm,
                            naturalAspectRatio: resized.naturalAspectRatio,
                          });
                        }}
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Height (mm)</span>
                      <MmNumberInput
                        ariaLabel="Element height (mm)"
                        min={4}
                        max={printAreaBounds.heightMm}
                        disabled={Boolean(single.locked)}
                        value={single.heightMm}
                        onCommit={(val) => {
                          const resized = resizeElementDimensionsWithAspect({
                            element: single,
                            nextHeightMm: val,
                            bounds: printAreaBounds,
                            maintainAspect: isAspectLocked,
                          });
                          onUpdateElement(single.id, {
                            widthMm: resized.widthMm,
                            heightMm: resized.heightMm,
                            xMm: resized.xMm,
                            yMm: resized.yMm,
                            naturalAspectRatio: resized.naturalAspectRatio,
                          });
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* Rotation & Opacity */}
                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <RotateCw className="h-3 w-3" />
                        Rotation (°)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {single.rotationDeg !== 0 && (
                          <button
                            type="button"
                            disabled={Boolean(single.locked)}
                            onClick={() =>
                              onUpdateElement(single.id, { rotationDeg: 0 })
                            }
                            className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Reset
                          </button>
                        )}
                        <div className="w-16">
                          <MmNumberInput
                            ariaLabel="Rotation degrees"
                            step={1}
                            min={-180}
                            max={360}
                            disabled={Boolean(single.locked)}
                            value={single.rotationDeg}
                            onCommit={(val) =>
                              onUpdateElement(single.id, { rotationDeg: val })
                            }
                          />
                        </div>
                      </div>
                    </div>
                    <input
                      type="range"
                      aria-label="Rotation angle slider"
                      min={-180}
                      max={180}
                      disabled={Boolean(single.locked)}
                      value={single.rotationDeg}
                      onChange={(e) =>
                        onUpdateElement(single.id, {
                          rotationDeg: Number(e.target.value),
                        })
                      }
                      className="w-full accent-brand-500"
                    />
                  </div>

                  <label className="block text-xs">
                    <span className="flex items-center justify-between text-[11px] text-slate-600">
                      <span className="font-medium">Opacity</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {Math.round((single.opacity ?? 1) * 100)}%
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label="Opacity percentage"
                      min={0}
                      max={100}
                      step={1}
                      disabled={Boolean(single.locked)}
                      value={Math.round((single.opacity ?? 1) * 100)}
                      onChange={(e) =>
                        onUpdateElement(single.id, {
                          opacity: Number(e.target.value) / 100,
                        })
                      }
                      className="mt-1 w-full accent-brand-500"
                    />
                  </label>
                </div>

                {/* Layer Ordering & Element Actions */}
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-medium text-slate-500">
                    Layer order
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      disabled={!canMoveForward}
                      onClick={() => onBringToFront(single.id)}
                      title="Bring to front"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      To Front
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveForward}
                      onClick={() => onBringForward(single.id)}
                      title="Move forward one layer"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Forward
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveBackward}
                      onClick={() => onSendBackward(single.id)}
                      title="Move backward one layer"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Backward
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveBackward}
                      onClick={() => onSendToBack(single.id)}
                      title="Send to back"
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      To Back
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteSelected}
                      disabled={Boolean(single.locked)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3.5">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Canvas &amp; Run Specs
                  </p>
                  {jobSpecControls}
                </div>
              </div>
            ) : (
              /* Canvas / Job Spec Controls when nothing is selected */
              <div className="space-y-3.5 text-xs">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Click any element on the canvas to adjust typography, geometry, and style — or customize run specs below.
                </p>
                {jobSpecControls}
              </div>
            )
          ) : (
            /* Proofs History & Approval Actions */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">Proof versions</h3>
                <button
                  type="button"
                  onClick={onGenerateNextProof}
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busyAction === "Generating next proof..." && (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  )}
                  + New version
                </button>
              </div>

              {proofs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                  Click <strong>Generate proof</strong> in the top bar to create immutable
                  Proof <span className="font-mono">v1</span>. Checkout stays locked until a
                  proof is approved.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {proofs.map((proof) => (
                    <div
                      key={proof.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">
                          Version {proof.versionLabel}
                        </span>
                        <ProofStatusBadge status={proof.status} />
                      </div>
                      {proof.revisionNotes && (
                        <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                          Note: {proof.revisionNotes}
                        </p>
                      )}
                      {proof.status === "pending_review" && (
                        <div className="mt-2.5 space-y-2">
                          <button
                            type="button"
                            onClick={() => onOpenConfirmApprove(proof)}
                            disabled={Boolean(busyAction)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve {proof.versionLabel}
                          </button>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={revisionNoteInput}
                              onChange={(e) => onChangeRevisionNoteInput(e.target.value)}
                              placeholder="Revision notes..."
                              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-brand-500"
                            />
                            <button
                              type="button"
                              onClick={() => onOpenConfirmRevise(proof)}
                              disabled={Boolean(busyAction)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                            >
                              <MessageSquareWarning className="h-3 w-3" />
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
        </div>
      </div>

      {/* Persistent Checkout Gate Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Order total</p>
            <p className="text-[11px] capitalize text-slate-400">
              {priceBreakdown.widthMm} × {priceBreakdown.heightMm} mm · {orientation}
            </p>
            <p className="text-[11px] text-slate-500">
              {quantity.toLocaleString("en-GB")} units ·{" "}
              {formatCurrency(priceBreakdown.unitPriceIncVat)}/unit · inc. VAT
            </p>
          </div>
          <div className="text-right">
            <span className="text-lg font-semibold tracking-tight text-slate-900 tabular-nums">
              {formatCurrency(priceBreakdown.totalIncVat)}
            </span>
            {priceBreakdown.discountPercent > 0 && (
              <p className="text-[10px] font-semibold text-emerald-700">
                {priceBreakdown.discountPercent}% bulk discount
              </p>
            )}
          </div>
        </div>

        {approvedProof && savedDesignId ? (
          <Link
            href={`/checkout?designId=${savedDesignId}&proofId=${approvedProof.id}&qty=${quantity}&mat=${encodeURIComponent(
              materialCode,
            )}&w=${widthMm}&h=${heightMm}&ori=${orientation}`}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-600"
          >
            Proceed to checkout ({approvedProof.versionLabel})
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="mt-3 flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-500"
          >
            <Lock className="h-3 w-3" />
            Approve proof to unlock checkout
          </button>
        )}
      </div>
    </aside>
  );
}
