import { Suspense } from "react";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { buildLoginRedirectUrl } from "@/lib/auth/redirect-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getStorefrontConfigurationBundles } from "@/lib/services/pricing-catalogue";
import {
  WebToPrintDesigner,
  type InitialSavedDesignData,
} from "@/components/designer/WebToPrintDesigner";
import { DesignerSkeleton } from "@/components/ui/Skeleton";
import { StorefrontPageHeader } from "@/components/layout/StorefrontPageHeader";
import type { DesignDocumentState, Orientation } from "@/types/domain";

function buildDesignerPath(params: {
  product?: string;
  w?: string;
  h?: string;
  ori?: string;
  mat?: string;
  qty?: string;
  designId?: string;
  tpl?: string;
}): string {
  const query = new URLSearchParams();
  if (params.product) query.set("product", params.product);
  if (params.w) query.set("w", params.w);
  if (params.h) query.set("h", params.h);
  if (params.ori) query.set("ori", params.ori);
  if (params.mat) query.set("mat", params.mat);
  if (params.qty) query.set("qty", params.qty);
  if (params.designId) query.set("designId", params.designId);
  if (params.tpl) query.set("tpl", params.tpl);
  const qs = query.toString();
  return qs ? `/designer?${qs}` : "/designer";
}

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
    tpl?: string;
  }>;
}) {
  const params = await searchParamsPromise;
  const currentPath = buildDesignerPath(params);
  const [session, bundles] = await Promise.all([
    requireAuthenticatedUser(buildLoginRedirectUrl(currentPath)),
    getStorefrontConfigurationBundles(),
  ]);

  let initialSavedDesign: InitialSavedDesignData | undefined;
  if (params.designId) {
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
      const savedState = saved.design_state as DesignDocumentState;
      const rawOrientation = snap.orientation ?? savedState?.orientation;
      initialSavedDesign = {
        id: saved.id,
        title: saved.title,
        productSlug:
          matchedBundle?.product.slug ??
          String(snap.productSlug ?? bundles[0].product.slug),
        materialCode: String(snap.materialCode ?? "std"),
        orientation:
          rawOrientation === "portrait" ||
          rawOrientation === "landscape" ||
          rawOrientation === "square"
            ? (rawOrientation as Orientation)
            : undefined,
        quantity: typeof snap.quantity === "number" ? snap.quantity : undefined,
        designState: savedState,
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
      initialTemplateId={params.tpl}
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
    tpl?: string;
  }>;
}) {
  return (
    <main className="bg-slate-50">
      <StorefrontPageHeader
        compact
        title="Online designer"
        description="Design inside the safe print zone, upload finished PDF/SVG/AI/PNG artwork, or merge a CSV for variable-data runs."
        crumbs={[{ label: "Home", href: "/" }, { label: "Designer" }]}
      />
      <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-5 lg:px-6">
        <Suspense fallback={<DesignerSkeleton />}>
          <DesignerContent searchParamsPromise={props.searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
