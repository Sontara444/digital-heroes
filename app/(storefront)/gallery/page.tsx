import { Suspense } from "react";
import {
  listActiveDivisions,
  listPublishedGalleryItems,
} from "@/lib/services/catalogue";
import { GalleryGrid } from "@/components/catalogue/GalleryGrid";
import { Badge } from "@/components/ui/Badge";

async function GalleryContent() {
  const [divisions, items] = await Promise.all([
    listActiveDivisions(),
    listPublishedGalleryItems(),
  ]);

  return <GalleryGrid divisions={divisions} items={items} />;
}

export default function GalleryPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[#DCD7CC] pb-6">
        <Badge tone="accent">Live Production Archive</Badge>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-950 sm:text-4xl">
          Real print work by product family
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-zinc-600 sm:text-base">
          Browse completed jobs across our six print divisions — filter by family to
          inspect bleed specs, substrates, and variable-data runs.
        </p>
      </div>

      <div className="mt-8">
        <Suspense
          fallback={
            <div className="h-72 animate-pulse rounded-2xl border border-[#DCD7CC] bg-white" />
          }
        >
          <GalleryContent />
        </Suspense>
      </div>
    </main>
  );
}
