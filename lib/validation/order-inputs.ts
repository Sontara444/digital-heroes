import { z } from "zod";

/**
 * Shared hard upper bounds for order/pricing inputs.
 * These sit in front of the per-product schema checks
 * (`validateConfigurationDimensions`) so absurd values (1e308 mm, 2^53 units,
 * megabyte-long strings) are rejected before any database work happens.
 */
export const MAX_DIMENSION_MM = 5000;
export const MAX_ORDER_QUANTITY = 100_000;

export const dimensionMm = z.number().finite().positive().max(MAX_DIMENSION_MM);
export const orderQuantity = z.number().int().positive().max(MAX_ORDER_QUANTITY);
export const productSlug = z.string().trim().min(1).max(120);
export const materialCode = z.string().trim().max(64).optional();

export const shippingAddressSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  company: z.string().trim().max(120).optional(),
  line1: z.string().trim().min(3).max(200),
  city: z.string().trim().min(2).max(100),
  postcode: z.string().trim().min(3).max(20),
  country: z.string().trim().min(2).max(80).default("United Kingdom"),
});
