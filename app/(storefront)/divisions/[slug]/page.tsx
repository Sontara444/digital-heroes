import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getDivisionBySlug, listActiveDivisions } from "@/lib/services/catalogue";
import { getStorefrontConfigurationBundles } from "@/lib/services/pricing-catalogue";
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
  const [{ division, products, galleryItems }, allBundles] = await Promise.all([
    getDivisionBySlug(slug),
    getStorefrontConfigurationBundles(),
  ]);
  const bundleByProductId = new Map(allBundles.map((b) => [b.product.id, b]));

  if (!division) {
    notFound();
  }

  const heroImage = galleryItems[0]?.imageUrl ?? `/gallery/${division.slug}.webp`;

  return (
    <main>
      <section className="relative overflow-hidden bg-slate-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={heroImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-900/85 to-slate-900/30" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <Link
            href="/#divisions"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            All divisions
          </Link>
          <p className="mt-8 text-xs font-semibold uppercase tracking-wider text-brand-300">
            {division.tagline}
          </p>
          <h1 className="mt-2 max-w-2xl text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            {division.name}
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
            {division.description}
          </p>
          {products[0] && (
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href={`/configure?product=${products[0].slug}`} variant="primary" size="lg">
                Get an instant price
                <ArrowRight className="h-4 w-4" />
              </LinkButton>
              <Link
                href={`/designer?product=${products[0].slug}`}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                Open designer
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Products</h2>
          <p className="mt-2 text-sm text-slate-500">
            Fully configurable sizes and substrates — every product is priced live from its spec.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {products.map((product) => {
            const schema = product.parameterSchema;
            const bundle = bundleByProductId.get(product.id);
            const templates = bundle?.templates ?? [];
            const materials = bundle?.materials ?? [];
            const specs = [
              { label: "Width", value: `${schema.minWidthMm}–${schema.maxWidthMm} mm` },
              { label: "Height", value: `${schema.minHeightMm}–${schema.maxHeightMm} mm` },
              { label: "Output", value: `${schema.targetDpi} DPI · ${schema.defaultBleedMm}mm bleed` },
              {
                label: "Minimum run",
                value: `${schema.minQuantity} unit${schema.minQuantity > 1 ? "s" : ""}`,
              },
            ];
            return (
              <article
                key={product.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg font-semibold text-slate-900">{product.name}</h3>
                  {schema.supportsCsvVariableData && <Badge tone="accent">CSV variable data</Badge>}
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">{product.summary}</p>

                <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 text-sm">
                  {specs.map((spec) => (
                    <div key={spec.label} className="bg-white px-4 py-3">
                      <dt className="text-xs text-slate-500">{spec.label}</dt>
                      <dd className="mt-0.5 font-medium text-slate-900">{spec.value}</dd>
                    </div>
                  ))}
                </dl>

                {materials.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-medium text-slate-500">Available substrates</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {materials.map((mat) => (
                        <span
                          key={mat.code}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                        >
                          {mat.name} · {mat.finish}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {templates.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-medium text-slate-500">Print-ready templates</p>
                    <div className="mt-2 space-y-2">
                      {templates.map((tpl) => (
                        <Link
                          key={tpl.id}
                          href={`/designer?product=${encodeURIComponent(
                            product.slug,
                          )}&w=${tpl.trimWidthMm}&h=${tpl.trimHeightMm}&ori=${tpl.orientation}&tpl=${encodeURIComponent(
                            tpl.id,
                          )}`}
                          className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-xs transition-colors hover:border-brand-300 hover:bg-brand-50/40"
                        >
                          <div>
                            <p className="font-medium text-slate-900">{tpl.name}</p>
                            <p className="mt-0.5 text-slate-500">
                              {tpl.trimWidthMm} × {tpl.trimHeightMm} mm · {tpl.orientation} ·{" "}
                              {tpl.placeholders.length} editable zone
                              {tpl.placeholders.length === 1 ? "" : "s"}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold text-brand-600">
                            Customize →
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-6 flex flex-wrap gap-3 pt-1">
                  <LinkButton href={`/configure?product=${product.slug}`} variant="primary" size="md">
                    Configure &amp; price
                    <ArrowRight className="h-4 w-4" />
                  </LinkButton>
                  <LinkButton href={`/designer?product=${product.slug}`} variant="secondary" size="md">
                    Open designer
                  </LinkButton>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {galleryItems.length > 0 && (
        <section className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Recent examples</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {galleryItems.map((item) => (
                <figure
                  key={item.id}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white"
                >
                  <div className="aspect-[16/10] overflow-hidden bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  </div>
                  <figcaption className="p-5">
                    <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{item.specsSummary}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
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
        <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <DivisionDetailSkeleton />
        </main>
      }
    >
      <DivisionDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}
