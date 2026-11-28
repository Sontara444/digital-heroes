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
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedSlug("all")}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
            selectedSlug === "all"
              ? "border-gray-900 bg-gray-900 text-white shadow-xs"
              : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
          }`}
        >
          All ({items.length})
        </button>
        {divisions.map((div) => (
          <button
            key={div.id}
            type="button"
            onClick={() => setSelectedSlug(div.slug)}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
              selectedSlug === div.slug
                ? "border-[#B85D3B] bg-[#B85D3B] text-white shadow-xs"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {div.name}
          </button>
        ))}
      </div>

      {filteredItems.length === 0 ? (
        <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 p-10 text-center">
          <p className="text-sm font-medium text-gray-900">
            No examples in this division yet.
          </p>
          <button
            type="button"
            onClick={() => setSelectedSlug("all")}
            className="mt-3 text-xs font-medium text-[#B85D3B] hover:underline"
          >
            Show all examples
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const division = divisionById.get(item.divisionId);
            return (
              <div
                key={item.id}
                className="group overflow-hidden rounded-lg border border-gray-200 bg-white transition-all duration-150 hover:border-gray-300 hover:shadow-sm"
              >
                <div className="aspect-[16/10] overflow-hidden border-b border-gray-200 bg-gray-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                </div>
                <div className="p-5">
                  {division && (
                    <p className="text-xs font-medium text-[#B85D3B]">
                      {division.name}
                    </p>
                  )}
                  <h3 className="mt-1 text-base font-semibold text-gray-900">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-gray-600">
                    {item.specsSummary}
                  </p>
                  {division && (
                    <Link
                      href={`/divisions/${division.slug}`}
                      className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-gray-900 underline underline-offset-4 transition-colors hover:text-[#B85D3B]"
                    >
                      Configure similar
                      <ArrowRight className="h-3 w-3" />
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
