import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  Bike,
  Cpu,
  Hash,
  Stamp,
  Tag,
} from "lucide-react";
import type { Division, Product } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";

const DIVISION_ICONS: Record<string, typeof Tag> = {
  "labels-stickers": Tag,
  "race-event-numbers": Hash,
  "mtb-boards": Bike,
  stamps: Stamp,
  trophies: Award,
  "laser-cut-work": Cpu,
};

interface DivisionHubProps {
  divisions: Division[];
  products: Product[];
}

export function DivisionHub({ divisions, products }: DivisionHubProps) {
  return (
    <section id="divisions" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCD7CC] pb-6">
        <div>
          <Badge tone="accent">6 Production Divisions</Badge>
          <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Equal-weight hub. One owned print floor.
          </h2>
        </div>
        <p className="max-w-md text-sm text-zinc-600">
          Every product uses parameter-driven dimensions instead of bloated SKUs — pick a
          division to configure size, material, and quantity live.
        </p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {divisions.map((division, index) => {
          const Icon = DIVISION_ICONS[division.slug] ?? Tag;
          const divisionProducts = products.filter(
            (p) => p.divisionId === division.id,
          );
          const primaryProduct = divisionProducts[0];

          return (
            <div
              key={division.id}
              className="motion-card group flex flex-col justify-between rounded-2xl border border-[#DCD7CC] bg-[#FAF9F5] p-6 hover:border-zinc-950 hover:bg-white hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-950 transition group-hover:border-[#C84B1F] group-hover:bg-[#C84B1F] group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-zinc-400">
                    DIV 0{index + 1}
                  </span>
                </div>

                <h3 className="mt-5 text-lg font-bold tracking-tight text-zinc-950">
                  {division.name}
                </h3>
                <p className="mt-1 font-mono text-xs font-medium text-[#C84B1F]">
                  {division.tagline}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-zinc-600">
                  {division.description}
                </p>
              </div>

              <div className="mt-6 border-t border-zinc-200/80 pt-4">
                {primaryProduct && (
                  <p className="mb-3 font-mono text-[11px] text-zinc-500">
                    {primaryProduct.parameterSchema.minWidthMm}–
                    {primaryProduct.parameterSchema.maxWidthMm}mm ·{" "}
                    {primaryProduct.parameterSchema.targetDpi} DPI
                    {primaryProduct.parameterSchema.supportsCsvVariableData
                      ? " · CSV Merge"
                      : ""}
                  </p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={`/divisions/${division.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-950 transition hover:text-[#C84B1F]"
                  >
                    Explore specs
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                  {primaryProduct && (
                    <Link
                      href={`/configure?product=${primaryProduct.slug}`}
                      className="rounded-lg bg-[#C84B1F] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#AD3D16]"
                    >
                      Configure &amp; Price
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
