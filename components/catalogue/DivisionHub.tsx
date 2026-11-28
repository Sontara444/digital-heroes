import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Division, Product } from "@/types/domain";

interface DivisionHubProps {
  divisions: Division[];
  products: Product[];
}

export function DivisionHub({ divisions, products }: DivisionHubProps) {
  return (
    <section id="divisions" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div className="max-w-2xl">
        <h2 className="text-2xl font-semibold tracking-tight text-gray-900">
          Print divisions
        </h2>
        <p className="mt-2 text-sm text-gray-600">
          Choose a division to view product specifications or configure dimensions and
          quantity directly.
        </p>
      </div>

      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {divisions.map((division) => {
          const primaryProduct = products.find(
            (p) => p.divisionId === division.id,
          );

          return (
            <div
              key={division.id}
              className="group flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-6 transition-all duration-150 hover:border-gray-300 hover:shadow-sm"
            >
              <div>
                <h3 className="text-lg font-semibold text-gray-900 transition-colors group-hover:text-[#B85D3B]">
                  {division.name}
                </h3>
                <p className="mt-1 text-xs font-medium text-[#B85D3B]">
                  {division.tagline}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-gray-600">
                  {division.description}
                </p>
              </div>

              <div className="mt-6 border-t border-gray-100 pt-4">
                {primaryProduct && (
                  <p className="mb-3 text-xs text-gray-500">
                    {primaryProduct.parameterSchema.minWidthMm}–
                    {primaryProduct.parameterSchema.maxWidthMm} mm ·{" "}
                    {primaryProduct.parameterSchema.targetDpi} DPI
                    {primaryProduct.parameterSchema.supportsCsvVariableData
                      ? " · CSV variable data"
                      : ""}
                  </p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <Link
                    href={`/divisions/${division.slug}`}
                    className="inline-flex items-center gap-1 text-sm font-medium text-gray-700 transition-colors hover:text-gray-900 hover:underline"
                  >
                    View specs
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {primaryProduct && (
                    <Link
                      href={`/configure?product=${primaryProduct.slug}`}
                      className="rounded-md bg-[#B85D3B] px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#9E4E30]"
                    >
                      Configure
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
