import { Suspense } from "react";
import { getStorefrontConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { ProductConfigurator } from "@/components/configurator/ProductConfigurator";
import { ConfiguratorSkeleton } from "@/components/ui/Skeleton";
import { StorefrontPageHeader } from "@/components/layout/StorefrontPageHeader";

async function ConfigureContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ product?: string }>;
}) {
  const [{ product }, bundles] = await Promise.all([
    searchParamsPromise,
    getStorefrontConfigurationBundles(),
  ]);

  return <ProductConfigurator bundles={bundles} initialProductSlug={product} />;
}

export default function ConfigurePage(props: {
  searchParams: Promise<{ product?: string }>;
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
