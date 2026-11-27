"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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
          className={`rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition ${
            selectedSlug === "all"
              ? "border-zinc-950 bg-zinc-950 text-white"
              : "border-[#DCD7CC] bg-white text-zinc-700 hover:border-zinc-950"
          }`}
        >
          All Families ({items.length})
        </button>
        {divisions.map((div) => (
          <button
            key={div.id}
            type="button"
            onClick={() => setSelectedSlug(div.slug)}
            className={`rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition ${
              selectedSlug === div.slug
                ? "border-[#C84B1F] bg-[#C84B1F] text-white"
                : "border-[#DCD7CC] bg-white text-zinc-700 hover:border-zinc-950"
            }`}
          >
            {div.name}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredItems.map((item) => {
          const division = divisionById.get(item.divisionId);
          return (
            <article
              key={item.id}
              className="motion-card overflow-hidden rounded-2xl border border-[#DCD7CC] bg-[#FAF9F5] hover:border-zinc-950 hover:bg-white hover:shadow-md"
            >
              <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#DCD7CC] bg-[#F3F1EC]">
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
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#C84B1F]">
                    {division.name}
                  </span>
                )}
                <h3 className="mt-1.5 text-base font-bold text-zinc-950">
                  {item.title}
                </h3>
                <p className="mt-1 font-mono text-xs text-zinc-600">
                  {item.specsSummary}
                </p>
                {division && (
                  <Link
                    href={`/divisions/${division.slug}`}
                    className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-zinc-950 underline decoration-[#C84B1F] underline-offset-4 hover:text-[#C84B1F]"
                  >
                    Configure similar job
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
