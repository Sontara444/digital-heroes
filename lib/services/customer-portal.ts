import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PipelineStage } from "@/types/domain";
import type { OrderPaymentStatus } from "@/components/ui/StatusBadge";

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  pipelineStage: PipelineStage;
  paymentStatus: OrderPaymentStatus;
  paymentProvider: string | null;
  totalIncVat: number;
  subtotalExVat: number;
  vatTotal: number;
  createdAt: string;
  productName: string;
  quantity: number;
  proofVersion: string;
  hasInvoice: boolean;
}

export interface CustomerSavedDesignSummary {
  id: string;
  title: string;
  productSlug: string;
  productName: string;
  widthMm: number;
  heightMm: number;
  materialCode?: string;
  materialName: string;
  quantity: number;
  readinessScore: number;
  dpi: number;
  bleedMm: number;
  previewSvg: string | null;
  createdAt: string;
}

export interface CustomerProofSummary {
  id: string;
  savedDesignId: string;
  designTitle: string;
  versionLabel: string;
  status: "pending_review" | "changes_requested" | "approved";
  revisionNotes: string | null;
  previewSvg: string;
  productSlug: string;
  widthMm: number;
  heightMm: number;
  materialCode: string;
  quantity: number;
  createdAt: string;
}

export interface CustomerPortalData {
  orders: CustomerOrderSummary[];
  savedDesigns: CustomerSavedDesignSummary[];
  proofs: CustomerProofSummary[];
}

type ProductLookup = Map<string, { name: string; slug: string }>;

/** RLS-scoped client, shared by every loader in one request. */
const getPortalClient = cache(() => createSupabaseServerClient());

/** Product id → name/slug lookup used to label orders, designs and proofs. */
const getProductLookup = cache(async (): Promise<ProductLookup> => {
  const supabase = await getPortalClient();
  const { data } = await supabase.from("products").select("id, name, slug");
  return new Map((data ?? []).map((p) => [p.id, { name: p.name, slug: p.slug }]));
});

/** Orders for one user (RLS-scoped). Memoised per request. */
export const getCustomerOrders = cache(
  async (userId: string): Promise<CustomerOrderSummary[]> => {
    const supabase = await getPortalClient();
    const [ordersRes, productMap] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id, order_number, pipeline_stage, subtotal_ex_vat, vat_total, total_inc_vat, created_at, order_items(quantity, configuration_snapshot, product_id), invoices(id), payments(status, provider)",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      getProductLookup(),
    ]);

    return (ordersRes.data ?? []).map((o) => {
      const items = Array.isArray(o.order_items) ? o.order_items : [];
      const firstItem = items[0] as
        | {
            quantity?: number;
            configuration_snapshot?: Record<string, unknown>;
            product_id?: string;
          }
        | undefined;
      const snap = firstItem?.configuration_snapshot ?? {};
      const product = firstItem?.product_id
        ? productMap.get(firstItem.product_id)
        : undefined;
      const invoices = Array.isArray(o.invoices) ? o.invoices : [];
      const payments = Array.isArray(o.payments)
        ? (o.payments as Array<{ status?: string; provider?: string }>)
        : [];
      const paidRow = payments.find((p) => p.status === "paid");
      const activePayment = paidRow ?? payments[0];
      const paymentStatus: OrderPaymentStatus =
        activePayment?.status === "paid" ||
        activePayment?.status === "pending" ||
        activePayment?.status === "failed"
          ? activePayment.status
          : "unknown";

      return {
        id: o.id,
        orderNumber: o.order_number,
        pipelineStage: o.pipeline_stage as PipelineStage,
        paymentStatus,
        paymentProvider: activePayment?.provider ?? null,
        totalIncVat: Number(o.total_inc_vat),
        subtotalExVat: Number(o.subtotal_ex_vat),
        vatTotal: Number(o.vat_total),
        createdAt: o.created_at,
        productName: String(snap.productName ?? product?.name ?? "Custom Print Job"),
        quantity: Number(firstItem?.quantity ?? snap.quantity ?? 1),
        proofVersion: String(snap.proofVersion ?? "v1"),
        hasInvoice: invoices.length > 0 && paymentStatus === "paid",
      };
    });
  },
);

/** Saved designs (including their SVG previews) for one user. Memoised per request. */
export const getCustomerSavedDesigns = cache(
  async (userId: string): Promise<CustomerSavedDesignSummary[]> => {
    const supabase = await getPortalClient();
    const [designsRes, productMap] = await Promise.all([
      supabase
        .from("saved_designs")
        .select(
          "id, title, product_id, configuration_snapshot, design_score_meta, preview_svg, created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      getProductLookup(),
    ]);

    return (designsRes.data ?? []).map((d) => {
      const snap = (d.configuration_snapshot ?? {}) as Record<string, unknown>;
      const scoreMeta = (d.design_score_meta ?? {}) as Record<string, unknown>;
      const prod = productMap.get(d.product_id);
      return {
        id: d.id,
        title: d.title,
        productSlug: String(snap.productSlug ?? prod?.slug ?? "custom-vinyl-sticker"),
        productName: String(snap.productName ?? prod?.name ?? "Print Product"),
        widthMm: Number(snap.widthMm ?? 80),
        heightMm: Number(snap.heightMm ?? 80),
        materialCode: String(snap.materialCode ?? "std"),
        materialName: String(snap.materialName ?? "Standard"),
        quantity: Number(snap.quantity ?? 50),
        readinessScore: Number(scoreMeta.readinessScore ?? 100),
        dpi: Number(scoreMeta.dpi ?? 300),
        bleedMm: Number(scoreMeta.bleedMm ?? 3),
        previewSvg: d.preview_svg ?? null,
        createdAt: d.created_at,
      };
    });
  },
);

/** Number of saved designs (head-only count, no SVG payloads). Memoised per request. */
export const getCustomerSavedDesignCount = cache(async (userId: string): Promise<number> => {
  const supabase = await getPortalClient();
  const { count } = await supabase
    .from("saved_designs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return count ?? 0;
});

/**
 * Proof versions for one user, labelled with their parent design.
 * Parent designs are loaded without their (large) SVG previews. Memoised per request.
 */
export const getCustomerProofs = cache(
  async (userId: string): Promise<CustomerProofSummary[]> => {
    const supabase = await getPortalClient();
    const [proofsRes, designsRes, productMap] = await Promise.all([
      supabase
        .from("proofs")
        .select(
          "id, saved_design_id, version_label, status, revision_notes, preview_svg, created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("saved_designs")
        .select("id, title, product_id, configuration_snapshot")
        .eq("user_id", userId),
      getProductLookup(),
    ]);

    const designMap = new Map((designsRes.data ?? []).map((d) => [d.id, d]));

    return (proofsRes.data ?? []).map((p) => {
      const parent = designMap.get(p.saved_design_id);
      const snap = (parent?.configuration_snapshot ?? {}) as Record<string, unknown>;
      const prod = parent ? productMap.get(parent.product_id) : undefined;
      return {
        id: p.id,
        savedDesignId: p.saved_design_id,
        designTitle: parent?.title ?? "Saved Design",
        versionLabel: p.version_label,
        status: p.status as CustomerProofSummary["status"],
        revisionNotes: p.revision_notes ?? null,
        previewSvg: p.preview_svg,
        productSlug: String(snap.productSlug ?? prod?.slug ?? "custom-vinyl-sticker"),
        widthMm: Number(snap.widthMm ?? 80),
        heightMm: Number(snap.heightMm ?? 80),
        materialCode: String(snap.materialCode ?? "std"),
        quantity: Number(snap.quantity ?? 50),
        createdAt: p.created_at,
      };
    });
  },
);

/** Proofs awaiting the customer's review (head-only count for the nav badge). */
export const getCustomerPendingProofCount = cache(async (userId: string): Promise<number> => {
  const supabase = await getPortalClient();
  const { count } = await supabase
    .from("proofs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "pending_review");
  return count ?? 0;
});

/**
 * Loads everything the customer portal shows for one user (RLS-scoped client).
 * Prefer the narrower loaders above; kept for callers that need everything.
 */
export const getCustomerPortalData = cache(
  async (userId: string): Promise<CustomerPortalData> => {
    const [orders, savedDesigns, proofs] = await Promise.all([
      getCustomerOrders(userId),
      getCustomerSavedDesigns(userId),
      getCustomerProofs(userId),
    ]);
    return { orders, savedDesigns, proofs };
  },
);
