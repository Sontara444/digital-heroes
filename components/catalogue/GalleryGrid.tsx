"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Division, GalleryItem } from "@/types/domain";

interface GalleryGridProps {
  divisions: Division[];
  items: GalleryItem[];
}

export function GalleryGrid({ divisions, items }: GalleryGridProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>("all");
  const divisionById = new Map(divisions.map((d) => [d.id, d]));

  const filteredItems =
    selectedSlug === "all"
      ? items
      : items.filter(
          (item) => divisionById.get(item.divisionId)?.slug === selectedSlug,
        );

  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
        <button
          type="button"
          onClick={() => setSelectedSlug("all")}
          className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
            selectedSlug === "all"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
          }`}
        >
          All ({items.length})
        </button>
        {divisions.map((div) => (
          <button
            key={div.id}
            type="button"
            onClick={() => setSelectedSlug(div.slug)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
              selectedSlug === div.slug
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
            }`}
          >
            {div.name}
          </button>
        ))}
      </div>

      {filteredItems.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            No examples in this division yet.
          </p>
          <button
            type="button"
            onClick={() => setSelectedSlug("all")}
            className="mt-3 text-xs font-medium text-brand-600 hover:underline"
          >
            Show all examples
          </button>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const division = divisionById.get(item.divisionId);
            return (
              <div
                key={item.id}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-200/60"
              >
                <div className="aspect-[16/10] overflow-hidden bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    loading="lazy"
                  />
                </div>
                <div className="p-5">
                  {division && (
                    <p className="text-xs font-medium text-brand-600">
                      {division.name}
                    </p>
                  )}
                  <h3 className="mt-1 text-base font-semibold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                    {item.specsSummary}
                  </p>
                  {division && (
                    <Link
                      href={`/divisions/${division.slug}`}
                      className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-slate-900 transition-colors hover:text-brand-600"
                    >
                      Configure similar
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
