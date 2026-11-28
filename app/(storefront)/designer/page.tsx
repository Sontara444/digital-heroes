import { Suspense } from "react";
import { getCurrentSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import {
  WebToPrintDesigner,
  type InitialSavedDesignData,
} from "@/components/designer/WebToPrintDesigner";
import type { DesignDocumentState, Orientation } from "@/types/domain";

async function DesignerContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    product?: string;
    w?: string;
    h?: string;
    ori?: string;
    mat?: string;
    qty?: string;
    designId?: string;
  }>;
}) {
  const [params, bundles, session] = await Promise.all([
    searchParamsPromise,
    getAllConfigurationBundles(),
    getCurrentSession(),
  ]);

  let initialSavedDesign: InitialSavedDesignData | undefined;
  if (params.designId && session) {
    const supabase = await createSupabaseServerClient();
    const [{ data: saved }, { data: proofs }] = await Promise.all([
      supabase
        .from("saved_designs")
        .select("id, title, product_id, configuration_snapshot, design_state")
        .eq("id", params.designId)
        .eq("user_id", session.userId)
        .single(),
      supabase
        .from("proofs")
        .select("id, version_number, version_label, status, preview_svg, revision_notes")
        .eq("saved_design_id", params.designId)
        .eq("user_id", session.userId)
        .order("version_number", { ascending: false }),
    ]);

    if (saved) {
      const matchedBundle = bundles.find((b) => b.product.id === saved.product_id);
      const snap = (saved.configuration_snapshot ?? {}) as Record<string, unknown>;
      initialSavedDesign = {
        id: saved.id,
        title: saved.title,
        productSlug:
          matchedBundle?.product.slug ??
          String(snap.productSlug ?? bundles[0].product.slug),
        materialCode: String(snap.materialCode ?? "std"),
        orientation:
          snap.orientation === "portrait" ||
          snap.orientation === "landscape" ||
          snap.orientation === "square"
            ? (snap.orientation as Orientation)
            : undefined,
        quantity: typeof snap.quantity === "number" ? snap.quantity : undefined,
        designState: saved.design_state as DesignDocumentState,
        proofs: (proofs ?? []).map((p) => ({
          id: p.id,
          versionNumber: p.version_number,
          versionLabel: p.version_label,
          status: p.status as "pending_review" | "changes_requested" | "approved",
          previewSvg: p.preview_svg,
          revisionNotes: p.revision_notes,
        })),
      };
    }
  }

  const parsedW = params.w ? Number(params.w) : undefined;
  const parsedH = params.h ? Number(params.h) : undefined;
  const parsedQty = params.qty ? Number(params.qty) : undefined;
  const parsedOri =
    params.ori === "portrait" || params.ori === "landscape" || params.ori === "square"
      ? (params.ori as Orientation)
      : undefined;

  return (
    <WebToPrintDesigner
      bundles={bundles}
      initialProductSlug={initialSavedDesign?.productSlug ?? params.product}
      initialWidthMm={
        initialSavedDesign?.designState.widthMm ??
        (Number.isFinite(parsedW) ? parsedW : undefined)
      }
      initialHeightMm={
        initialSavedDesign?.designState.heightMm ??
        (Number.isFinite(parsedH) ? parsedH : undefined)
      }
      initialOrientation={initialSavedDesign?.orientation ?? parsedOri}
      initialMaterialCode={initialSavedDesign?.materialCode ?? params.mat}
      initialQuantity={
        initialSavedDesign?.quantity ??
        (Number.isFinite(parsedQty) ? parsedQty : undefined)
      }
      initialSavedDesign={initialSavedDesign}
    />
  );
}

export default function DesignerPage(props: {
  searchParams: Promise<{
    product?: string;
    w?: string;
    h?: string;
    ori?: string;
    mat?: string;
    qty?: string;
    designId?: string;
  }>;
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8 border-b border-gray-200 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900">
          Online Designer &amp; Proofs
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-gray-600">
          Design inside printable zones, upload finished PDF/SVG/AI/PNG artwork, or
          attach a CSV file for variable-data runs.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-[520px] animate-pulse rounded-lg border border-gray-200 bg-gray-50" />
        }
      >
        <DesignerContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </main>
  );
}
