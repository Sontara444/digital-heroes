import { GallerySkeleton, Skeleton } from "@/components/ui/Skeleton";

export default function GalleryLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="border-b border-gray-200 pb-6">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>
      <div className="mt-8">
        <GallerySkeleton />
      </div>
    </main>
  );
}
