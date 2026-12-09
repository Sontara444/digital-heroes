"use client";

import {
  CheckCircle2,
  Eye,
  Loader2,
  Redo2,
  Save,
  ShieldCheck,
  Undo2,
} from "lucide-react";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";
import type { Orientation } from "@/types/domain";

interface DesignerToolbarProps {
  bundles: ProductConfigurationBundle[];
  selectedSlug: string;
  onSwitchProduct: (slug: string) => void;
  designTitle: string;
  onTitleChange: (title: string) => void;
  widthMm: number;
  heightMm: number;
  orientation: Orientation;
  bleedMm: number;
  targetDpi: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  showPreview: boolean;
  onTogglePreview: () => void;
  onSaveDesign: () => void;
  onGenerateProof: () => void;
  busyAction: string | null;
  savedDesignId: string | null;
  hasUnsavedChanges: boolean;
}

export function DesignerToolbar({
  bundles,
  selectedSlug,
  onSwitchProduct,
  designTitle,
  onTitleChange,
  widthMm,
  heightMm,
  orientation,
  bleedMm,
  targetDpi,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  showPreview,
  onTogglePreview,
  onSaveDesign,
  onGenerateProof,
  busyAction,
  savedDesignId,
  hasUnsavedChanges,
}: DesignerToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Left: Product selector, title, print spec pill */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <select
          aria-label="Select product"
          value={selectedSlug}
          onChange={(e) => onSwitchProduct(e.target.value)}
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 sm:w-auto sm:max-w-[240px]"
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
          onChange={(e) => onTitleChange(e.target.value)}
          aria-label="Design name"
          placeholder="Untitled design"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 sm:w-48"
        />

        <div
          className="hidden items-center divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-600 xl:flex"
          title="Physical trim dimensions, orientation, bleed, and export resolution"
        >
          <span className="px-2.5 py-1.5 font-mono font-semibold text-slate-900 tabular-nums">
            {widthMm} × {heightMm} mm
          </span>
          <span
            aria-label="Canvas orientation"
            className="px-2.5 py-1.5 font-medium capitalize text-slate-700"
          >
            {orientation}
          </span>
          <span className="px-2.5 py-1.5">{bleedMm}mm bleed</span>
          <span className="px-2.5 py-1.5 font-mono">{targetDpi} DPI</span>
        </div>

        {savedDesignId && (
          <span
            className={`hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium md:inline-flex ${
              hasUnsavedChanges
                ? "bg-amber-50 text-amber-800"
                : "bg-emerald-50 text-emerald-700"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {hasUnsavedChanges ? "Unsaved edits" : "Saved"}
          </span>
        )}
      </div>

      {/* Right: Undo/Redo, Preview, Save Design, Generate Proof */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo || Boolean(busyAction)}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo || Boolean(busyAction)}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onTogglePreview}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
            showPreview
              ? "border-slate-900 bg-slate-900 text-white shadow-xs"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          {showPreview ? "Back to editor" : "Preview"}
        </button>

        <button
          type="button"
          onClick={onSaveDesign}
          disabled={Boolean(busyAction)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          {busyAction === "Saving design..." ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {busyAction === "Saving design..." ? "Saving…" : "Save design"}
        </button>

        <button
          type="button"
          onClick={onGenerateProof}
          disabled={Boolean(busyAction)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-500 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-600 disabled:opacity-50"
        >
          {busyAction && busyAction !== "Saving design..." ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          {busyAction && busyAction !== "Saving design..."
            ? busyAction
            : "Generate proof"}
        </button>
      </div>
    </div>
  );
}
