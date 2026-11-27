import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileCheck2, Layers3, Sliders } from "lucide-react";
import {
  listActiveDivisions,
  listActiveProducts,
  listPublishedGalleryItems,
} from "@/lib/services/catalogue";
import { DivisionHub } from "@/components/catalogue/DivisionHub";
import { GalleryGrid } from "@/components/catalogue/GalleryGrid";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";

async function CatalogueSections() {
  const [divisions, products, galleryItems] = await Promise.all([
    listActiveDivisions(),
    listActiveProducts(),
    listPublishedGalleryItems(),
  ]);

  return (
    <>
      <DivisionHub divisions={divisions} products={products} />

      <section className="border-t border-[#DCD7CC] bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Badge tone="neutral">Live Work Showcase</Badge>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
                Real production across every product family
              </h2>
            </div>
            <Link
              href="/gallery"
              className="text-sm font-semibold text-[#C84B1F] hover:underline"
            >
              Open full gallery →
            </Link>
          </div>
          <GalleryGrid divisions={divisions} items={galleryItems} />
        </div>
      </section>
    </>
  );
}

export default function StorefrontHomePage() {
  return (
    <main>
      {/* Hero */}
      <section className="industrial-grid border-b border-[#DCD7CC] bg-[#FAF9F5]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-20">
          <div className="lg:col-span-7">
            <Badge tone="accent">Transactional Web-to-Print · Zero Subscriptions</Badge>
            <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-zinc-950 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08]">
              Six print divisions.{" "}
              <span className="text-[#C84B1F]">One production-ready</span> platform.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 sm:text-lg">
              Configure dynamic sizes and materials with instant per-unit pricing, design
              inside locked print zones, approve a versioned proof, and let our server
              engine output bleed-verified PDFs and CSV variable-data runs automatically.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <LinkButton href="/configure" variant="primary" size="lg">
                Open Instant Price Calculator
                <ArrowRight className="h-4 w-4" />
              </LinkButton>
              <LinkButton href="/designer" variant="secondary" size="lg">
                Launch Web-to-Print Designer
              </LinkButton>
            </div>

            <div className="mt-8 grid max-w-xl grid-cols-3 gap-4 border-t border-[#DCD7CC] pt-6">
              <div>
                <p className="font-mono text-2xl font-extrabold text-zinc-950">06</p>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  Print Divisions
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-extrabold text-zinc-950">100+</p>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  Auto Volume Tier
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-extrabold text-zinc-950">300–600</p>
                <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  DPI Server Output
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-zinc-900 bg-zinc-950 p-6 text-zinc-100 shadow-lg">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#E05A2B]">
                  Order-to-Floor Pipeline
                </span>
                <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                  LIVE SPEC
                </span>
              </div>

              <ol className="mt-5 space-y-4">
                <li className="flex items-start gap-3">
                  <Sliders className="mt-0.5 h-4 w-4 shrink-0 text-[#E05A2B]" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      1. Parameter-Driven Configuration
                    </p>
                    <p className="text-xs text-zinc-400">
                      Dynamic dimensions, material multipliers, automatic 100+ unit
                      volume discounts, and VAT-inclusive totals.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Layers3 className="mt-0.5 h-4 w-4 shrink-0 text-[#E05A2B]" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      2. Constrained Designer &amp; CSV Merge
                    </p>
                    <p className="text-xs text-zinc-400">
                      Locked printable zones, shrink-to-fit text rules, or upload
                      finished PDF/SVG/AI/PNG artwork.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#E05A2B]" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      3. Versioned Proof Approval Gate
                    </p>
                    <p className="text-xs text-zinc-400">
                      Every proof revision (v1, v2…) is logged. Print files stay locked
                      until customer approval.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#E05A2B]" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      4. Automated Server Print Output
                    </p>
                    <p className="text-xs text-zinc-400">
                      High-res PDF + PNG + per-row CSV output grouped under{" "}
                      <span className="font-mono text-zinc-200">
                        OrderID_ProductType_Date_Output
                      </span>
                      .
                    </p>
                  </div>
                </li>
              </ol>

              <div className="mt-6 border-t border-zinc-800 pt-4">
                <Link
                  href="/configure"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C84B1F] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#AD3D16]"
                >
                  Calculate a Live Price Now
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Suspense
        fallback={
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="h-72 animate-pulse rounded-2xl border border-[#DCD7CC] bg-white" />
          </div>
        }
      >
        <CatalogueSections />
      </Suspense>
    </main>
  );
}
