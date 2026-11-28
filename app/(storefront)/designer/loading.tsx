import { DesignerSkeleton, Skeleton } from "@/components/ui/Skeleton";

export default function DesignerLoading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 border-b border-slate-200 pb-6">
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="mt-2 h-4 w-96 max-w-full" />
      </div>
      <DesignerSkeleton />
    </main>
  );
}
