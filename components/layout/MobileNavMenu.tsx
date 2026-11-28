"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";

interface MobileNavMenuProps {
  role: "visitor" | "customer" | "admin";
  userLabel: string | null;
}

export function MobileNavMenu({ role, userLabel }: MobileNavMenuProps) {
  const [open, setOpen] = useState(false);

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
        className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open && (
        <div className="absolute inset-x-0 top-16 z-40 border-b border-gray-200 bg-white px-4 py-4">
          <nav className="flex flex-col gap-1">
            <Link
              href="/#divisions"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Divisions
            </Link>
            <Link
              href="/configure"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Pricing Calculator
            </Link>
            <Link
              href="/designer"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Designer
            </Link>
            <Link
              href="/gallery"
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium text-gray-800 hover:bg-gray-100"
            >
              Gallery
            </Link>
            <div className="my-2 border-t border-gray-200" />
            {userLabel && (
              <p className="px-3 py-1 text-xs text-gray-500">{userLabel}</p>
            )}
            <Link
              href={accountHref}
              onClick={() => setOpen(false)}
              className="rounded-md bg-gray-900 px-3 py-2 text-center text-sm font-medium text-white"
            >
              {accountLabel}
            </Link>
            {role === "visitor" && (
              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className="mt-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-center text-sm font-medium text-gray-800"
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
