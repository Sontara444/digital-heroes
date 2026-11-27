"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookmarkCheck,
  Calculator,
  Check,
  Layers,
  Sparkles,
} from "lucide-react";
import {
  calculateConfigurationPrice,
  formatCurrency,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";
import type { Orientation } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";

interface ProductConfiguratorProps {
  bundles: ProductConfigurationBundle[];
  initialProductSlug?: string;
}

export function ProductConfigurator({
  bundles,
  initialProductSlug,
}: ProductConfiguratorProps) {
  const initialBundle =
    bundles.find((b) => b.product.slug === initialProductSlug) ?? bundles[0];

  const [selectedSlug, setSelectedSlug] = useState(initialBundle.product.slug);
  const bundle =
    bundles.find((b) => b.product.slug === selectedSlug) ?? bundles[0];

  const schema = bundle.product.parameterSchema;

  const [widthMm, setWidthMm] = useState<number>(schema.defaultWidthMm);
  const [heightMm, setHeightMm] = useState<number>(schema.defaultHeightMm);
  const [orientation, setOrientation] = useState<Orientation>(
    schema.allowedOrientations[0] ?? "landscape",
  );
  const [materialCode, setMaterialCode] = useState<string>(
    bundle.materials[0]?.code ?? "std",
  );
  const [quantity, setQuantity] = useState<number>(
    Math.max(schema.minQuantity, 50),
  );
  const [quoteStatus, setQuoteStatus] = useState<string | null>(null);
  const [savingQuote, setSavingQuote] = useState(false);

  function handleProductChange(newSlug: string) {
    const nextBundle = bundles.find((b) => b.product.slug === newSlug);
    if (!nextBundle) return;
    setSelectedSlug(newSlug);
    setWidthMm(nextBundle.product.parameterSchema.defaultWidthMm);
    setHeightMm(nextBundle.product.parameterSchema.defaultHeightMm);
    setOrientation(
      nextBundle.product.parameterSchema.allowedOrientations[0] ?? "landscape",
    );
    setMaterialCode(nextBundle.materials[0]?.code ?? "std");
    setQuantity(Math.max(nextBundle.product.parameterSchema.minQuantity, 50));
    setQuoteStatus(null);
  }

  function handleOrientationChange(nextOrientation: Orientation) {
    setOrientation(nextOrientation);
    if (nextOrientation === "square") {
      const side = Math.min(schema.maxWidthMm, Math.max(schema.minWidthMm, widthMm));
      setWidthMm(side);
      setHeightMm(side);
    } else if (nextOrientation === "landscape" && heightMm > widthMm) {
      setWidthMm(Math.min(schema.maxWidthMm, heightMm));
      setHeightMm(Math.min(schema.maxHeightMm, widthMm));
    } else if (nextOrientation === "portrait" && widthMm > heightMm) {
      setWidthMm(Math.min(schema.maxWidthMm, heightMm));
      setHeightMm(Math.min(schema.maxHeightMm, widthMm));
    }
  }

  const activeMaterial =
    bundle.materials.find((m) => m.code === materialCode) ?? bundle.materials[0];

  const validation = useMemo(
    () => validateConfigurationDimensions(schema, widthMm, heightMm, quantity),
    [schema, widthMm, heightMm, quantity],
  );

  const breakdown = useMemo(() => {
    const safeW = Math.min(schema.maxWidthMm, Math.max(schema.minWidthMm, widthMm || schema.minWidthMm));
    const safeH = Math.min(schema.maxHeightMm, Math.max(schema.minHeightMm, heightMm || schema.minHeightMm));
    const safeQ = Math.max(schema.minQuantity, quantity || schema.minQuantity);

    return calculateConfigurationPrice({
      parameterSchema: schema,
      pricingRule: bundle.pricingRule,
      discountTiers: bundle.discountTiers,
      materialMultiplier: activeMaterial?.costMultiplier ?? 1,
      widthMm: safeW,
      heightMm: safeH,
      quantity: safeQ,
    });
  }, [schema, bundle, activeMaterial, widthMm, heightMm, quantity]);

  const designerHref = `/designer?product=${encodeURIComponent(
    bundle.product.slug,
  )}&w=${breakdown.widthMm}&h=${breakdown.heightMm}&ori=${orientation}&mat=${encodeURIComponent(
    activeMaterial?.code ?? "std",
  )}&qty=${breakdown.quantity}`;

  async function handleSaveQuote() {
    if (!validation.valid) return;
    setSavingQuote(true);
    setQuoteStatus(null);
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productSlug: bundle.product.slug,
          materialCode: activeMaterial?.code,
          orientation,
          widthMm,
          heightMm,
          quantity,
        }),
      });
      const data = (await res.json()) as { saved?: boolean; error?: string };
      if (!res.ok) {
        setQuoteStatus(data.error ?? "Sign in to save this quote.");
      } else {
        setQuoteStatus(
          data.saved
            ? "Quote saved to your account!"
            : "Price verified! Apply Part 2 SQL to persist quotes in Supabase.",
        );
      }
    } catch {
      setQuoteStatus("Network error while saving quote.");
    } finally {
      setSavingQuote(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      {/* Left: Dynamic Parameters */}
      <div className="space-y-6 lg:col-span-7">
        {/* Product Selector */}
        <section className="rounded-2xl border border-[#DCD7CC] bg-[#FAF9F5] p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-900">
              1. Select Product Family
            </h2>
            <Badge tone="neutral">{bundle.division?.name ?? "Division"}</Badge>
          </div>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {bundles.map((item) => {
              const active = item.product.slug === bundle.product.slug;
              return (
                <button
                  key={item.product.id}
                  type="button"
                  onClick={() => handleProductChange(item.product.slug)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#C84B1F] bg-white ring-1 ring-[#C84B1F]"
                      : "border-[#DCD7CC] bg-white hover:border-zinc-950"
                  }`}
                >
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#C84B1F]">
                    {item.division?.name}
                  </p>
                  <p className="mt-1 text-sm font-bold text-zinc-950">
                    {item.product.name}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Dynamic Sizing & Orientation */}
        <section className="rounded-2xl border border-[#DCD7CC] bg-[#FAF9F5] p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-900">
            2. Dynamic Sizing &amp; Orientation
          </h2>
          <p className="mt-1 text-xs text-zinc-600">
            Enter exact cut dimensions in millimetres — calculated dynamically with no
            pre-listed SKUs.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            {schema.allowedOrientations.map((ori) => (
              <button
                key={ori}
                type="button"
                onClick={() => handleOrientationChange(ori)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold capitalize transition ${
                  orientation === ori
                    ? "border-zinc-950 bg-zinc-950 text-white"
                    : "border-[#DCD7CC] bg-white text-zinc-700 hover:border-zinc-950"
                }`}
              >
                {orientation === ori && <Check className="h-3.5 w-3.5 text-[#E05A2B]" />}
                {ori}
              </button>
            ))}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cfg-width"
                className="mb-1.5 flex items-center justify-between text-xs font-semibold text-zinc-700"
              >
                <span>Width (mm)</span>
                <span className="font-mono text-[11px] text-zinc-500">
                  {schema.minWidthMm}–{schema.maxWidthMm} mm
                </span>
              </label>
              <input
                id="cfg-width"
                type="number"
                min={schema.minWidthMm}
                max={schema.maxWidthMm}
                value={widthMm}
                onChange={(e) => setWidthMm(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-semibold text-zinc-950 outline-none focus:border-[#C84B1F]"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-height"
                className="mb-1.5 flex items-center justify-between text-xs font-semibold text-zinc-700"
              >
                <span>Height (mm)</span>
                <span className="font-mono text-[11px] text-zinc-500">
                  {schema.minHeightMm}–{schema.maxHeightMm} mm
                </span>
              </label>
              <input
                id="cfg-height"
                type="number"
                min={schema.minHeightMm}
                max={schema.maxHeightMm}
                value={heightMm}
                onChange={(e) => setHeightMm(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-semibold text-zinc-950 outline-none focus:border-[#C84B1F]"
              />
            </div>
          </div>
        </section>

        {/* Material & Quantity */}
        <section className="rounded-2xl border border-[#DCD7CC] bg-[#FAF9F5] p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-900">
            3. Material &amp; Quantity
          </h2>

          <div className="mt-4 grid gap-2.5">
            {bundle.materials.map((mat) => {
              const selected = mat.code === activeMaterial?.code;
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => setMaterialCode(mat.code)}
                  className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? "border-[#C84B1F] bg-white ring-1 ring-[#C84B1F]"
                      : "border-[#DCD7CC] bg-white hover:border-zinc-950"
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-zinc-950">{mat.name}</p>
                    <p className="font-mono text-xs text-zinc-500">
                      {mat.finish} · {mat.thicknessLabel}
                    </p>
                  </div>
                  <Badge tone={selected ? "accent" : "neutral"}>
                    {mat.costMultiplier === 1
                      ? "Standard"
                      : `${mat.costMultiplier.toFixed(2)}×`}
                  </Badge>
                </button>
              );
            })}
          </div>

          <div className="mt-5">
            <label
              htmlFor="cfg-qty"
              className="mb-1.5 flex items-center justify-between text-xs font-semibold text-zinc-700"
            >
              <span>Quantity (Units)</span>
              <span className="font-mono text-[11px] text-zinc-500">
                Min {schema.minQuantity} · Volume discount starts at 100+
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="cfg-qty"
                type="number"
                min={schema.minQuantity}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-36 rounded-lg border border-zinc-300 bg-white px-3 py-2.5 font-mono text-sm font-bold text-zinc-950 outline-none focus:border-[#C84B1F]"
              />
              {[25, 50, 100, 250, 500]
                .filter((q) => q >= schema.minQuantity)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuantity(preset)}
                    className={`rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition ${
                      quantity === preset
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-[#DCD7CC] bg-white text-zinc-700 hover:border-zinc-950"
                    }`}
                  >
                    {preset}
                    {preset >= 100 ? " ★" : ""}
                  </button>
                ))}
            </div>
          </div>

          {/* Automatic Volume Discount Tier Strip */}
          <div className="mt-5 grid grid-cols-3 gap-2">
            {bundle.discountTiers.map((tier) => {
              const unlocked = quantity >= tier.minQuantity;
              return (
                <div
                  key={tier.id}
                  className={`rounded-lg border p-2.5 text-center font-mono text-xs ${
                    unlocked
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-[#DCD7CC] bg-white text-zinc-500"
                  }`}
                >
                  <p className="font-bold">{tier.minQuantity}+ units</p>
                  <p className="text-[11px]">{tier.discountPercent}% OFF</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right: Sticky Live Price Summary */}
      <aside className="lg:col-span-5">
        <div className="sticky top-24 rounded-2xl border border-zinc-900 bg-zinc-950 p-6 text-zinc-100 shadow-lg">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-[#E05A2B]" />
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#E05A2B]">
                Instant Live Price
              </span>
            </div>
            <span className="font-mono text-xs text-zinc-400">
              {schema.targetDpi} DPI · {schema.defaultBleedMm}mm bleed
            </span>
          </div>

          {!validation.valid && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-500/40 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200"
            >
              {validation.error}
            </div>
          )}

          <div className="mt-5">
            <p className="font-mono text-xs uppercase tracking-wider text-zinc-400">
              Total (VAT Inclusive)
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="font-mono text-4xl font-extrabold text-white">
                {formatCurrency(breakdown.totalIncVat)}
              </p>
              <p className="font-mono text-sm text-[#E05A2B]">
                {formatCurrency(breakdown.unitPriceIncVat)} / unit inc. VAT
              </p>
            </div>
          </div>

          {breakdown.discountPercent > 0 ? (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2 text-xs text-emerald-200">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Automatic <strong>{breakdown.discountPercent}% volume discount</strong>{" "}
                applied ({breakdown.discountTierMinQty}+ units tier) — saving{" "}
                {formatCurrency(breakdown.discountTotalExVat)} ex VAT.
              </span>
            </div>
          ) : (
            <p className="mt-4 font-mono text-xs text-zinc-400">
              Tip: Order {bundle.discountTiers[0]?.minQuantity ?? 100}+ units to unlock{" "}
              {bundle.discountTiers[0]?.discountPercent ?? 12}% automatic volume savings.
            </p>
          )}

          <dl className="mt-6 space-y-2.5 border-t border-zinc-800 pt-4 font-mono text-xs">
            <div className="flex justify-between text-zinc-400">
              <dt>Configured Size</dt>
              <dd className="text-zinc-100">
                {breakdown.widthMm} × {breakdown.heightMm} mm ({breakdown.areaSqCm} cm²)
              </dd>
            </div>
            <div className="flex justify-between text-zinc-400">
              <dt>Per-Unit (ex VAT)</dt>
              <dd className="text-zinc-100">
                {formatCurrency(breakdown.unitPriceExVatAfterDiscount)} ×{" "}
                {breakdown.quantity}
              </dd>
            </div>
            <div className="flex justify-between text-zinc-400">
              <dt>Subtotal (ex VAT)</dt>
              <dd className="text-zinc-100">{formatCurrency(breakdown.subtotalExVat)}</dd>
            </div>
            <div className="flex justify-between text-zinc-400">
              <dt>VAT ({Math.round(breakdown.vatRate * 100)}%)</dt>
              <dd className="text-zinc-100">{formatCurrency(breakdown.vatAmount)}</dd>
            </div>
            <div className="flex justify-between border-t border-zinc-800 pt-2.5 text-sm font-bold text-white">
              <dt>Total Payable (inc. VAT)</dt>
              <dd>{formatCurrency(breakdown.totalIncVat)}</dd>
            </div>
          </dl>

          <div className="mt-6 space-y-3">
            <Link
              href={validation.valid ? designerHref : "#"}
              aria-disabled={!validation.valid}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C84B1F] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#AD3D16]"
            >
              <Layers className="h-4 w-4" />
              Design Artwork or Upload Files
              <ArrowRight className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={handleSaveQuote}
              disabled={!validation.valid || savingQuote}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-200 transition hover:border-zinc-500 disabled:opacity-50"
            >
              <BookmarkCheck className="h-4 w-4 text-[#E05A2B]" />
              {savingQuote ? "Saving Quote..." : "Save Configuration as Quote"}
            </button>

            {quoteStatus && (
              <p className="rounded-lg bg-zinc-900 px-3 py-2 text-center font-mono text-xs text-zinc-300">
                {quoteStatus}
              </p>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
