import Link from "next/link";

/**
 * Digital Heroes mark: a print sheet with its top-right corner folded over
 * (the accent "dog-ear", which doubles as a hero's cape flick). A squared
 * lowercase "h" is cut out of the sheet as negative space, so it shows
 * whatever background sits behind it and works in light and dark themes.
 *
 * Sheet uses `currentColor`; the fold uses the brand accent.
 */
export const BRAND_SHEET_PATH =
  "M6 2H20L30 12V26A4 4 0 0 1 26 30H6A4 4 0 0 1 2 26V6A4 4 0 0 1 6 2Z" +
  "M8 8V25H12.5V19H19.5V25H24V15H12.5V8Z";
export const BRAND_FOLD_PATH = "M20 2L30 12H24A4 4 0 0 1 20 8Z";

export function BrandGlyph({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path d={BRAND_SHEET_PATH} fill="currentColor" fillRule="evenodd" />
      <path d={BRAND_FOLD_PATH} className="fill-brand-500" />
    </svg>
  );
}

export function BrandMark({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Digital Heroes home">
      <BrandGlyph className={`h-8 w-8 ${inverted ? "text-white" : "text-slate-900"}`} />
      <span
        className={`text-[15px] font-semibold tracking-tight ${inverted ? "text-white" : "text-slate-900"}`}
      >
        Digital Heroes
      </span>
    </Link>
  );
}
