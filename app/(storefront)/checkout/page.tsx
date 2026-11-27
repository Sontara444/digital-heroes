import { Suspense } from "react";
import Link from "next/link";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { calculateConfigurationPrice } from "@/lib/domain/pricing";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { Badge } from "@/components/ui/Badge";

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
  }>;
}) {
  const [session, params, bundles] = await Promise.all([
    requireAuthenticatedUser("/login?next=/checkout"),
    searchParamsPromise,
    getAllConfigurationBundles(),
  ]);

  if (!params.designId || !params.proofId) {
    return (
      <div className="rounded-2xl border border-[#DCD7CC] bg-white p-8 text-center">
        <h2 className="text-lg font-bold text-zinc-950">
          No approved proof selected
        </h2>
        <p className="mt-2 text-sm text-zinc-600">
          Configure a product, design your artwork, and approve a proof version first.
        </p>
        <Link
          href="/configure"
          className="mt-5 inline-flex rounded-lg bg-[#C84B1F] px-5 py-2.5 text-sm font-semibold text-white"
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
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
        <h2 className="text-lg font-bold text-amber-950">
          Proof Approval Gate Locked
        </h2>
        <p className="mt-2 text-sm text-amber-900">
          Only designs with an explicitly approved proof version can proceed to
          checkout.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Go to Dashboard Proofs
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
  }>;
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 border-b border-[#DCD7CC] pb-5">
        <Badge tone="accent">Integrated Checkout</Badge>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950">
          Complete order &amp; send to production
        </h1>
      </div>

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-2xl border border-[#DCD7CC] bg-white" />
        }
      >
        <CheckoutContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </main>
  );
}
