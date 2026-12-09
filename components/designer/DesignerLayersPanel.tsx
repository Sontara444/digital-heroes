"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Lock,
  Pencil,
  Shapes,
  Trash2,
  Type,
  Unlock,
} from "lucide-react";
import { getElementDisplayName } from "@/lib/domain/designer-geometry";
import type { CanvasElement } from "@/types/domain";

interface DesignerLayersPanelProps {
  elements: CanvasElement[];
  selectedIds: string[];
  onSelect: (id: string, additive: boolean) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRename: (id: string, nextName: string) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

export function DesignerLayersPanel({
  elements,
  selectedIds,
  onSelect,
  onReorder,
  onRename,
  onToggleVisibility,
  onToggleLock,
  onDuplicate,
  onDelete,
}: DesignerLayersPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Display top-most layer first (reverse SVG paint order)
  const displayRows = elements
    .map((el, arrayIndex) => ({ el, arrayIndex }))
    .reverse();

  function startRename(el: CanvasElement, index: number) {
    setEditingId(el.id);
    setDraftName(getElementDisplayName(el, index));
  }

  function commitRename(id: string) {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRename(id, trimmed);
    }
    setEditingId(null);
  }

  if (elements.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
        No layers yet. Add text, shapes, or images to build your print layout.
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>Drag rows to reorder stacking</span>
        <span className="font-mono">{elements.length} layers</span>
      </div>

      <ul className="space-y-1" role="list" aria-label="Canvas layers">
        {displayRows.map(({ el, arrayIndex }) => {
          const isSelected = selectedIds.includes(el.id);
          const isHidden = el.visible === false;
          const isLocked = Boolean(el.locked);
          const label = getElementDisplayName(el, arrayIndex);
          const KindIcon =
            el.kind === "text" ? Type : el.kind === "logo" ? ImageIcon : Shapes;

          return (
            <li
              key={el.id}
              draggable={editingId !== el.id}
              onDragStart={(e) => {
                setDraggedId(el.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", el.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (draggedId && draggedId !== el.id) {
                  setDragOverId(el.id);
                }
              }}
              onDragLeave={() => {
                if (dragOverId === el.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverId(null);
                if (!draggedId || draggedId === el.id) return;
                const fromIndex = elements.findIndex((item) => item.id === draggedId);
                const toIndex = elements.findIndex((item) => item.id === el.id);
                if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) {
                  onReorder(fromIndex, toIndex);
                }
                setDraggedId(null);
              }}
              onDragEnd={() => {
                setDraggedId(null);
                setDragOverId(null);
              }}
              onClick={(e) => onSelect(el.id, e.shiftKey)}
              className={`group flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                dragOverId === el.id
                  ? "border-brand-500 bg-brand-50/40"
                  : isSelected
                    ? "border-brand-400 bg-brand-50/50 text-slate-900"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              } ${isHidden ? "opacity-55" : ""}`}
            >
              <span
                className="cursor-grab text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                title="Drag to reorder layer"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </span>

              <KindIcon className="h-3.5 w-3.5 shrink-0 text-slate-500" />

              <div className="min-w-0 flex-1">
                {editingId === el.id ? (
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      value={draftName}
                      autoFocus
                      onChange={(e) => setDraftName(e.target.value)}
                      onBlur={() => commitRename(el.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(el.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      className="w-full rounded border border-brand-400 bg-white px-1.5 py-0.5 text-xs text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(el.id)}
                      aria-label="Save layer name"
                      className="rounded p-0.5 text-emerald-600 hover:bg-emerald-50"
                    >
                      <Check className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRename(el, arrayIndex);
                    }}
                    title="Double-click to rename layer"
                    className="block truncate font-medium"
                  >
                    {label}
                  </span>
                )}
              </div>

              <div
                className="flex shrink-0 items-center gap-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => startRename(el, arrayIndex)}
                  title="Rename layer"
                  aria-label={`Rename ${label}`}
                  className="hidden rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 group-hover:inline-flex"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleVisibility(el.id)}
                  title={isHidden ? "Show layer" : "Hide layer"}
                  aria-label={isHidden ? `Show ${label}` : `Hide ${label}`}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {isHidden ? (
                    <EyeOff className="h-3 w-3 text-slate-500" />
                  ) : (
                    <Eye className="h-3 w-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLock(el.id)}
                  title={isLocked ? "Unlock layer" : "Lock layer"}
                  aria-label={isLocked ? `Unlock ${label}` : `Lock ${label}`}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {isLocked ? (
                    <Lock className="h-3 w-3 text-amber-600" />
                  ) : (
                    <Unlock className="h-3 w-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicate(el.id)}
                  title="Duplicate layer"
                  aria-label={`Duplicate ${label}`}
                  className="hidden rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 group-hover:inline-flex"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(el.id)}
                  disabled={isLocked}
                  title={isLocked ? "Unlock layer before deleting" : "Delete layer"}
                  aria-label={`Delete ${label}`}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
