import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

interface Crumb {
  label: string;
  href?: string;
}

/** Title band used at the top of storefront tool pages (pricing, designer, gallery, checkout). */
export function StorefrontPageHeader({
  eyebrow,
  title,
  description,
  crumbs,
  actions,
  compact = false,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  crumbs?: Crumb[];
  actions?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className="border-b border-slate-200 bg-white">
      <div
        className={`mx-auto flex max-w-7xl flex-col gap-4 px-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:px-8 ${
          compact ? "py-6" : "py-10 sm:py-12"
        }`}
      >
        <div className="min-w-0">
          {crumbs && crumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="mb-3">
              <ol className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
                {crumbs.map((c, i) => (
                  <li key={c.label} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="h-3 w-3 text-slate-300" />}
                    {c.href ? (
                      <Link href={c.href} className="hover:text-slate-900">
                        {c.label}
                      </Link>
                    ) : (
                      <span className="text-slate-700">{c.label}</span>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {eyebrow && (
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">{eyebrow}</p>
          )}
          <h1
            className={`font-semibold tracking-tight text-slate-900 ${
              compact ? "text-xl sm:text-2xl" : "mt-1 text-3xl sm:text-4xl"
            }`}
          >
            {title}
          </h1>
          {description && (
            <p className={`max-w-2xl text-slate-500 ${compact ? "mt-1 text-sm" : "mt-3 text-base"}`}>
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
