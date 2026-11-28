import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { Division, Product } from "@/types/domain";

interface DivisionHubProps {
  divisions: Division[];
  products: Product[];
}

const DIVISION_IMAGES = new Set([
  "labels-stickers",
  "race-event-numbers",
  "mtb-boards",
  "stamps",
  "trophies",
  "laser-cut-work",
]);

export function DivisionHub({ divisions, products }: DivisionHubProps) {
  return (
    <section id="divisions" className="scroll-mt-20 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
              Six specialist divisions
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              Everything you need printed, under one roof
            </h2>
            <p className="mt-3 text-base text-slate-500">
              Pick a division to see sizes, materials and print specs — or jump straight to an
              instant price.
            </p>
          </div>
          <Link
            href="/configure"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 hover:text-brand-600"
          >
            Compare all products
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {divisions.map((division) => {
            const product = products.find((p) => p.divisionId === division.id);
            const productCount = products.filter((p) => p.divisionId === division.id).length;
            const image = DIVISION_IMAGES.has(division.slug)
              ? `/gallery/${division.slug}.webp`
              : null;
            const schema = product?.parameterSchema;

            return (
              <article
                key={division.id}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-200/60"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                  {image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/50 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 backdrop-blur">
                    {productCount} product{productCount === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <p className="text-xs font-medium text-brand-600">{division.tagline}</p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">
                    <Link href={`/divisions/${division.slug}`} className="focus:outline-none">
                      <span className="absolute inset-0" aria-hidden />
                      {division.name}
                    </Link>
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-500">
                    {division.description}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-3 pt-6">
                    {schema ? (
                      <p className="text-xs text-slate-500">
                        {schema.minWidthMm}–{schema.maxWidthMm} mm · {schema.targetDpi} DPI
                      </p>
                    ) : (
                      <span />
                    )}
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition-colors group-hover:border-brand-500 group-hover:bg-brand-500 group-hover:text-white">
                      <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
