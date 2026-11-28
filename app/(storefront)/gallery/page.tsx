import { Suspense } from "react";
import {
  listActiveDivisions,
  listPublishedGalleryItems,
} from "@/lib/services/catalogue";
import { GalleryGrid } from "@/components/catalogue/GalleryGrid";

async function GalleryContent() {
  const [divisions, items] = await Promise.all([
    listActiveDivisions(),
    listPublishedGalleryItems(),
  ]);

  return <GalleryGrid divisions={divisions} items={items} />;
}

export default function GalleryPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="border-b border-gray-200 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900">
          Work Gallery
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-gray-600">
          Browse real production examples across all six print divisions.
        </p>
      </div>

      <div className="mt-8">
        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-lg border border-gray-200 bg-gray-50" />
          }
        >
          <GalleryContent />
        </Suspense>
      </div>
    </main>
  );
}
