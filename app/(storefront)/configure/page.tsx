import { Suspense } from "react";
import { getAllConfigurationBundles } from "@/lib/services/pricing-catalogue";
import { ProductConfigurator } from "@/components/configurator/ProductConfigurator";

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
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8 border-b border-gray-200 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900">
          Pricing Calculator
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-gray-600">
          Configure dimensions, material, and quantity for instant per-unit pricing
          with automatic volume discounts and VAT-inclusive totals.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-lg border border-gray-200 bg-gray-50" />
        }
      >
        <ConfigureContent searchParamsPromise={props.searchParams} />
      </Suspense>
    </main>
  );
}
