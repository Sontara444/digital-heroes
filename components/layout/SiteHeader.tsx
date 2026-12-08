import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { getCurrentSession } from "@/lib/auth/session";
import { MobileNavMenu } from "@/components/layout/MobileNavMenu";
import { BrandMark } from "@/components/layout/BrandMark";
import { HeaderNavLinks } from "@/components/layout/HeaderNavLinks";
import { buttonClasses } from "@/components/ui/Button";

async function HeaderAccountActions() {
  const session = await getCurrentSession();
  const isActiveVerified = Boolean(
    session && session.emailVerified && session.profile.accountStatus === "active",
  );
  const role = isActiveVerified ? session!.profile.role : "visitor";
  const userLabel = isActiveVerified
    ? session!.profile.fullName ?? session!.email
    : null;

  return (
    <>
      <div className="hidden items-center gap-2 md:flex">
        {role === "visitor" ? (
          <>
            <Link href="/login" className={buttonClasses("ghost", "md")}>
              Sign in
            </Link>
            <Link href="/signup" className={buttonClasses("primary", "md")}>
              Get started
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        ) : (
          <Link
            href={role === "admin" ? "/admin" : "/dashboard"}
            className={buttonClasses("dark", "md")}
          >
            <LayoutDashboard className="h-4 w-4" />
            {role === "admin" ? "Admin console" : "My dashboard"}
          </Link>
        )}
      </div>
      <MobileNavMenu role={role} userLabel={userLabel} />
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="relative mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        <BrandMark />
        <HeaderNavLinks />
        <Suspense fallback={<div className="h-9 w-28 animate-pulse rounded-lg bg-slate-100" />}>
          <HeaderAccountActions />
        </Suspense>
      </div>
    </header>
  );
}
