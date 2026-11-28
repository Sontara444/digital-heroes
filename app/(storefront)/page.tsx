import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  FileCheck2,
  PenTool,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { getStorefrontCatalogue } from "@/lib/services/catalogue";
import { DivisionHub } from "@/components/catalogue/DivisionHub";
import { GalleryGrid } from "@/components/catalogue/GalleryGrid";
import { LinkButton } from "@/components/ui/Button";
import { StorefrontCatalogueSkeleton } from "@/components/ui/Skeleton";
import { HeroSection } from "@/components/home/HeroSection";

const STEPS = [
  {
    icon: SlidersHorizontal,
    title: "Configure",
    body: "Choose any size, material and quantity. Volume discounts apply automatically from 100 units.",
  },
  {
    icon: PenTool,
    title: "Design or upload",
    body: "Edit text and logos inside safe print zones, upload finished PDF/SVG/AI/PNG artwork, or merge a CSV.",
  },
  {
    icon: FileCheck2,
    title: "Approve your proof",
    body: "Review a versioned digital proof. Nothing goes to print until you approve it.",
  },
  {
    icon: RefreshCw,
    title: "Print & reorder",
    body: "Pay per order with VAT receipts, then reorder any past job from your dashboard in one click.",
  },
];

async function CatalogueSections() {
  const { divisions, products, galleryItems } = await getStorefrontCatalogue();

  return (
    <>
      <DivisionHub divisions={divisions} products={products} />

      <section className="border-y border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
              How it works
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              From idea to press in four steps
            </h2>
            <p className="mt-3 text-base text-slate-500">
              No quote requests, no email back-and-forth. Every job follows the same transparent
              process.
            </p>
          </div>

          <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, idx) => (
              <li
                key={step.title}
                className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <step.icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-300 tabular-nums">
                    0{idx + 1}
                  </span>
                </div>
                <h3 className="mt-5 text-base font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-500">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
              Recent work
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              Printed by Digital Heroes
            </h2>
          </div>
          <Link
            href="/gallery"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 hover:text-brand-600"
          >
            View full gallery
            <ArrowRight className="h-4 w-4" />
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
      <HeroSection />

      <Suspense fallback={<StorefrontCatalogueSkeleton />}>
        <CatalogueSections />
      </Suspense>

      {/* CTA band */}
      <section className="px-4 pb-20 sm:px-6 lg:px-8">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-3xl bg-slate-900 px-8 py-14 sm:px-14">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/30 blur-3xl"
          />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <h2 className="text-3xl font-semibold tracking-tight text-white">
                Ready to put something on press?
              </h2>
              <p className="mt-3 text-base text-slate-300">
                Create a free account to save designs, approve proofs and reorder past jobs in one
                click.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <LinkButton href="/signup" variant="primary" size="lg">
                Create free account
              </LinkButton>
              <Link
                href="/configure"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
              >
                Get a price first
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
