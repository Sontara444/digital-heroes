"use client";

import { useState } from "react";
import Link from "next/link";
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
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
            selectedSlug === "all"
              ? "border-gray-900 bg-gray-900 text-white"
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
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedSlug === div.slug
                ? "border-[#B85D3B] bg-[#B85D3B] text-white"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {div.name}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {filteredItems.map((item) => {
          const division = divisionById.get(item.divisionId);
          return (
            <div
              key={item.id}
              className="overflow-hidden rounded-lg border border-gray-200 bg-white"
            >
              <div className="aspect-[16/10] border-b border-gray-200 bg-gray-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="h-full w-full object-cover"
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
                <p className="mt-1 text-xs text-gray-600">{item.specsSummary}</p>
                {division && (
                  <Link
                    href={`/divisions/${division.slug}`}
                    className="mt-4 inline-block text-xs font-medium text-gray-900 underline underline-offset-4 hover:text-[#B85D3B]"
                  >
                    Configure similar →
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
