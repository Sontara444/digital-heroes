import { Suspense } from "react";
import Link from "next/link";
import { StorefrontPageHeader } from "@/components/layout/StorefrontPageHeader";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { buildLoginRedirectUrl } from "@/lib/auth/redirect-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { calculateConfigurationPrice } from "@/lib/domain/pricing";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { CheckoutSkeleton } from "@/components/ui/Skeleton";

function buildCheckoutPath(params: {
  designId?: string;
  proofId?: string;
  qty?: string;
  mat?: string;
  w?: string;
  h?: string;
  cancelled?: string;
}): string {
  const query = new URLSearchParams();
  if (params.designId) query.set("designId", params.designId);
  if (params.proofId) query.set("proofId", params.proofId);
  if (params.qty) query.set("qty", params.qty);
  if (params.mat) query.set("mat", params.mat);
  if (params.w) query.set("w", params.w);
  if (params.h) query.set("h", params.h);
  if (params.cancelled) query.set("cancelled", params.cancelled);
  const qs = query.toString();
  return qs ? `/checkout?${qs}` : "/checkout";
}

async function CheckoutContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    designId?: string;
    proofId?: string;
    qty?: string;
    mat?: string;
    w?: string;
    h?: string;
    cancelled?: string;
  }>;
}) {
  const params = await searchParamsPromise;
  const currentPath = buildCheckoutPath(params);
  const [session, bundles] = await Promise.all([
    requireAuthenticatedUser(buildLoginRedirectUrl(currentPath)),
    getAllConfigurationBundles(),
  ]);

  if (!params.designId || !params.proofId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center">
        <h2 className="text-lg font-semibold text-slate-900">
          No approved proof selected
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Configure a product, design your artwork, and approve a proof version first.
        </p>
        <Link
          href="/configure"
          className="mt-5 inline-flex rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white"
        >
          Start New Configuration
        </Link>
      </div>
    );
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: design }, { data: proof }] = await Promise.all([
    supabase
      .from("saved_designs")
      .select("id, product_id, title, configuration_snapshot, preview_svg")
      .eq("id", params.designId)
      .eq("user_id", session.userId)
      .single(),
    supabase
      .from("proofs")
      .select("id, version_label, status, preview_svg")
      .eq("id", params.proofId)
      .eq("user_id", session.userId)
      .single(),
  ]);

  if (!design || !proof || proof.status !== "approved") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-8 text-center">
        <h2 className="text-lg font-semibold text-amber-950">
          Proof Approval Required
        </h2>
        <p className="mt-2 text-sm text-amber-900">
          Only designs with an approved proof version can proceed to checkout.
        </p>
        <Link
          href="/dashboard/proofs"
          className="mt-5 inline-flex rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white"
        >
          Review your proofs
        </Link>
      </div>
    );
  }

  const bundle = bundles.find((b) => b.product.id === design.product_id) ?? bundles[0];
  const snap = (design.configuration_snapshot ?? {}) as Record<string, unknown>;
  const widthMm = Number(params.w ?? snap.widthMm ?? bundle.product.parameterSchema.defaultWidthMm);
  const heightMm = Number(params.h ?? snap.heightMm ?? bundle.product.parameterSchema.defaultHeightMm);
  const quantity = Number(params.qty ?? snap.quantity ?? bundle.product.parameterSchema.minQuantity);
  const materialCode = String(params.mat ?? snap.materialCode ?? bundle.materials[0]?.code ?? "std");
  const material =
    bundle.materials.find((m) => m.code === materialCode) ?? bundle.materials[0];

  const breakdown = calculateConfigurationPrice({
    parameterSchema: bundle.product.parameterSchema,
    pricingRule: bundle.pricingRule,
    discountTiers: bundle.discountTiers,
    materialMultiplier: material?.costMultiplier ?? 1,
    widthMm,
    heightMm,
    quantity,
  });

  return (
    <CheckoutView
      designId={design.id}
      designTitle={design.title}
      proofId={proof.id}
      proofVersion={proof.version_label}
      previewSvg={proof.preview_svg ?? design.preview_svg ?? ""}
      productName={bundle.product.name}
      materialName={material?.name ?? "Standard"}
      materialCode={material?.code ?? "std"}
      widthMm={widthMm}
      heightMm={heightMm}
      breakdown={breakdown}
      customerName={session.profile.fullName ?? session.email}
      customerEmail={session.email}
      paymentCancelled={params.cancelled === "1"}
    />
  );
}

export default function CheckoutPage(props: {
  searchParams: Promise<{
    designId?: string;
    proofId?: string;
    qty?: string;
    mat?: string;
    w?: string;
    h?: string;
    cancelled?: string;
  }>;
}) {
  return (
    <main className="bg-slate-50">
      <StorefrontPageHeader
        compact
        title="Checkout"
        description="Review your approved proof and complete your order."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Proofs", href: "/dashboard/proofs" }, { label: "Checkout" }]}
      />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Suspense fallback={<CheckoutSkeleton />}>
        <CheckoutContent searchParamsPromise={props.searchParams} />
      </Suspense>
      </div>
    </main>
  );
}
