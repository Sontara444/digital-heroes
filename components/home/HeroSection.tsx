import { ArrowRight, CheckCircle2, PenTool, Stamp } from "lucide-react";
import { LinkButton } from "@/components/ui/Button";

const TRUST_POINTS = [
  "300 DPI output with bleed",
  "Volume discounts from 100 units",
  "Proof approval before print",
  "VAT receipts on every order",
];

const STATS = [
  { value: "300+", label: "DPI print output" },
  { value: "28%", label: "Max volume discount" },
  { value: "6", label: "Print divisions" },
];

/** Printer's crop marks drawn just outside each corner of the parent. */
function CropMarks() {
  const corners = [
    "-left-4 -top-4",
    "-right-4 -top-4 rotate-90",
    "-bottom-4 -right-4 rotate-180",
    "-bottom-4 -left-4 -rotate-90",
  ];
  return (
    <>
      {corners.map((pos) => (
        <svg
          key={pos}
          aria-hidden
          viewBox="0 0 16 16"
          className={`absolute h-4 w-4 text-slate-400 ${pos}`}
        >
          <path d="M0 12H10M12 0V10" stroke="currentColor" strokeWidth="1" fill="none" />
        </svg>
      ))}
    </>
  );
}

function RegistrationMark({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className}>
      <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <path d="M12 0V24M0 12H24" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-slate-200 bg-[#FAF9F5]">
      {/* Halftone dot texture, fading out towards the copy */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#18181b14_1px,transparent_1px)] bg-[size:14px_14px] [mask-image:radial-gradient(ellipse_at_80%_40%,black_20%,transparent_65%)]"
      />
      {/* CMYK colour bar along the top edge, like a press sheet */}
      <div aria-hidden className="relative flex h-1.5">
        <span className="flex-1 bg-cyan-500" />
        <span className="flex-1 bg-fuchsia-500" />
        <span className="flex-1 bg-yellow-400" />
        <span className="flex-1 bg-zinc-900" />
        <span className="flex-[4] bg-brand-500" />
      </div>

      <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
        {/* Copy */}
        <div className="lg:col-span-6">
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-300/70 bg-white/80 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-600 backdrop-blur">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:hidden" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            Instant pricing · no quotes · no subscriptions
          </p>

          <h1 className="mt-7 text-[40px] font-semibold leading-[1.04] tracking-tight text-zinc-900 sm:text-6xl lg:text-[68px]">
            Print that shows up{" "}
            <span className="relative whitespace-nowrap">
              <span className="relative z-10 text-brand-600">for the job.</span>
              <svg
                aria-hidden
                viewBox="0 0 300 16"
                preserveAspectRatio="none"
                className="absolute -bottom-1 left-0 h-3 w-full text-brand-200"
              >
                <path
                  d="M2 11C60 4 140 3 298 8"
                  stroke="currentColor"
                  strokeWidth="9"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </span>
          </h1>

          <p className="mt-7 max-w-xl text-lg leading-relaxed text-slate-600">
            Race numbers, labels, MTB boards, stamps, trophies and laser-cut work. Set any size,
            design inside safe print zones, approve a versioned proof, and we take it to press.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <LinkButton href="/configure" variant="primary" size="lg">
              Get an instant price
              <ArrowRight className="h-4 w-4" />
            </LinkButton>
            <LinkButton href="/designer" variant="secondary" size="lg">
              <PenTool className="h-4 w-4" />
              Start designing
            </LinkButton>
          </div>

          <dl className="mt-12 grid max-w-lg grid-cols-3 divide-x divide-slate-300/70 border-y border-slate-300/70">
            {STATS.map((stat) => (
              <div key={stat.label} className="px-4 py-4 first:pl-0">
                <dd className="font-mono text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums">
                  {stat.value}
                </dd>
                <dt className="mt-1 text-xs text-slate-500">{stat.label}</dt>
              </div>
            ))}
          </dl>
        </div>

        {/* Proof sheet visual */}
        <div className="relative mx-auto w-full max-w-xl lg:col-span-6">
          <RegistrationMark className="absolute -left-2 top-1/2 hidden h-6 w-6 -translate-y-1/2 text-slate-400 lg:block" />
          <RegistrationMark className="absolute -right-2 top-1/2 hidden h-6 w-6 -translate-y-1/2 text-slate-400 lg:block" />

          {/* Dimension ruler */}
          <div className="mb-5 flex items-center gap-2 px-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
            <span className="h-px flex-1 bg-slate-300" />
            210 × 148 mm · 3 mm bleed
            <span className="h-px flex-1 bg-slate-300" />
          </div>

          <div className="relative rotate-[-1.5deg] transition-transform duration-500 hover:rotate-0 motion-reduce:transition-none">
            <CropMarks />
            <div className="relative overflow-hidden rounded-sm bg-white p-2.5 shadow-[0_30px_60px_-20px_rgba(24,24,27,0.35)] ring-1 ring-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/gallery/race-event-numbers.webp"
                alt="Custom printed race number bib"
                className="aspect-[4/3] w-full object-cover"
                fetchPriority="high"
              />
              {/* Bleed / safe-zone guides */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-6 rounded-[2px] border border-dashed border-brand-500/70"
              />
            </div>

            {/* Approval stamp */}
            <div className="absolute -right-3 -top-6 flex rotate-[8deg] items-center gap-2 rounded-md border-2 border-brand-600 bg-[#FAF9F5]/95 px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-widest text-brand-600 shadow-sm sm:-right-6">
              <Stamp className="h-4 w-4" />
              Proof v2 · Approved
            </div>
          </div>

          {/* Order ticket */}
          <div className="relative -mt-10 ml-auto mr-2 w-60 rotate-[2deg] rounded-md bg-zinc-900 p-4 font-mono text-[11px] text-zinc-300 shadow-xl sm:-mr-4">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
              <span>Job ticket</span>
              <span>DH-0428</span>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="flex justify-between">
                <span>Tyvek race bibs</span>
                <span className="text-white">× 250</span>
              </div>
              <div className="flex justify-between">
                <span>Volume discount</span>
                <span className="text-emerald-400">−20%</span>
              </div>
              <div className="flex justify-between">
                <span>Output</span>
                <span className="text-white">PDF · 300 DPI</span>
              </div>
            </div>
            <div className="mt-3 border-t border-dashed border-zinc-700 pt-2.5 text-[10px] uppercase tracking-wider text-brand-400">
              ● Moved to production
            </div>
          </div>

          <p className="mt-4 text-right text-[11px] text-slate-400">
            Photo:{" "}
            <a
              href="https://commons.wikimedia.org/wiki/File:Bib_race_RunUralan_Elista.jpg"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-slate-600"
            >
              Erokhin
            </a>
            , CC BY-SA 4.0
          </p>
        </div>
      </div>

      <div className="relative border-t border-slate-200 bg-white/70 backdrop-blur">
        <ul className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-4 py-4 text-xs font-medium text-slate-600 sm:px-6 lg:justify-between lg:px-8">
          {TRUST_POINTS.map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
