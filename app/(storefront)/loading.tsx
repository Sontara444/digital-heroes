import { Skeleton, StorefrontCatalogueSkeleton } from "@/components/ui/Skeleton";

export default function StorefrontHomeLoading() {
  return (
    <main>
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:px-8 lg:grid-cols-12 lg:items-center lg:py-20">
          <div className="space-y-4 lg:col-span-7">
            <Skeleton className="h-10 w-11/12 sm:h-12" />
            <Skeleton className="h-4 w-10/12" />
            <Skeleton className="h-4 w-8/12" />
            <div className="flex gap-3 pt-4">
              <Skeleton className="h-11 w-40" />
              <Skeleton className="h-11 w-36" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <Skeleton className="aspect-[16/10] w-full rounded-lg" />
          </div>
        </div>
      </section>
      <StorefrontCatalogueSkeleton />
    </main>
  );
}
