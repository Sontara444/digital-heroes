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
    <footer className="mt-auto border-t border-gray-200 bg-gray-50 text-gray-600">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div>
          <p className="text-base font-semibold text-gray-900">Digital Heroes</p>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            Custom web-to-print ordering across six divisions. Instant pricing, online
            proofing, and automated print-ready files per order.
          </p>
        </div>

        <div>
          <p className="text-sm font-semibold text-gray-900">Print Divisions</p>
          <ul className="mt-3 space-y-2 text-sm">
            {DIVISION_LINKS.map((item) => (
              <li key={item.slug}>
                <Link
                  href={`/divisions/${item.slug}`}
                  className="hover:text-gray-900"
                >
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-sm font-semibold text-gray-900">Tools</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/configure" className="hover:text-gray-900">
                Pricing Calculator
              </Link>
            </li>
            <li>
              <Link href="/designer" className="hover:text-gray-900">
                Online Designer
              </Link>
            </li>
            <li>
              <Link href="/gallery" className="hover:text-gray-900">
                Work Gallery
              </Link>
            </li>
            <li>
              <Link href="/dashboard" className="hover:text-gray-900">
                Customer Dashboard
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-sm font-semibold text-gray-900">Account</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link href="/login" className="hover:text-gray-900">
                Sign in
              </Link>
            </li>
            <li>
              <Link href="/signup" className="hover:text-gray-900">
                Create Account
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-gray-200 px-4 py-4">
        <div className="mx-auto max-w-6xl text-xs text-gray-500 sm:px-6">
          © 2026 Digital Heroes. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
