import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getDivisionBySlug, listActiveDivisions } from "@/lib/services/catalogue";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { DivisionDetailSkeleton } from "@/components/ui/Skeleton";

export async function generateStaticParams() {
  const divisions = await listActiveDivisions();
  return divisions.map((div) => ({ slug: div.slug }));
}

async function DivisionDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  const { slug } = await paramsPromise;
  const { division, products, galleryItems } = await getDivisionBySlug(slug);

  if (!division) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <Link
        href="/#divisions"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Divisions
      </Link>

      <div className="mt-6 border-b border-gray-200 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900">
          {division.name}
        </h1>
        <p className="mt-1 text-sm font-medium text-[#B85D3B]">
          {division.tagline}
        </p>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-gray-600">
          {division.description}
        </p>
      </div>

      <section className="mt-10">
        <h2 className="text-xl font-semibold text-gray-900">
          Configurable Products
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Dynamic sizing and substrates without duplicate SKUs.
        </p>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          {products.map((product) => {
            const schema = product.parameterSchema;
            return (
              <div
                key={product.id}
                className="flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-6 transition-all duration-150 hover:border-gray-300 hover:shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-semibold text-gray-900">
                      {product.name}
                    </h3>
                    <Badge tone={schema.supportsCsvVariableData ? "accent" : "neutral"}>
                      {schema.supportsCsvVariableData ? "CSV Variable Data" : "Standard"}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-gray-600">{product.summary}</p>

                  <dl className="mt-5 grid grid-cols-2 gap-3 rounded-md bg-gray-50 p-4 text-xs">
                    <div>
                      <dt className="text-gray-500">Width Range</dt>
                      <dd className="mt-0.5 font-medium text-gray-900">
                        {schema.minWidthMm}–{schema.maxWidthMm} mm
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Height Range</dt>
                      <dd className="mt-0.5 font-medium text-gray-900">
                        {schema.minHeightMm}–{schema.maxHeightMm} mm
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Print Output</dt>
                      <dd className="mt-0.5 font-medium text-gray-900">
                        {schema.targetDpi} DPI · {schema.defaultBleedMm}mm Bleed
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Minimum Run</dt>
                      <dd className="mt-0.5 font-medium text-gray-900">
                        {schema.minQuantity} unit{schema.minQuantity > 1 ? "s" : ""}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-6 flex flex-wrap gap-3 border-t border-gray-100 pt-4">
                  <LinkButton
                    href={`/configure?product=${product.slug}`}
                    variant="primary"
                    size="md"
                  >
                    Configure &amp; Price
                    <ArrowRight className="h-4 w-4" />
                  </LinkButton>
                  <LinkButton
                    href={`/designer?product=${product.slug}`}
                    variant="secondary"
                    size="md"
                  >
                    Open Designer
                  </LinkButton>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {galleryItems.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-semibold text-gray-900">
            Examples ({division.name})
          </h2>
          <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {galleryItems.map((item) => (
              <div
                key={item.id}
                className="group overflow-hidden rounded-lg border border-gray-200 bg-white transition-all duration-150 hover:border-gray-300 hover:shadow-xs"
              >
                <div className="aspect-[16/10] overflow-hidden border-b border-gray-200 bg-gray-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-4">
                  <h3 className="text-sm font-semibold text-gray-900">{item.title}</h3>
                  <p className="mt-1 text-xs text-gray-600">{item.specsSummary}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

export default function DivisionPage(props: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <DivisionDetailSkeleton />
        </main>
      }
    >
      <DivisionDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}
