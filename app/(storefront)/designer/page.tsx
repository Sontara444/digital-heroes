import { Suspense } from "react";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { WebToPrintDesigner } from "@/components/designer/WebToPrintDesigner";
import { Badge } from "@/components/ui/Badge";
import type { Orientation } from "@/types/domain";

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
  }>;
}) {
  const [params, bundles] = await Promise.all([
    searchParamsPromise,
    getAllConfigurationBundles(),
  ]);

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
      initialProductSlug={params.product}
      initialWidthMm={Number.isFinite(parsedW) ? parsedW : undefined}
      initialHeightMm={Number.isFinite(parsedH) ? parsedH : undefined}
      initialOrientation={parsedOri}
      initialMaterialCode={params.mat}
      initialQuantity={Number.isFinite(parsedQty) ? parsedQty : undefined}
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
  }>;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 border-b border-[#DCD7CC] pb-5">
        <Badge tone="accent">Web-to-Print Designer &amp; Proof Control</Badge>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950">
          Design inside printable zones &amp; approve your proof
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-zinc-600">
          Every text and logo layer is locked inside the safe print area with automatic
          shrink-to-fit rules. Or upload finished PDF/SVG/AI/PNG artwork and CSV rosters.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-[520px] animate-pulse rounded-2xl border border-[#DCD7CC] bg-white" />
        }
      >
        <DesignerContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </main>
  );
}
