import type {
  BackgroundPatternType,
  CanvasElement,
  ShapeElementType,
  TextFontWeight,
} from "@/types/domain";

export interface DesignElementPreset {
  shapeType: ShapeElementType;
  category: "shape" | "icon" | "badge";
  label: string;
  defaultFill: string;
  defaultStroke: string;
  defaultStrokeWidthMm: number;
  defaultAspectRatio: number;
  /** Paths normalized inside a 0 0 100 100 coordinate space. */
  paths: Array<{
    d: string;
    variant: "main" | "detail-stroke" | "detail-fill";
  }>;
}

function buildStarburstPath(points = 12, outerR = 46, innerR = 37): string {
  const coords: string[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI * 2 * i) / total - Math.PI / 2;
    const x = 50 + Math.cos(angle) * r;
    const y = 50 + Math.sin(angle) * r;
    coords.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `${coords.join(" ")} Z`;
}

export const DESIGN_ELEMENT_PRESETS: DesignElementPreset[] = [
  // Basic & decorative shapes
  {
    shapeType: "rect",
    category: "shape",
    label: "Rectangle",
    defaultFill: "#C84B1F",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0,
    defaultAspectRatio: 1.4,
    paths: [{ d: "M8 16 H92 V84 H8 Z", variant: "main" }],
  },
  {
    shapeType: "circle",
    category: "shape",
    label: "Circle",
    defaultFill: "#2563EB",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0,
    defaultAspectRatio: 1,
    paths: [{ d: "M50 8 A42 42 0 1 1 49.99 8 Z", variant: "main" }],
  },
  {
    shapeType: "line",
    category: "shape",
    label: "Line",
    defaultFill: "transparent",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 1,
    defaultAspectRatio: 12,
    paths: [{ d: "M6 50 H94", variant: "detail-stroke" }],
  },
  {
    shapeType: "triangle",
    category: "shape",
    label: "Triangle",
    defaultFill: "#F59E0B",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.6,
    defaultAspectRatio: 1.1,
    paths: [{ d: "M50 8 L92 88 L8 88 Z", variant: "main" }],
  },
  {
    shapeType: "diamond",
    category: "shape",
    label: "Diamond",
    defaultFill: "#A855F7",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.6,
    defaultAspectRatio: 1,
    paths: [{ d: "M50 6 L94 50 L50 94 L6 50 Z", variant: "main" }],
  },
  {
    shapeType: "hexagon",
    category: "shape",
    label: "Hexagon",
    defaultFill: "#0D9488",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.6,
    defaultAspectRatio: 1,
    paths: [{ d: "M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z", variant: "main" }],
  },
  // Icons
  {
    shapeType: "star",
    category: "icon",
    label: "Star",
    defaultFill: "#FACC15",
    defaultStroke: "#92400E",
    defaultStrokeWidthMm: 0.6,
    defaultAspectRatio: 1,
    paths: [
      {
        d: "M50 6 L62.9 33.6 L93.2 37.8 L71.1 59.1 L76.6 89.2 L50 74.8 L23.4 89.2 L28.9 59.1 L6.8 37.8 L37.1 33.6 Z",
        variant: "main",
      },
    ],
  },
  {
    shapeType: "heart",
    category: "icon",
    label: "Heart",
    defaultFill: "#F43F5E",
    defaultStroke: "#9F1239",
    defaultStrokeWidthMm: 0.5,
    defaultAspectRatio: 1,
    paths: [
      {
        d: "M50 88 C50 88 10 62 10 34 C10 19 22 9 34 9 C43 9 48 15 50 20 C52 15 57 9 66 9 C78 9 90 19 90 34 C90 62 50 88 50 88 Z",
        variant: "main",
      },
    ],
  },
  {
    shapeType: "bolt",
    category: "icon",
    label: "Lightning",
    defaultFill: "#FB923C",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.5,
    defaultAspectRatio: 0.85,
    paths: [{ d: "M58 6 L20 55 H48 L42 94 L82 43 H54 Z", variant: "main" }],
  },
  {
    shapeType: "shield",
    category: "icon",
    label: "Shield",
    defaultFill: "#3B82F6",
    defaultStroke: "#1E3A8A",
    defaultStrokeWidthMm: 0.7,
    defaultAspectRatio: 0.9,
    paths: [
      {
        d: "M50 7 L86 20 V48 C86 72 68 86 50 93 C32 86 14 72 14 48 V20 Z",
        variant: "main",
      },
    ],
  },
  {
    shapeType: "sparkles",
    category: "icon",
    label: "Sparkles",
    defaultFill: "#FDE047",
    defaultStroke: "#B45309",
    defaultStrokeWidthMm: 0.45,
    defaultAspectRatio: 1,
    paths: [
      {
        d: "M46 10 C48 34 62 46 86 48 C62 50 48 62 46 86 C44 62 30 50 6 48 C30 46 44 34 46 10 Z",
        variant: "main",
      },
      {
        d: "M78 12 C79 20 83 24 91 25 C83 26 79 30 78 38 C77 30 73 26 65 25 C73 24 77 20 78 12 Z",
        variant: "main",
      },
    ],
  },
  {
    shapeType: "crown",
    category: "icon",
    label: "Crown",
    defaultFill: "#FBBF24",
    defaultStroke: "#78350F",
    defaultStrokeWidthMm: 0.55,
    defaultAspectRatio: 1.2,
    paths: [
      { d: "M12 72 L8 28 L33 48 L50 18 L67 48 L92 28 L88 72 Z", variant: "main" },
      { d: "M14 78 H86 V88 H14 Z", variant: "main" },
    ],
  },
  {
    shapeType: "arrow-right",
    category: "icon",
    label: "Arrow",
    defaultFill: "#18181B",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.4,
    defaultAspectRatio: 1.4,
    paths: [{ d: "M8 38 H56 V20 L92 50 L56 80 V62 H8 Z", variant: "main" }],
  },
  {
    shapeType: "award",
    category: "icon",
    label: "Award",
    defaultFill: "#F59E0B",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.55,
    defaultAspectRatio: 0.85,
    paths: [
      { d: "M35 58 L26 93 L50 82 L74 93 L65 58 Z", variant: "main" },
      { d: "M50 8 A28 28 0 1 1 49.99 8 Z", variant: "main" },
    ],
  },
  // Badges & Stickers
  {
    shapeType: "pill",
    category: "badge",
    label: "Pill Tag",
    defaultFill: "#ECFDF5",
    defaultStroke: "#059669",
    defaultStrokeWidthMm: 0.7,
    defaultAspectRatio: 2.2,
    paths: [{ d: "M24 20 H76 A30 30 0 0 1 76 80 H24 A30 30 0 0 1 24 20 Z", variant: "main" }],
  },
  {
    shapeType: "ribbon",
    category: "badge",
    label: "Banner Ribbon",
    defaultFill: "#C84B1F",
    defaultStroke: "#18181B",
    defaultStrokeWidthMm: 0.55,
    defaultAspectRatio: 2.4,
    paths: [{ d: "M6 24 H94 L83 50 L94 76 H6 L17 50 Z", variant: "main" }],
  },
  {
    shapeType: "starburst",
    category: "badge",
    label: "Sticker Seal",
    defaultFill: "#FFE4E6",
    defaultStroke: "#E11D48",
    defaultStrokeWidthMm: 0.65,
    defaultAspectRatio: 1,
    paths: [{ d: buildStarburstPath(12, 46, 37), variant: "main" }],
  },
  {
    shapeType: "check-badge",
    category: "badge",
    label: "Verified Sticker",
    defaultFill: "#10B981",
    defaultStroke: "#065F46",
    defaultStrokeWidthMm: 0.6,
    defaultAspectRatio: 1,
    paths: [
      { d: buildStarburstPath(10, 46, 39), variant: "main" },
      { d: "M32 51 L45 64 L70 37", variant: "detail-stroke" },
    ],
  },
  {
    shapeType: "verified-seal",
    category: "badge",
    label: "Stamp Badge",
    defaultFill: "#FEF3C7",
    defaultStroke: "#D97706",
    defaultStrokeWidthMm: 0.75,
    defaultAspectRatio: 1,
    paths: [
      { d: buildStarburstPath(14, 46, 40), variant: "main" },
      { d: "M50 18 A32 32 0 1 1 49.99 18 Z", variant: "detail-stroke" },
    ],
  },
];

export function findDesignElementPreset(
  shapeType?: ShapeElementType,
): DesignElementPreset | undefined {
  if (!shapeType) return undefined;
  return DESIGN_ELEMENT_PRESETS.find((item) => item.shapeType === shapeType);
}

export interface PastelGradientPreset {
  id: string;
  label: string;
  fromHex: string;
  toHex: string;
  angleDeg: number;
}

export const PASTEL_GRADIENT_PRESETS: PastelGradientPreset[] = [
  { id: "peach-blush", label: "Peach Blush", fromHex: "#FFE4D6", toHex: "#FFF7ED", angleDeg: 135 },
  { id: "mint-sky", label: "Mint Sky", fromHex: "#D1FAE5", toHex: "#E0F2FE", angleDeg: 135 },
  { id: "lavender-cream", label: "Lavender Cream", fromHex: "#EDE9FE", toHex: "#FDF2F8", angleDeg: 135 },
  { id: "butter-rose", label: "Butter Rose", fromHex: "#FEF3C7", toHex: "#FCE7F3", angleDeg: 135 },
  { id: "sage-mist", label: "Sage Mist", fromHex: "#ECFDF5", toHex: "#F1F5F9", angleDeg: 180 },
  { id: "sunset-sorbet", label: "Sunset Sorbet", fromHex: "#FED7AA", toHex: "#FBCFE8", angleDeg: 120 },
];

export const COLOR_PALETTE_SWATCHES: string[] = [
  "#FFFFFF",
  "#FAF9F5",
  "#FEF3C7",
  "#FFE4E6",
  "#ECFDF5",
  "#EFF6FF",
  "#F5F3FF",
  "#18181B",
  "#C84B1F",
  "#2563EB",
  "#059669",
  "#E11D48",
];

export const BACKGROUND_PATTERNS: Array<{
  id: BackgroundPatternType;
  label: string;
}> = [
  { id: "none", label: "None" },
  { id: "dots", label: "Dots" },
  { id: "grid", label: "Soft Grid" },
  { id: "stripes", label: "Stripes" },
  { id: "confetti", label: "Confetti" },
  { id: "hearts", label: "Tiny Hearts" },
];

/** Maps semantic typography weight names to numeric SVG/CSS font weights. */
export function resolveSvgFontWeight(weight?: TextFontWeight): string {
  switch (weight) {
    case "light":
      return "300";
    case "medium":
      return "500";
    case "bold":
      return "700";
    default:
      return "400";
  }
}

/** Validates and normalizes any user-entered HEX string into `#RRGGBB` when valid. */
export function normalizeHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, "");
  if (/^[0-9A-Fa-f]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9A-Fa-f]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split("")
      .map((c) => c + c)
      .join("");
    return `#${expanded.toUpperCase()}`;
  }
  return null;
}

/** Computes a SVG `linearGradient` vector `(x1,y1,x2,y2)` percentage pair for an angle in degrees. */
export function gradientCoordsForAngle(angleDeg = 135): {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
} {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const clampPct = (v: number) => `${Math.round(Math.max(0, Math.min(100, v)))}%`;
  return {
    x1: clampPct(50 - dx * 50),
    y1: clampPct(50 - dy * 50),
    x2: clampPct(50 + dx * 50),
    y2: clampPct(50 + dy * 50),
  };
}

/** Builds inner SVG markup strings for subtle background patterns inside `<pattern>` elements. */
export function buildBackgroundPatternMarkup(
  pattern: BackgroundPatternType,
  colorHex: string,
  opacity: number,
): { size: number; markup: string } | null {
  const safeColor = normalizeHexColor(colorHex) ?? "#0F172A";
  const safeOpacity = Math.max(0.02, Math.min(0.8, opacity)).toFixed(2);
  switch (pattern) {
    case "dots":
      return {
        size: 12,
        markup: `<circle cx="3" cy="3" r="0.9" fill="${safeColor}" fill-opacity="${safeOpacity}" /><circle cx="9" cy="9" r="0.9" fill="${safeColor}" fill-opacity="${safeOpacity}" />`,
      };
    case "grid":
      return {
        size: 10,
        markup: `<path d="M 10 0 L 0 0 0 10" fill="none" stroke="${safeColor}" stroke-opacity="${safeOpacity}" stroke-width="0.3" />`,
      };
    case "stripes":
      return {
        size: 10,
        markup: `<path d="M -2 2 L 2 -2 M 0 10 L 10 0 M 8 12 L 12 8" stroke="${safeColor}" stroke-opacity="${safeOpacity}" stroke-width="0.65" />`,
      };
    case "confetti":
      return {
        size: 18,
        markup: `<rect x="3" y="3" width="2" height="0.9" rx="0.4" transform="rotate(28 4 3.5)" fill="${safeColor}" fill-opacity="${safeOpacity}" /><circle cx="13" cy="6" r="0.8" fill="${safeColor}" fill-opacity="${safeOpacity}" /><rect x="9" y="13" width="2.2" height="0.9" rx="0.4" transform="rotate(-32 10 13.5)" fill="${safeColor}" fill-opacity="${safeOpacity}" />`,
      };
    case "hearts":
      return {
        size: 16,
        markup: `<path d="M8 10.6 C8 10.6 5.2 8.7 5.2 6.8 C5.2 5.8 6 5.1 6.9 5.1 C7.5 5.1 7.8 5.5 8 5.8 C8.2 5.5 8.5 5.1 9.1 5.1 C10 5.1 10.8 5.8 10.8 6.8 C10.8 8.7 8 10.6 8 10.6 Z" fill="${safeColor}" fill-opacity="${safeOpacity}" />`,
      };
    default:
      return null;
  }
}

/** Builds clean flip + rotation SVG transform around element center `(cx, cy)`. */
export function buildElementSvgTransform(options: {
  rotationDeg: number;
  cx: number;
  cy: number;
  flipX?: boolean;
  flipY?: boolean;
}): string | undefined {
  const { rotationDeg, cx, cy, flipX, flipY } = options;
  const parts: string[] = [];
  if (rotationDeg !== 0) {
    parts.push(`rotate(${rotationDeg} ${cx.toFixed(2)} ${cy.toFixed(2)})`);
  }
  if (flipX || flipY) {
    const sx = flipX ? -1 : 1;
    const sy = flipY ? -1 : 1;
    parts.push(
      `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${sx} ${sy}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`,
    );
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}

/** Computes deterministic SVG ID prefix so `<defs>` IDs never collide across previews. */
export function buildDeterministicSvgScopeId(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `dh_${(hash >>> 0).toString(36)}`;
}

/** Formats element filter ID safely for both Canvas & SVG Renderer. */
export function hasShadowEnabled(el: CanvasElement): boolean {
  return Boolean(el.shadowEnabled);
}
