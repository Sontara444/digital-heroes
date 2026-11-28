"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { STOREFRONT_NAV } from "@/components/layout/HeaderNavLinks";
import { buttonClasses } from "@/components/ui/Button";

interface MobileNavMenuProps {
  role: "visitor" | "customer" | "admin";
  userLabel: string | null;
}

export function MobileNavMenu({ role, userLabel }: MobileNavMenuProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const accountHref = role === "admin" ? "/admin" : role === "customer" ? "/dashboard" : "/login";
  const accountLabel =
    role === "admin" ? "Admin console" : role === "customer" ? "My dashboard" : "Sign in";

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-slate-100"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open && (
        <div className="animate-toast-in absolute inset-x-0 top-16 z-40 border-b border-slate-200 bg-white px-4 pb-5 pt-3 shadow-lg">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-0.5">
            {STOREFRONT_NAV.map((item) => {
              const isActive = item.href !== "/#divisions" && pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="my-3 border-t border-slate-100" />
            {userLabel && (
              <p className="truncate px-3 pb-2 text-xs text-slate-500">Signed in as {userLabel}</p>
            )}
            <div className="grid gap-2">
              <Link
                href={accountHref}
                onClick={() => setOpen(false)}
                className={buttonClasses(role === "visitor" ? "secondary" : "dark", "lg", "w-full")}
              >
                {accountLabel}
              </Link>
              {role === "visitor" && (
                <Link
                  href="/signup"
                  onClick={() => setOpen(false)}
                  className={buttonClasses("primary", "lg", "w-full")}
                >
                  Create an account
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
