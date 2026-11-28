import { DivisionDetailSkeleton } from "@/components/ui/Skeleton";

export default function DivisionLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <DivisionDetailSkeleton />
    </main>
  );
}
