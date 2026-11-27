import { Suspense } from "react";
import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/session";
import { SignOutButton } from "@/components/auth/SignOutButton";

async function AdminDashboardContent() {
  const { profile } = await requireAdminUser();

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#E05A2B]">
            Internal Production Console
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Admin Operator: {profile.fullName ?? profile.email}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-200 transition hover:border-zinc-500"
          >
            Storefront
          </Link>
          <SignOutButton className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-200 transition hover:border-zinc-500 disabled:opacity-60" />
        </div>
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-100">
          Role Guard Active (Administrator Only)
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          Strictly isolated from customer dashboards (PRD §10, §11). The full{" "}
          <span className="font-mono text-zinc-200">
            QUOTE → ORDER → ARTWORK → PROOF → PRODUCTION → COMPLETED
          </span>{" "}
          pipeline, print-file downloads, user management, and analytics will attach here
          in Parts 4–5.
        </p>
      </section>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl px-4 py-12">
            <div className="h-48 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900" />
          </div>
        }
      >
        <AdminDashboardContent />
      </Suspense>
    </main>
  );
}
