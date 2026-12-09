/**
 * Core domain types for Digital Heroes (Parts 1–5).
 * Shared cleanly across UI, Server APIs, and future mobile clients (PRD §14).
 */

export type UserRole = "visitor" | "customer" | "admin";
export type AuthenticatedRole = Exclude<UserRole, "visitor">;
export type AccountStatus = "active" | "suspended" | "pending";

export type DivisionSlug =
  | "labels-stickers"
  | "race-event-numbers"
  | "mtb-boards"
  | "stamps"
  | "trophies"
  | "laser-cut-work";

export type Orientation = "portrait" | "landscape" | "square";

export type PipelineStage =
  | "QUOTE"
  | "ORDER"
  | "ARTWORK"
  | "PROOF"
  | "PRODUCTION"
  | "COMPLETED";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  billingEmail: string | null;
  vatNumber: string | null;
  createdAt: string;
}

export interface Profile {
  id: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  role: AuthenticatedRole;
  organizationId: string | null;
  accountStatus: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Division {
  id: string;
  name: string;
  slug: DivisionSlug | string;
  tagline: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ProductParameterSchema {
  minWidthMm: number;
  maxWidthMm: number;
  minHeightMm: number;
  maxHeightMm: number;
  defaultWidthMm: number;
  defaultHeightMm: number;
  allowedOrientations: Orientation[];
  minQuantity: number;
  supportsCsvVariableData: boolean;
  defaultBleedMm: number;
  targetDpi: number;
}

export interface Product {
  id: string;
  divisionId: string;
  name: string;
  slug: string;
  summary: string;
  parameterSchema: ProductParameterSchema;
  isActive: boolean;
}

export interface GalleryItem {
  id: string;
  divisionId: string;
  productId: string | null;
  title: string;
  specsSummary: string;
  imageUrl: string;
  sortOrder: number;
}

export interface ProductMaterial {
  id: string;
  productId: string;
  name: string;
  code: string;
  finish: string;
  costMultiplier: number;
  thicknessLabel: string;
  isActive: boolean;
}

export interface PrintAreaBounds {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface PlaceholderRule {
  id: string;
  key: string;
  label: string;
  type: "text" | "variable_text";
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  defaultText: string;
  fontFamily: "sans" | "mono" | "display";
  fontWeight: "normal" | "bold";
  minFontSizePt: number;
  maxFontSizePt: number;
  shrinkToFit: boolean;
  minTrackingEm: number;
  maxTrackingEm: number;
  colorHex: string;
  align: "left" | "center" | "right";
}

export interface ProductTemplate {
  id: string;
  productId: string;
  templateGroupId: string;
  name: string;
  orientation: Orientation;
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
  dpi: number;
  printAreaBounds: PrintAreaBounds;
  placeholders: PlaceholderRule[];
}

export interface PricingRule {
  id: string;
  productId: string;
  baseSetupFee: number;
  ratePerSqCm: number;
  minUnitPrice: number;
  vatRate: number;
}

export interface VolumeDiscountTier {
  id: string;
  productId: string;
  minQuantity: number;
  discountPercent: number;
}

export interface PriceBreakdown {
  widthMm: number;
  heightMm: number;
  areaSqCm: number;
  quantity: number;
  materialMultiplier: number;
  baseUnitPriceExVat: number;
  discountPercent: number;
  discountTierMinQty: number | null;
  unitPriceExVatAfterDiscount: number;
  subtotalExVat: number;
  discountTotalExVat: number;
  vatRate: number;
  vatAmount: number;
  totalIncVat: number;
  unitPriceIncVat: number;
}

export type TextFontWeight = "light" | "normal" | "medium" | "bold";

export type ShapeElementType =
  | "rect"
  | "circle"
  | "line"
  | "triangle"
  | "diamond"
  | "hexagon"
  | "star"
  | "heart"
  | "bolt"
  | "shield"
  | "sparkles"
  | "award"
  | "crown"
  | "arrow-right"
  | "pill"
  | "starburst"
  | "ribbon"
  | "check-badge"
  | "verified-seal";

export type BackgroundPatternType =
  | "none"
  | "dots"
  | "grid"
  | "stripes"
  | "confetti"
  | "hearts";

export interface BackgroundSettings {
  fillType?: "solid" | "gradient";
  gradientFromHex?: string;
  gradientToHex?: string;
  gradientAngleDeg?: number;
  opacity?: number;
  imageDataUrl?: string;
  imageStoragePath?: string;
  pattern?: BackgroundPatternType;
  patternColorHex?: string;
  patternOpacity?: number;
}

export interface CanvasElement {
  id: string;
  kind: "text" | "logo" | "shape";
  layerName?: string;
  visible?: boolean;
  locked?: boolean;
  opacity?: number;
  placeholderKey?: string;
  text?: string;
  fontFamily?: "sans" | "mono" | "display";
  fontSizePt?: number;
  fontWeight?: TextFontWeight;
  letterSpacingEm?: number;
  lineHeight?: number;
  textStrokeColorHex?: string;
  textStrokeWidthMm?: number;
  shadowEnabled?: boolean;
  shadowColorHex?: string;
  shadowOpacity?: number;
  shadowBlurMm?: number;
  shadowOffsetXMm?: number;
  shadowOffsetYMm?: number;
  colorHex?: string;
  align?: "left" | "center" | "right";
  logoDataUrl?: string;
  logoStoragePath?: string;
  naturalAspectRatio?: number;
  lockAspectRatio?: boolean;
  borderColorHex?: string;
  borderWidthMm?: number;
  flipX?: boolean;
  flipY?: boolean;
  shapeType?: ShapeElementType;
  fillColorHex?: string;
  strokeColorHex?: string;
  strokeWidthMm?: number;
  cornerRadiusMm?: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  shrinkToFit?: boolean;
  minFontSizePt?: number;
  maxFontSizePt?: number;
  minTrackingEm?: number;
  maxTrackingEm?: number;
}

export interface DesignDocumentState {
  mode: "designer" | "upload";
  orientation?: Orientation;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  dpi: number;
  printAreaBounds: PrintAreaBounds;
  backgroundColorHex: string;
  background?: BackgroundSettings;
  elements: CanvasElement[];
  uploadedArtwork?: {
    fileName: string;
    fileFormat: "pdf" | "svg" | "ai" | "png";
    storagePath: string;
    fileSizeBytes: number;
  };
  csvMerge?: {
    fileName: string;
    storagePath: string;
    rowCount: number;
    columnMapping: Record<string, string>;
    sampleRows: Array<Record<string, string>>;
  };
}
