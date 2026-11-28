"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const STOREFRONT_NAV = [
  { href: "/#divisions", label: "Products" },
  { href: "/configure", label: "Pricing" },
  { href: "/designer", label: "Designer" },
  { href: "/gallery", label: "Gallery" },
];

export function HeaderNavLinks() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary navigation"
      className="hidden flex-1 items-center gap-1 text-sm font-medium md:flex"
    >
      {STOREFRONT_NAV.map((item) => {
        const active =
          item.href === "/#divisions"
            ? pathname.startsWith("/divisions")
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-lg px-3 py-2 transition-colors ${
              active
                ? "bg-slate-100 text-slate-900"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
