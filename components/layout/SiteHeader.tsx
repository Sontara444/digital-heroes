import { Suspense } from "react";
import Link from "next/link";
import { Layers, Printer } from "lucide-react";
import { getCurrentSession } from "@/lib/auth/session";
import { MobileNavMenu } from "@/components/layout/MobileNavMenu";

async function HeaderAccountActions() {
  const session = await getCurrentSession();
  const role = session?.profile.role ?? "visitor";
  const userLabel = session?.profile.fullName ?? session?.email ?? null;

  return (
    <>
      <div className="hidden items-center gap-3 md:flex">
        {role === "visitor" ? (
          <>
            <Link
              href="/login"
              className="rounded-lg px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:text-zinc-950"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-[#C84B1F] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#AD3D16]"
            >
              Start Account
            </Link>
          </>
        ) : (
          <Link
            href={role === "admin" ? "/admin" : "/dashboard"}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800"
          >
            <Layers className="h-4 w-4 text-[#E05A2B]" />
            {role === "admin" ? "Production Console" : "My Dashboard"}
          </Link>
        )}
      </div>
      <MobileNavMenu role={role} userLabel={userLabel} />
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-[#DCD7CC] bg-[#FAF9F5]/95 backdrop-blur">
      <div className="relative mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-950 text-white">
            <Printer className="h-4 w-4 text-[#E05A2B]" />
          </span>
          <div className="leading-none">
            <span className="block text-sm font-extrabold tracking-tight text-zinc-950">
              DIGITAL HEROES
            </span>
            <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">
              6-Division Print Lab
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 text-sm font-semibold text-zinc-700 md:flex">
          <Link href="/#divisions" className="transition hover:text-zinc-950">
            Divisions
          </Link>
          <Link href="/configure" className="transition hover:text-zinc-950">
            Instant Price
          </Link>
          <Link href="/designer" className="transition hover:text-zinc-950">
            Designer
          </Link>
          <Link href="/gallery" className="transition hover:text-zinc-950">
            Work Gallery
          </Link>
        </nav>

        <Suspense
          fallback={
            <div className="h-9 w-28 animate-pulse rounded-lg bg-zinc-200" />
          }
        >
          <HeaderAccountActions />
        </Suspense>
      </div>
    </header>
  );
}
