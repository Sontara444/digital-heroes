import { Suspense } from "react";
import Link from "next/link";
import { requireCustomerUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/auth/SignOutButton";
import {
  CustomerDashboardClient,
  type CustomerOrderSummary,
  type CustomerProofSummary,
  type CustomerSavedDesignSummary,
} from "@/components/dashboard/CustomerDashboardClient";
import type { PipelineStage } from "@/types/domain";

async function CustomerDashboardContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ order?: string }>;
}) {
  const [{ profile, userId }, searchParams] = await Promise.all([
    requireCustomerUser(),
    searchParamsPromise,
  ]);

  const supabase = await createSupabaseServerClient();

  // Strictly customer-scoped queries (never queries print_jobs or print_files per PRD §10)
  const [ordersRes, designsRes, proofsRes, productsRes] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, order_number, pipeline_stage, subtotal_ex_vat, vat_total, total_inc_vat, created_at, order_items(quantity, configuration_snapshot, product_id), invoices(id)",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("saved_designs")
      .select(
        "id, title, product_id, configuration_snapshot, design_score_meta, preview_svg, created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("proofs")
      .select(
        "id, saved_design_id, version_label, status, revision_notes, preview_svg, created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase.from("products").select("id, name, slug"),
  ]);

  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, { name: p.name, slug: p.slug }]),
  );

  const designMap = new Map(
    (designsRes.data ?? []).map((d) => [d.id, d]),
  );

  const orders: CustomerOrderSummary[] = (ordersRes.data ?? []).map((o) => {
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

    return {
      id: o.id,
      orderNumber: o.order_number,
      pipelineStage: o.pipeline_stage as PipelineStage,
      totalIncVat: Number(o.total_inc_vat),
      subtotalExVat: Number(o.subtotal_ex_vat),
      vatTotal: Number(o.vat_total),
      createdAt: o.created_at,
      productName: String(snap.productName ?? product?.name ?? "Custom Print Job"),
      quantity: Number(firstItem?.quantity ?? snap.quantity ?? 1),
      proofVersion: String(snap.proofVersion ?? "v1"),
      hasInvoice: invoices.length > 0,
    };
  });

  const savedDesigns: CustomerSavedDesignSummary[] = (designsRes.data ?? []).map(
    (d) => {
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
        materialName: String(snap.materialName ?? "Standard"),
        quantity: Number(snap.quantity ?? 50),
        readinessScore: Number(scoreMeta.readinessScore ?? 100),
        dpi: Number(scoreMeta.dpi ?? 300),
        bleedMm: Number(scoreMeta.bleedMm ?? 3),
        previewSvg: d.preview_svg ?? null,
        createdAt: d.created_at,
      };
    },
  );

  const proofs: CustomerProofSummary[] = (proofsRes.data ?? []).map((p) => {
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#DCD7CC] pb-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#C84B1F]">
            Customer Portal
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            {profile.fullName ?? profile.email}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/configure"
            className="rounded-lg bg-[#C84B1F] px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white transition hover:bg-[#AD3D16]"
          >
            New Print Order
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-800 transition hover:border-zinc-950"
          >
            Storefront
          </Link>
          <SignOutButton />
        </div>
      </div>

      <CustomerDashboardClient
        profile={profile}
        orders={orders}
        savedDesigns={savedDesigns}
        proofs={proofs}
        highlightedOrderNumber={searchParams.order}
      />
    </div>
  );
}

export default function CustomerDashboardPage(props: {
  searchParams: Promise<{ order?: string }>;
}) {
  return (
    <main className="min-h-screen bg-[#F4F2ED]">
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-12">
            <div className="h-64 animate-pulse rounded-2xl border border-[#DCD7CC] bg-white" />
          </div>
        }
      >
        <CustomerDashboardContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </main>
  );
}
