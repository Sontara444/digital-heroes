import { Suspense } from "react";
import Link from "next/link";
import { getCurrentSession } from "@/lib/auth/session";
import { MobileNavMenu } from "@/components/layout/MobileNavMenu";

async function HeaderAccountActions() {
  const session = await getCurrentSession();
  const role = session?.profile.role ?? "visitor";
  const userLabel = session?.profile.fullName ?? session?.email ?? null;

  return (
    <>
      <div className="hidden items-center gap-4 md:flex">
        {role === "visitor" ? (
          <>
            <Link
              href="/login"
              className="rounded-md px-2.5 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-md bg-[#B85D3B] px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#9E4E30]"
            >
              Sign up
            </Link>
          </>
        ) : (
          <Link
            href={role === "admin" ? "/admin" : "/dashboard"}
            className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-gray-800"
          >
            {role === "admin" ? "Admin Console" : "Dashboard"}
          </Link>
        )}
      </div>
      <MobileNavMenu role={role} userLabel={userLabel} />
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur-sm">
      <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="text-lg font-semibold tracking-tight text-gray-900 transition-colors hover:text-[#B85D3B]"
        >
          Digital Heroes
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 text-sm font-medium text-gray-600 md:flex"
        >
          <Link
            href="/#divisions"
            className="rounded-md px-3 py-1.5 transition-colors hover:bg-gray-100 hover:text-gray-900"
          >
            Divisions
          </Link>
          <Link
            href="/configure"
            className="rounded-md px-3 py-1.5 transition-colors hover:bg-gray-100 hover:text-gray-900"
          >
            Pricing Calculator
          </Link>
          <Link
            href="/designer"
            className="rounded-md px-3 py-1.5 transition-colors hover:bg-gray-100 hover:text-gray-900"
          >
            Designer
          </Link>
          <Link
            href="/gallery"
            className="rounded-md px-3 py-1.5 transition-colors hover:bg-gray-100 hover:text-gray-900"
          >
            Gallery
          </Link>
        </nav>

        <Suspense
          fallback={<div className="h-9 w-24 animate-pulse rounded-md bg-gray-100" />}
        >
          <HeaderAccountActions />
        </Suspense>
      </div>
    </header>
  );
}
