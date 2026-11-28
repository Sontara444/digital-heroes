import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";

const POINTS = [
  "Instant VAT-inclusive pricing on any size",
  "Design online or upload finished artwork",
  "Approve versioned proofs before anything prints",
  "Reorder past jobs in one click",
];

function FormFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="h-8 w-40 animate-pulse rounded bg-slate-200" />
      <div className="h-4 w-64 animate-pulse rounded bg-slate-100" />
      <div className="mt-8 h-10 w-full animate-pulse rounded-lg bg-slate-100" />
      <div className="h-10 w-full animate-pulse rounded-lg bg-slate-100" />
      <div className="h-10 w-full animate-pulse rounded-lg bg-slate-200" />
    </div>
  );
}

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      {/* Form column */}
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-16 xl:px-24">
        <div className="flex items-center justify-between">
          <BrandMark />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to store
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <Suspense fallback={<FormFallback />}>{children}</Suspense>
        </div>

        <p className="text-center text-xs text-slate-400 lg:text-left">
          © {new Date().getFullYear()} Digital Heroes
        </p>
      </div>

      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-slate-900 lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/gallery/labels-stickers.webp"
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-900/85 to-brand-900/70" />
        <div className="relative flex h-full flex-col justify-end p-14 xl:p-20">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-300">
            Web-to-print, done properly
          </p>
          <h2 className="mt-3 max-w-md text-3xl font-semibold leading-tight tracking-tight text-white">
            Six print divisions. One account for every job.
          </h2>
          <ul className="mt-8 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm text-slate-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-400" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}
