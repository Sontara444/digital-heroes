import Link from "next/link";

const DIVISION_LINKS = [
  { name: "Labels & Stickers", slug: "labels-stickers" },
  { name: "Race & Event Numbers", slug: "race-event-numbers" },
  { name: "MTB Boards", slug: "mtb-boards" },
  { name: "Stamps", slug: "stamps" },
  { name: "Trophies", slug: "trophies" },
  { name: "Laser-Cut Work", slug: "laser-cut-work" },
];

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[#DCD7CC] bg-zinc-950 text-zinc-300">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-[#E05A2B]">
            Digital Heroes
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-400">
            Custom transactional web-to-print platform running six production divisions
            under one roof. No subscriptions — instant pricing, constrained proofing,
            and automated print-ready files.
          </p>
        </div>

        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
            Print Divisions
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {DIVISION_LINKS.map((item) => (
              <li key={item.slug}>
                <Link
                  href={`/divisions/${item.slug}`}
                  className="text-zinc-400 transition hover:text-white"
                >
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
            Workflow
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/configure" className="text-zinc-400 transition hover:text-white">
                Instant Price Calculator
              </Link>
            </li>
            <li>
              <Link href="/designer" className="text-zinc-400 transition hover:text-white">
                Web-to-Print Designer
              </Link>
            </li>
            <li>
              <Link href="/gallery" className="text-zinc-400 transition hover:text-white">
                Live Work Gallery
              </Link>
            </li>
            <li>
              <Link href="/dashboard" className="text-zinc-400 transition hover:text-white">
                Customer Reorder Portal
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-white">
            Production Standard
          </p>
          <p className="mt-3 font-mono text-xs leading-relaxed text-zinc-400">
            300–600 DPI Server Output · Bleed Verified · Versioned Proof Gate ·
            Xero-Ready Accounting
          </p>
        </div>
      </div>

      <div className="border-t border-zinc-800 px-4 py-4 text-center font-mono text-xs text-zinc-500">
        © 2026 Digital Heroes Web-to-Print Platform
      </div>
    </footer>
  );
}
