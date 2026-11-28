import { Suspense } from "react";
import { getStorefrontCatalogue } from "@/lib/services/catalogue";
import { GalleryGrid } from "@/components/catalogue/GalleryGrid";
import { GallerySkeleton } from "@/components/ui/Skeleton";
import { StorefrontPageHeader } from "@/components/layout/StorefrontPageHeader";

const PHOTO_CREDITS = [
  {
    label: "Dot stickers by nclm",
    license: "CC BY-SA 4.0",
    href: "https://commons.wikimedia.org/wiki/File:Dot_stickers_-_Small_and_large_-_6_sheets.jpg",
  },
  {
    label: "Race bib by Erokhin",
    license: "CC BY-SA 4.0",
    href: "https://commons.wikimedia.org/wiki/File:Bib_race_RunUralan_Elista.jpg",
  },
  {
    label: "MTB race by Pfc. Terry Miller, USMC",
    license: "public domain",
    href: "https://commons.wikimedia.org/wiki/File:Cranky_Monkey_Mountain_Bike_Race_150425-M-RU287-063.jpg",
  },
  {
    label: "Rubber stamps by Iswoar",
    license: "CC BY-SA 4.0",
    href: "https://commons.wikimedia.org/wiki/File:Gesch%C3%A4ftsstempel_Rubber_stamps_Stempel_01.jpg",
  },
  {
    label: "Trophies by Bin Al Stroker",
    license: "CC BY 3.0",
    href: "https://commons.wikimedia.org/wiki/File:Shelf_of_sports_trophies_(panoramio_(1841)).jpg",
  },
  {
    label: "Laser cutting by Andy Dingley",
    license: "CC BY-SA 3.0",
    href: "https://commons.wikimedia.org/wiki/File:Laser_cutting_snowflakes.jpg",
  },
];

async function GalleryContent() {
  const { divisions, galleryItems: items } = await getStorefrontCatalogue();

  return <GalleryGrid divisions={divisions} items={items} />;
}

export default function GalleryPage() {
  return (
    <main>
      <StorefrontPageHeader
        eyebrow="Our work"
        title="Work gallery"
        description="Examples from across all six print divisions. Filter by product family and configure something similar in seconds."
        crumbs={[{ label: "Home", href: "/" }, { label: "Gallery" }]}
      />
      <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
      <div className="mt-8">
        <Suspense fallback={<GallerySkeleton />}>
          <GalleryContent />
        </Suspense>
      </div>

      {/* Attribution required by the CC BY / CC BY-SA licences (see README → Gallery Image Credits). */}
      <p className="mt-10 border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-400">
        Photos via Wikimedia Commons:{" "}
        {PHOTO_CREDITS.map((credit, i) => (
          <span key={credit.href}>
            {i > 0 && " · "}
            <a
              href={credit.href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-slate-600"
            >
              {credit.label}
            </a>{" "}
            ({credit.license})
          </span>
        ))}
        .
      </p>
      </div>
    </main>
  );
}
