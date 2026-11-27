import { Suspense } from "react";
import Link from "next/link";
import { requireCustomerUser } from "@/lib/auth/session";
import { SignOutButton } from "@/components/auth/SignOutButton";

async function CustomerDashboardContent() {
  const { profile } = await requireCustomerUser();

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#C84B1F]">
            Customer Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">
            Welcome, {profile.fullName ?? profile.email}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-800 transition hover:border-zinc-950"
          >
            Browse Catalogue
          </Link>
          <SignOutButton />
        </div>
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-200 bg-white p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-900">
          Account &amp; Profile Status
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg bg-[#F4F2ED] p-3.5">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
              Email
            </dt>
            <dd className="mt-1 truncate text-sm font-medium text-zinc-950">
              {profile.email}
            </dd>
          </div>
          <div className="rounded-lg bg-[#F4F2ED] p-3.5">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
              Role
            </dt>
            <dd className="mt-1 text-sm font-semibold capitalize text-zinc-950">
              {profile.role}
            </dd>
          </div>
          <div className="rounded-lg bg-[#F4F2ED] p-3.5">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
              Account Status
            </dt>
            <dd className="mt-1 text-sm font-semibold capitalize text-emerald-700">
              {profile.accountStatus}
            </dd>
          </div>
        </dl>
        <p className="mt-5 text-xs text-zinc-500">
          Order history, saved designs, active proof approvals, one-click reorder, and
          downloadable invoices will plug directly into this customer-only dashboard in
          Parts 2–5.
        </p>
      </section>
    </div>
  );
}

export default function CustomerDashboardPage() {
  return (
    <main className="min-h-screen bg-[#F4F2ED]">
      <Suspense
        fallback={
          <div className="mx-auto max-w-4xl px-4 py-12">
            <div className="h-48 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
          </div>
        }
      >
        <CustomerDashboardContent />
      </Suspense>
    </main>
  );
}
