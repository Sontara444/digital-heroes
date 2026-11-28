import Link from "next/link";
import { BrandMark } from "@/components/layout/BrandMark";

const COLUMNS = [
  {
    title: "Products",
    links: [
      { label: "Labels & Stickers", href: "/divisions/labels-stickers" },
      { label: "Race & Event Numbers", href: "/divisions/race-event-numbers" },
      { label: "MTB Boards", href: "/divisions/mtb-boards" },
      { label: "Stamps", href: "/divisions/stamps" },
      { label: "Trophies", href: "/divisions/trophies" },
      { label: "Laser-Cut Work", href: "/divisions/laser-cut-work" },
    ],
  },
  {
    title: "Tools",
    links: [
      { label: "Instant pricing", href: "/configure" },
      { label: "Online designer", href: "/designer" },
      { label: "Work gallery", href: "/gallery" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/signup" },
      { label: "Order history", href: "/dashboard/orders" },
      { label: "Proofs", href: "/dashboard/proofs" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="lg:col-span-4">
          <BrandMark />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-500">
            Custom print across six specialist divisions — instant pricing, online proofing and
            print-ready files for every order.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8">
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-sm font-semibold text-slate-900">{col.title}</p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-slate-500 transition-colors hover:text-slate-900"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-slate-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Digital Heroes. All rights reserved.</p>
          <p>Prices shown include VAT at 20%.</p>
        </div>
      </div>
    </footer>
  );
}
