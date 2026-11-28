import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import {
  listActiveDivisions,
  listActiveProducts,
  listPublishedGalleryItems,
} from "@/lib/services/catalogue";
import { DivisionHub } from "@/components/catalogue/DivisionHub";
import { GalleryGrid } from "@/components/catalogue/GalleryGrid";
import { LinkButton } from "@/components/ui/Button";
import { StorefrontCatalogueSkeleton } from "@/components/ui/Skeleton";

async function CatalogueSections() {
  const [divisions, products, galleryItems] = await Promise.all([
    listActiveDivisions(),
    listActiveProducts(),
    listPublishedGalleryItems(),
  ]);

  return (
    <>
      <DivisionHub divisions={divisions} products={products} />

      {/* Simple 4-Step Process */}
      <section className="border-y border-gray-200 bg-gray-50">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900">
              How ordering works
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Configure your specs, design online or upload finished artwork, approve
              your proof, and we generate print-ready production files automatically.
            </p>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "1. Configure",
                body: "Pick any width, height, material, and quantity. Volume discounts apply automatically from 100 units.",
              },
              {
                step: "2. Design or upload",
                body: "Edit text and logos inside safe printable zones, upload PDF/SVG/AI/PNG, or attach a CSV roster.",
              },
              {
                step: "3. Approve proof",
                body: "Review your versioned proof preview and approve it—or request revisions—before production unlocks.",
              },
              {
                step: "4. Print & reorder",
                body: "Pay per order with VAT-inclusive receipts and reorder saved jobs anytime in one click.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-lg border border-gray-200 bg-white p-5 transition-all duration-150 hover:border-gray-300 hover:shadow-xs"
              >
                <h3 className="text-sm font-semibold text-gray-900">{item.step}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Work Gallery */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-gray-900">
              Recent print work
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Examples from all six divisions.
            </p>
          </div>
          <Link
            href="/gallery"
            className="text-sm font-medium text-[#B85D3B] hover:underline"
          >
            View all work →
          </Link>
        </div>
        <GalleryGrid divisions={divisions} items={galleryItems} />
      </section>
    </>
  );
}

export default function StorefrontHomePage() {
  return (
    <main>
      {/* Clean Hero */}
      <section className="border-b border-gray-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-20">
          <div className="lg:col-span-7">
            <h1 className="text-3xl font-semibold tracking-tight text-gray-900 sm:text-5xl">
              Custom web-to-print for all six divisions.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-gray-600">
              Configure custom sizes and materials with instant VAT-inclusive pricing,
              design inside safe print areas, approve your proof, and order without
              subscriptions or quote delays.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <LinkButton href="/configure" variant="primary" size="lg">
                Calculate Price
                <ArrowRight className="h-4 w-4" />
              </LinkButton>
              <LinkButton href="/designer" variant="secondary" size="lg">
                Open Designer
              </LinkButton>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-gray-100 pt-5 text-xs text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                300 DPI + Bleed Output
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Volume Discounts from 100+
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                No Subscriptions
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50 shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/gallery/race-event-numbers.svg"
                alt="Custom printed race number bib example"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <Suspense fallback={<StorefrontCatalogueSkeleton />}>
        <CatalogueSections />
      </Suspense>
    </main>
  );
}
