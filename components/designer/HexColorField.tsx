"use client";

import { useState } from "react";
import { COLOR_PALETTE_SWATCHES, normalizeHexColor } from "@/lib/domain/designer-elements";

interface HexColorFieldProps {
  label?: string;
  value: string;
  disabled?: boolean;
  presets?: string[];
  recentColors?: string[];
  ariaLabel?: string;
  onChange: (hex: string) => void;
  onCommitRecent?: (hex: string) => void;
}

/**
 * Shared HEX color input, native color picker swatch, preset palette, and
 * recently used colors selector reused across typography, logos, shapes, and canvas fill.
 */
export function HexColorField({
  label,
  value,
  disabled = false,
  presets = COLOR_PALETTE_SWATCHES,
  recentColors = [],
  ariaLabel,
  onChange,
  onCommitRecent,
}: HexColorFieldProps) {
  const safeValue = normalizeHexColor(value) ?? "#18181B";
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(safeValue);

  function selectColor(rawHex: string) {
    const normalized = normalizeHexColor(rawHex);
    if (!normalized || disabled) return;
    onChange(normalized);
    onCommitRecent?.(normalized);
  }

  return (
    <div className="space-y-1.5">
      {label && <span className="block text-[11px] text-slate-500">{label}</span>}

      <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-1 focus-within:border-brand-500">
        <input
          type="color"
          aria-label={ariaLabel ?? `${label ?? "Color"} picker`}
          disabled={disabled}
          value={safeValue}
          onChange={(e) => {
            const next = normalizeHexColor(e.target.value) ?? safeValue;
            setDraft(next);
            onChange(next);
          }}
          onBlur={(e) => {
            const next = normalizeHexColor(e.target.value);
            if (next) onCommitRecent?.(next);
          }}
          className="h-5 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0 disabled:cursor-not-allowed"
        />
        <input
          type="text"
          aria-label={ariaLabel ? `${ariaLabel} HEX` : `${label ?? "Color"} HEX`}
          disabled={disabled}
          maxLength={7}
          value={focused ? draft : safeValue}
          placeholder="#18181B"
          onFocus={() => {
            setDraft(safeValue);
            setFocused(true);
          }}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const normalized = normalizeHexColor(raw);
            if (normalized) {
              onChange(normalized);
            }
          }}
          onBlur={() => {
            setFocused(false);
            const normalized = normalizeHexColor(draft);
            if (normalized) {
              onChange(normalized);
              onCommitRecent?.(normalized);
            } else {
              setDraft(safeValue);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const normalized = normalizeHexColor(draft);
              if (normalized) {
                onChange(normalized);
                onCommitRecent?.(normalized);
                (e.target as HTMLInputElement).blur();
              }
            }
          }}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] uppercase text-slate-800 outline-none disabled:cursor-not-allowed"
        />
      </div>

      {presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {presets.slice(0, 6).map((hex) => {
            const active = safeValue === normalizeHexColor(hex);
            return (
              <button
                key={hex}
                type="button"
                disabled={disabled}
                onClick={() => selectColor(hex)}
                title={hex}
                aria-label={`Apply color ${hex}`}
                className={`h-4 w-4 rounded border transition-transform hover:scale-110 disabled:opacity-40 ${
                  active
                    ? "border-brand-500 ring-1 ring-brand-500"
                    : "border-slate-300"
                }`}
                style={{ backgroundColor: hex }}
              />
            );
          })}
        </div>
      )}

      {recentColors.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <span className="mr-0.5 text-[10px] text-slate-400">Recent:</span>
          {recentColors.slice(0, 6).map((hex) => (
            <button
              key={`recent-${hex}`}
              type="button"
              disabled={disabled}
              onClick={() => selectColor(hex)}
              title={`Recent ${hex}`}
              aria-label={`Recent color ${hex}`}
              className={`h-3.5 w-3.5 rounded-full border transition-transform hover:scale-110 disabled:opacity-40 ${
                safeValue === normalizeHexColor(hex)
                  ? "border-brand-500 ring-1 ring-brand-500"
                  : "border-slate-300"
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
