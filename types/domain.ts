/**
 * Core domain types for Digital Heroes (Part 1: Foundation & Product Catalogue).
 * Designed cleanly in a shared module so future API/mobile consumers (PRD §14)
 * can reuse the exact same data contracts.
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

/**
 * Corporate / multi-account ordering entity (PRD §14 extensibility).
 */
export interface Organization {
  id: string;
  name: string;
  slug: string;
  billingEmail: string | null;
  vatNumber: string | null;
  createdAt: string;
}

/**
 * Application profile linked 1:1 to Supabase auth.users (PRD §03, §09, §10).
 */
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

/**
 * One of the 6 core print divisions (PRD §01, §04).
 */
export interface Division {
  id: string;
  name: string;
  slug: DivisionSlug | string;
  tagline: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

/**
 * Parameter bounds defining dynamic sizing & orientation options (PRD §04)
 * so one product models many variants without creating per-size SKUs.
 */
export interface ProductParameterSchema {
  minWidthMm: number;
  maxWidthMm: number;
  minHeightMm: number;
  maxHeightMm: number;
  defaultWidthMm: number;
  defaultHeightMm: number;
  allowedOrientations: Array<"portrait" | "landscape" | "square">;
  minQuantity: number;
  supportsCsvVariableData: boolean;
  defaultBleedMm: number;
  targetDpi: number;
}

/**
 * Parameter-driven product belonging to a print division (PRD §04).
 */
export interface Product {
  id: string;
  divisionId: string;
  name: string;
  slug: string;
  summary: string;
  parameterSchema: ProductParameterSchema;
  isActive: boolean;
}

/**
 * Live work gallery item showcasing real print production by division (PRD §12).
 */
export interface GalleryItem {
  id: string;
  divisionId: string;
  productId: string | null;
  title: string;
  specsSummary: string;
  imageUrl: string;
  sortOrder: number;
}
