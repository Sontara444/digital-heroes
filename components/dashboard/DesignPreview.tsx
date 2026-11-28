import { ImageOff } from "lucide-react";

/**
 * Renders a server-generated proof/design SVG on a neutral "artboard" background.
 * The SVG markup is produced by our own renderer (lib/domain/svg-renderer.ts).
 */
export function DesignPreview({
  svg,
  className = "h-44",
}: {
  svg: string | null;
  className?: string;
}) {
  if (!svg) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-50 text-xs text-slate-400 ${className}`}
      >
        <ImageOff className="h-5 w-5" />
        No preview
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center overflow-hidden bg-[radial-gradient(circle,#e2e8f0_1px,transparent_1px)] bg-slate-50 [background-size:14px_14px] p-4 [&_svg]:h-full [&_svg]:max-h-full [&_svg]:w-auto [&_svg]:max-w-full [&_svg]:drop-shadow-sm ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
