import { Suspense } from "react";
import { getCurrentSession } from "@/lib/auth/session";
import { getStorefrontConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { ProductConfigurator } from "@/components/configurator/ProductConfigurator";
import { ConfiguratorSkeleton } from "@/components/ui/Skeleton";
import { StorefrontPageHeader } from "@/components/layout/StorefrontPageHeader";
import type { Orientation } from "@/types/domain";

interface ConfigureSearchParams {
  product?: string;
  w?: string;
  h?: string;
  ori?: string;
  mat?: string;
  qty?: string;
  intent?: string;
}

async function ConfigureContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<ConfigureSearchParams>;
}) {
  const [params, bundles, session] = await Promise.all([
    searchParamsPromise,
    getStorefrontConfigurationBundles(),
    getCurrentSession(),
  ]);

  const isAuthenticated = Boolean(
    session && session.emailVerified && session.profile.accountStatus === "active",
  );

  const parsedW = params.w ? Number(params.w) : undefined;
  const parsedH = params.h ? Number(params.h) : undefined;
  const parsedQty = params.qty ? Number(params.qty) : undefined;
  const parsedOri =
    params.ori === "portrait" || params.ori === "landscape" || params.ori === "square"
      ? (params.ori as Orientation)
      : undefined;

  return (
    <ProductConfigurator
      bundles={bundles}
      isAuthenticated={isAuthenticated}
      initialProductSlug={params.product}
      initialWidthMm={Number.isFinite(parsedW) ? parsedW : undefined}
      initialHeightMm={Number.isFinite(parsedH) ? parsedH : undefined}
      initialOrientation={parsedOri}
      initialMaterialCode={params.mat}
      initialQuantity={Number.isFinite(parsedQty) ? parsedQty : undefined}
      initialIntent={params.intent === "save_quote" ? "save_quote" : undefined}
    />
  );
}

export default function ConfigurePage(props: {
  searchParams: Promise<ConfigureSearchParams>;
}) {
  return (
    <main className="bg-slate-50">
      <StorefrontPageHeader
        eyebrow="Instant pricing"
        title="Configure & price your order"
        description="Set size, material and quantity to see per-unit pricing, automatic volume discounts and VAT-inclusive totals in real time."
        crumbs={[{ label: "Home", href: "/" }, { label: "Pricing" }]}
      />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Suspense fallback={<ConfiguratorSkeleton />}>
        <ConfigureContent searchParamsPromise={props.searchParams} />
      </Suspense>
      </div>
    </main>
  );
}
