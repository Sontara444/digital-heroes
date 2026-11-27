import { Suspense } from "react";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { ProductConfigurator } from "@/components/configurator/ProductConfigurator";
import { Badge } from "@/components/ui/Badge";

async function ConfigureContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ product?: string }>;
}) {
  const [{ product }, bundles] = await Promise.all([
    searchParamsPromise,
    getAllConfigurationBundles(),
  ]);

  return <ProductConfigurator bundles={bundles} initialProductSlug={product} />;
}

export default function ConfigurePage(props: {
  searchParams: Promise<{ product?: string }>;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 border-b border-[#DCD7CC] pb-6">
        <Badge tone="accent">Instant Price Calculator</Badge>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
          Configure dimensions, material &amp; quantity
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-600 sm:text-base">
          No quote forms or waiting — adjust any size dynamically, unlock automatic
          volume discounts from 100 units, and see VAT-inclusive totals instantly.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-2xl border border-[#DCD7CC] bg-white" />
        }
      >
        <ConfigureContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </main>
  );
}
