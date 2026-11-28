import { AdminSkeleton, Skeleton } from "@/components/ui/Skeleton";

export default function AdminLoading() {
  return (
    <main className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 pb-6">
          <div>
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="mt-2 h-8 w-72 max-w-full" />
          </div>
          <div className="flex gap-3">
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
          </div>
        </div>
        <AdminSkeleton />
      </div>
    </main>
  );
}
