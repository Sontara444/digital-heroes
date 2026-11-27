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
      ? "Production Console"
      : role === "customer"
        ? "My Dashboard"
        : "Sign in";

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={open}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-900 transition hover:border-zinc-950"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {open && (
        <div className="absolute inset-x-0 top-16 z-40 border-b border-zinc-200 bg-[#FAF9F5] px-4 py-5 shadow-lg">
          <nav className="flex flex-col gap-2">
            <Link
              href="/#divisions"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-200/60"
            >
              6 Print Divisions
            </Link>
            <Link
              href="/configure"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-200/60"
            >
              Instant Price Calculator
            </Link>
            <Link
              href="/designer"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-200/60"
            >
              Online Designer
            </Link>
            <Link
              href="/gallery"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-200/60"
            >
              Live Work Gallery
            </Link>
            <div className="my-2 border-t border-zinc-200" />
            {userLabel && (
              <p className="px-3 font-mono text-xs text-zinc-500">
                Signed in as {userLabel}
              </p>
            )}
            <Link
              href={accountHref}
              onClick={() => setOpen(false)}
              className="rounded-lg bg-[#C84B1F] px-3 py-2.5 text-center text-sm font-semibold text-white"
            >
              {accountLabel}
            </Link>
            {role === "visitor" && (
              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-center text-sm font-semibold text-zinc-900"
              >
                Create Customer Account
              </Link>
            )}
          </nav>
        </div>
      )}
    </div>
  );
}
