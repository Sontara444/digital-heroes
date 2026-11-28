"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  Layers,
  LayoutDashboard,
  Menu,
  Package,
  Palette,
  Plus,
  Receipt,
  UserCircle,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { initials } from "@/lib/format";

type ShellVariant = "customer" | "admin";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

const NAV: Record<ShellVariant, NavSection[]> = {
  customer: [
    {
      items: [{ href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true }],
    },
    {
      title: "Print jobs",
      items: [
        { href: "/dashboard/orders", label: "Orders", icon: Receipt },
        { href: "/dashboard/proofs", label: "Proofs", icon: FileCheck2 },
        { href: "/dashboard/designs", label: "Saved designs", icon: Palette },
      ],
    },
    {
      title: "Settings",
      items: [{ href: "/dashboard/account", label: "Account", icon: UserCircle }],
    },
  ],
  admin: [
    {
      items: [{ href: "/admin", label: "Overview", icon: BarChart3, exact: true }],
    },
    {
      title: "Production",
      items: [{ href: "/admin/orders", label: "Orders & files", icon: ClipboardList }],
    },
    {
      title: "Catalogue",
      items: [{ href: "/admin/products", label: "Products & pricing", icon: Package }],
    },
    {
      title: "People",
      items: [{ href: "/admin/users", label: "Users", icon: Users }],
    },
  ],
};

export interface AppShellUser {
  name: string;
  email: string;
}

interface AppShellProps {
  variant: ShellVariant;
  user: AppShellUser;
  /** Optional count bubbles keyed by nav href. */
  badges?: Record<string, number>;
  children: ReactNode;
}

function isActive(pathname: string, item: NavItem) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function Brand({ variant }: { variant: ShellVariant }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 text-white shadow-sm">
        <Layers className="h-4 w-4" />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight text-slate-900">
          Digital Heroes
        </span>
        <span className="block text-[11px] font-medium text-slate-500">
          {variant === "admin" ? "Production console" : "Customer portal"}
        </span>
      </span>
    </Link>
  );
}

function SidebarContents({
  variant,
  user,
  badges,
  pathname,
  onNavigate,
}: {
  variant: ShellVariant;
  user: AppShellUser;
  badges: Record<string, number>;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center border-b border-slate-200 px-5">
        <Brand variant={variant} />
      </div>

      {variant === "customer" && (
        <div className="px-4 pt-5">
          <Link
            href="/configure"
            onClick={onNavigate}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <Plus className="h-4 w-4" />
            New order
          </Link>
        </div>
      )}

      <nav aria-label="Portal navigation" className="flex-1 overflow-y-auto px-3 py-5">
        {NAV[variant].map((section, idx) => (
          <div key={section.title ?? idx} className={idx > 0 ? "mt-6" : ""}>
            {section.title && (
              <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {section.title}
              </p>
            )}
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active = isActive(pathname, item);
                const count = badges[item.href] ?? 0;
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={`group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "bg-slate-100 text-slate-900"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-brand-600" : "text-slate-400 group-hover:text-slate-500"
                        }`}
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {count > 0 && (
                        <span className="min-w-5 rounded-full bg-brand-500 px-1.5 py-0.5 text-center text-[11px] font-semibold leading-none text-white tabular-nums">
                          {count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        <div className="mt-6 border-t border-slate-100 pt-4">
          <Link
            href="/"
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <ExternalLink className="h-4 w-4 text-slate-400" />
            View storefront
          </Link>
        </div>
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {initials(user.name || user.email)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
        </div>
        <SignOutButton className="mt-1 flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50" />
      </div>
    </div>
  );
}

export function AppShell({ variant, user, badges = {}, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <SidebarContents variant={variant} user={user} badges={badges} pathname={pathname} />
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:hidden">
        <Brand variant={variant} />
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close navigation"
            className="animate-fade-in absolute inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="animate-drawer-in absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContents
              variant={variant}
              user={user}
              badges={badges}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
