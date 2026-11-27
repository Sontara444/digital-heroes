import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Layers } from "lucide-react";
import { getDivisionBySlug, listActiveDivisions } from "@/lib/services/catalogue";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";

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
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <Link
        href="/#divisions"
        className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-600 hover:text-zinc-950"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All 6 Print Divisions
      </Link>

      <div className="mt-6 rounded-2xl border border-[#DCD7CC] bg-[#FAF9F5] p-6 sm:p-10">
        <Badge tone="accent">Division Specification</Badge>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
          {division.name}
        </h1>
        <p className="mt-1 font-mono text-sm font-medium text-[#C84B1F]">
          {division.tagline}
        </p>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-600">
          {division.description}
        </p>
      </div>

      <section className="mt-10">
        <h2 className="text-xl font-bold tracking-tight text-zinc-950">
          Parameter-Driven Products (Dynamic Sizing)
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          One flexible model covers every supported dimension, orientation, and material
          — no per-size SKUs.
        </p>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          {products.map((product) => {
            const schema = product.parameterSchema;
            return (
              <div
                key={product.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DCD7CC] bg-white p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg font-bold text-zinc-950">{product.name}</h3>
                    <Badge tone={schema.supportsCsvVariableData ? "accent" : "neutral"}>
                      {schema.supportsCsvVariableData ? "CSV Variable Data" : "Standard"}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-zinc-600">{product.summary}</p>

                  <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-[#F4F2ED] p-4 font-mono text-xs">
                    <div>
                      <dt className="text-zinc-500">Width Range</dt>
                      <dd className="mt-0.5 font-semibold text-zinc-950">
                        {schema.minWidthMm}–{schema.maxWidthMm} mm
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Height Range</dt>
                      <dd className="mt-0.5 font-semibold text-zinc-950">
                        {schema.minHeightMm}–{schema.maxHeightMm} mm
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Production Output</dt>
                      <dd className="mt-0.5 font-semibold text-zinc-950">
                        {schema.targetDpi} DPI · {schema.defaultBleedMm}mm Bleed
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500">Minimum Run</dt>
                      <dd className="mt-0.5 font-semibold text-zinc-950">
                        {schema.minQuantity} unit{schema.minQuantity > 1 ? "s" : ""}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {schema.allowedOrientations.map((ori) => (
                      <span
                        key={ori}
                        className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 font-mono text-[11px] capitalize text-zinc-700"
                      >
                        <Check className="h-3 w-3 text-[#C84B1F]" />
                        {ori}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap gap-3 border-t border-zinc-100 pt-4">
                  <LinkButton
                    href={`/configure?product=${product.slug}`}
                    variant="primary"
                    size="md"
                  >
                    Configure &amp; Instant Price
                    <ArrowRight className="h-4 w-4" />
                  </LinkButton>
                  <LinkButton
                    href={`/designer?product=${product.slug}`}
                    variant="secondary"
                    size="md"
                  >
                    <Layers className="h-4 w-4" />
                    Open in Designer
                  </LinkButton>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {galleryItems.length > 0 && (
        <section className="mt-14">
          <h2 className="text-xl font-bold tracking-tight text-zinc-950">
            Recent Production Work ({division.name})
          </h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {galleryItems.map((item) => (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-[#DCD7CC] bg-white"
              >
                <div className="aspect-[16/10] bg-[#F3F1EC]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <h3 className="text-sm font-bold text-zinc-950">{item.title}</h3>
                  <p className="mt-1 font-mono text-xs text-zinc-600">
                    {item.specsSummary}
                  </p>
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
        <div className="mx-auto max-w-7xl px-4 py-12">
          <div className="h-64 animate-pulse rounded-2xl bg-white" />
        </div>
      }
    >
      <DivisionDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}
