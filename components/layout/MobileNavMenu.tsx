"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

interface MobileNavMenuProps {
  role: "visitor" | "customer" | "admin";
  userLabel: string | null;
}

const NAV_ITEMS = [
  { href: "/#divisions", label: "Divisions" },
  { href: "/configure", label: "Pricing Calculator" },
  { href: "/designer", label: "Designer" },
  { href: "/gallery", label: "Gallery" },
];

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

  const accountHref =
    role === "admin" ? "/admin" : role === "customer" ? "/dashboard" : "/login";
  const accountLabel =
    role === "admin"
      ? "Admin Console"
      : role === "customer"
        ? "Dashboard"
        : "Sign in";

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open && (
        <div className="animate-toast-in absolute inset-x-0 top-16 z-40 border-b border-gray-200 bg-white px-4 py-4 shadow-lg">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = item.href !== "/#divisions" && pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-orange-50 text-[#9E4E30]"
                      : "text-gray-800 hover:bg-gray-100"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="my-2 border-t border-gray-200" />
            {userLabel && (
              <p className="truncate px-3 py-1 text-xs text-gray-500">
                Signed in as {userLabel}
              </p>
            )}
            <Link
              href={accountHref}
              onClick={() => setOpen(false)}
              className="rounded-md bg-gray-900 px-3 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-gray-800"
            >
              {accountLabel}
            </Link>
            {role === "visitor" && (
              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className="mt-1 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-center text-sm font-medium text-gray-800 transition-colors hover:bg-gray-50"
              >
                Sign up
              </Link>
            )}
          </nav>
        </div>
      )}
    </div>
  );
}
