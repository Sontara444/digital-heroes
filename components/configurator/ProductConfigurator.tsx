"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookmarkCheck, Check, Loader2, Lock } from "lucide-react";
import {
  calculateConfigurationPrice,
  formatCurrency,
  validateConfigurationDimensions,
} from "@/lib/domain/pricing";
import { buildLoginRedirectUrl } from "@/lib/auth/redirect-url";
import {
  resolveDimensionsForOrientation,
  resolveOrientationFromDimensions,
} from "@/lib/domain/orientation";
import type { ProductConfigurationBundle } from "@/lib/services/pricing-catalogue";
import type { Orientation } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";

interface ProductConfiguratorProps {
  bundles: ProductConfigurationBundle[];
  isAuthenticated?: boolean;
  initialProductSlug?: string;
  initialWidthMm?: number;
  initialHeightMm?: number;
  initialOrientation?: Orientation;
  initialMaterialCode?: string;
  initialQuantity?: number;
  initialIntent?: "save_quote";
}

const NUMBER_INPUT_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15";

export function ProductConfigurator({
  bundles,
  isAuthenticated = false,
  initialProductSlug,
  initialWidthMm,
  initialHeightMm,
  initialOrientation,
  initialMaterialCode,
  initialQuantity,
  initialIntent,
}: ProductConfiguratorProps) {
  const toast = useToast();
  const initialBundle =
    bundles.find((b) => b.product.slug === initialProductSlug) ?? bundles[0];

  const [selectedSlug, setSelectedSlug] = useState(initialBundle.product.slug);
  const bundle =
    bundles.find((b) => b.product.slug === selectedSlug) ?? bundles[0];

  const schema = bundle.product.parameterSchema;
  const initialSchema = initialBundle.product.parameterSchema;

  const [widthMm, setWidthMm] = useState<number>(() =>
    Math.min(
      initialSchema.maxWidthMm,
      Math.max(initialSchema.minWidthMm, initialWidthMm ?? initialSchema.defaultWidthMm),
    ),
  );
  const [heightMm, setHeightMm] = useState<number>(() =>
    Math.min(
      initialSchema.maxHeightMm,
      Math.max(initialSchema.minHeightMm, initialHeightMm ?? initialSchema.defaultHeightMm),
    ),
  );
  const [orientation, setOrientation] = useState<Orientation>(() => {
    const initW = Math.min(
      initialSchema.maxWidthMm,
      Math.max(initialSchema.minWidthMm, initialWidthMm ?? initialSchema.defaultWidthMm),
    );
    const initH = Math.min(
      initialSchema.maxHeightMm,
      Math.max(initialSchema.minHeightMm, initialHeightMm ?? initialSchema.defaultHeightMm),
    );
    return resolveOrientationFromDimensions(
      initW,
      initH,
      initialSchema.allowedOrientations,
      initialOrientation,
    );
  });
  const [materialCode, setMaterialCode] = useState<string>(
    () =>
      initialBundle.materials.find((m) => m.code === initialMaterialCode)?.code ??
      initialBundle.materials[0]?.code ??
      "std",
  );
  const [quantity, setQuantity] = useState<number>(() =>
    Math.max(
      initialSchema.minQuantity,
      initialQuantity ?? Math.max(initialSchema.minQuantity, 50),
    ),
  );
  const [savingQuote, setSavingQuote] = useState(false);
  const autoSaveTriggeredRef = useRef(false);

  function handleProductChange(newSlug: string) {
    const nextBundle = bundles.find((b) => b.product.slug === newSlug);
    if (!nextBundle) return;
    const nextSchema = nextBundle.product.parameterSchema;
    setSelectedSlug(newSlug);
    setWidthMm(nextSchema.defaultWidthMm);
    setHeightMm(nextSchema.defaultHeightMm);
    setOrientation(
      resolveOrientationFromDimensions(
        nextSchema.defaultWidthMm,
        nextSchema.defaultHeightMm,
        nextSchema.allowedOrientations,
      ),
    );
    setMaterialCode(nextBundle.materials[0]?.code ?? "std");
    setQuantity(Math.max(nextSchema.minQuantity, 50));
  }

  function handleOrientationChange(nextOrientation: Orientation) {
    const next = resolveDimensionsForOrientation({
      currentWidthMm: widthMm,
      currentHeightMm: heightMm,
      nextOrientation,
      schema,
    });
    setWidthMm(next.widthMm);
    setHeightMm(next.heightMm);
    setOrientation(next.orientation);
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

  const activeMaterialCode = activeMaterial?.code;

  const designerHref = `/designer?product=${encodeURIComponent(
    bundle.product.slug,
  )}&w=${breakdown.widthMm}&h=${breakdown.heightMm}&ori=${orientation}&mat=${encodeURIComponent(
    activeMaterialCode ?? "std",
  )}&qty=${breakdown.quantity}`;

  const buildConfigurePath = useCallback(
    (intent?: "save_quote") => {
      const params = new URLSearchParams({
        product: bundle.product.slug,
        w: String(breakdown.widthMm),
        h: String(breakdown.heightMm),
        ori: orientation,
        mat: activeMaterialCode ?? "std",
        qty: String(breakdown.quantity),
      });
      if (intent) {
        params.set("intent", intent);
      }
      return `/configure?${params.toString()}`;
    },
    [
      bundle.product.slug,
      breakdown.widthMm,
      breakdown.heightMm,
      orientation,
      activeMaterialCode,
      breakdown.quantity,
    ],
  );

  const submitSaveQuote = useCallback(async () => {
    setSavingQuote(true);
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productSlug: bundle.product.slug,
          materialCode: activeMaterialCode,
          orientation,
          widthMm,
          heightMm,
          quantity,
        }),
      });
      if (res.status === 401) {
        window.location.assign(
          buildLoginRedirectUrl(buildConfigurePath("save_quote")),
        );
        return;
      }
      const data = (await res.json()) as { saved?: boolean; error?: string };
      if (!res.ok) {
        toast.error(
          "Could not save quote",
          data.error ?? "Please try again shortly.",
        );
      } else if (data.saved) {
        toast.success(
          "Quote saved",
          `${bundle.product.name} (${breakdown.quantity} units) saved to your account.`,
        );
      } else {
        toast.info(
          "Price verified",
          "Sign in to persist quotes to your customer dashboard.",
        );
      }
    } catch {
      toast.error("Network error", "Could not save your quote right now.");
    } finally {
      setSavingQuote(false);
    }
  }, [
    bundle.product.slug,
    bundle.product.name,
    activeMaterialCode,
    orientation,
    widthMm,
    heightMm,
    quantity,
    breakdown.quantity,
    buildConfigurePath,
    toast,
  ]);

  useEffect(() => {
    if (
      autoSaveTriggeredRef.current ||
      !isAuthenticated ||
      initialIntent !== "save_quote" ||
      !validation.valid
    ) {
      return;
    }
    autoSaveTriggeredRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("intent");
    url.searchParams.delete("verified");
    window.history.replaceState({}, "", url.pathname + url.search);
    const timer = window.setTimeout(() => {
      void submitSaveQuote();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, initialIntent, validation.valid, submitSaveQuote]);

  async function handleSaveQuote() {
    if (!validation.valid) {
      toast.warning("Invalid dimensions or quantity", validation.error);
      return;
    }
    if (!isAuthenticated) {
      window.location.assign(
        buildLoginRedirectUrl(buildConfigurePath("save_quote")),
      );
      return;
    }
    await submitSaveQuote();
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        {/* Product */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6">
          <h2 className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">1</span>
            Choose a product
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {bundles.map((item) => {
              const active = item.product.slug === bundle.product.slug;
              return (
                <button
                  key={item.product.id}
                  type="button"
                  onClick={() => handleProductChange(item.product.slug)}
                  className={`rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? "border-brand-500 bg-brand-50/40 ring-1 ring-brand-500/30"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <p className="text-xs font-medium text-brand-600">
                    {item.division?.name}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    {item.product.name}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Dimensions & Orientation */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6">
          <h2 className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">2</span>
            Size &amp; orientation
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {schema.allowedOrientations.map((ori) => (
              <button
                key={ori}
                type="button"
                onClick={() => handleOrientationChange(ori)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  orientation === ori
                    ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {orientation === ori && <Check className="h-3.5 w-3.5" />}
                {ori}
              </button>
            ))}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cfg-width"
                className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700"
              >
                <span>Width (mm)</span>
                <span className="text-slate-500">
                  {schema.minWidthMm}–{schema.maxWidthMm} mm
                </span>
              </label>
              <input
                id="cfg-width"
                type="number"
                min={schema.minWidthMm}
                max={schema.maxWidthMm}
                value={widthMm}
                onChange={(e) => {
                  const nextW = Number(e.target.value);
                  setWidthMm(nextW);
                  if (Number.isFinite(nextW) && nextW > 0 && Number.isFinite(heightMm) && heightMm > 0) {
                    setOrientation(
                      resolveOrientationFromDimensions(
                        nextW,
                        heightMm,
                        schema.allowedOrientations,
                        orientation,
                      ),
                    );
                  }
                }}
                className={NUMBER_INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="cfg-height"
                className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700"
              >
                <span>Height (mm)</span>
                <span className="text-slate-500">
                  {schema.minHeightMm}–{schema.maxHeightMm} mm
                </span>
              </label>
              <input
                id="cfg-height"
                type="number"
                min={schema.minHeightMm}
                max={schema.maxHeightMm}
                value={heightMm}
                onChange={(e) => {
                  const nextH = Number(e.target.value);
                  setHeightMm(nextH);
                  if (Number.isFinite(widthMm) && widthMm > 0 && Number.isFinite(nextH) && nextH > 0) {
                    setOrientation(
                      resolveOrientationFromDimensions(
                        widthMm,
                        nextH,
                        schema.allowedOrientations,
                        orientation,
                      ),
                    );
                  }
                }}
                className={NUMBER_INPUT_CLASS}
              />
            </div>
          </div>
        </section>

        {/* Material & Quantity */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6">
          <h2 className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">3</span>
            Material &amp; quantity
          </h2>

          <div className="mt-4 grid gap-2.5">
            {bundle.materials.map((mat) => {
              const selected = mat.code === activeMaterial?.code;
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => setMaterialCode(mat.code)}
                  className={`flex items-center justify-between rounded-lg border p-3.5 text-left transition-colors ${
                    selected
                      ? "border-brand-500 bg-brand-50/40 ring-1 ring-brand-500/30"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{mat.name}</p>
                    <p className="text-xs text-slate-500">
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
              className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs font-medium text-slate-700"
            >
              <span>Quantity (Units)</span>
              <span className="text-slate-500">
                Min {schema.minQuantity} · Discount from 100+
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="cfg-qty"
                type="number"
                min={schema.minQuantity}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
              />
              {[25, 50, 100, 250, 500]
                .filter((q) => q >= schema.minQuantity)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuantity(preset)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      quantity === preset
                        ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {bundle.discountTiers.map((tier) => {
              const unlocked = quantity >= tier.minQuantity;
              return (
                <div
                  key={tier.id}
                  className={`rounded-lg border p-2.5 text-center text-xs transition-colors ${
                    unlocked
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-500"
                  }`}
                >
                  <p className="font-semibold">{tier.minQuantity}+ units</p>
                  <p>{tier.discountPercent}% off</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Price Summary */}
      <aside className="lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/50 lg:sticky lg:top-24">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <h2 className="text-base font-semibold text-slate-900">Price summary</h2>
            <span className="text-xs text-slate-500">
              {schema.targetDpi} DPI · {schema.defaultBleedMm}mm bleed
            </span>
          </div>

          {!validation.valid && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {validation.error}
            </div>
          )}

          <div className="mt-5">
            <p className="text-xs text-slate-500">Total (VAT inclusive)</p>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-3xl font-semibold text-slate-900 tabular-nums">
                {formatCurrency(breakdown.totalIncVat)}
              </p>
              <p className="text-xs font-medium text-brand-600">
                {formatCurrency(breakdown.unitPriceIncVat)} / unit inc. VAT
              </p>
            </div>
          </div>

          {breakdown.discountPercent > 0 && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
              Volume discount applied ({breakdown.discountPercent}% off) — saving{" "}
              {formatCurrency(breakdown.discountTotalExVat)} ex VAT.
            </div>
          )}

          <dl className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-sm">
            <div className="flex justify-between text-slate-600">
              <dt>Dimensions</dt>
              <dd className="font-medium text-slate-900">
                {breakdown.widthMm} × {breakdown.heightMm} mm ({breakdown.areaSqCm} cm²)
              </dd>
            </div>
            <div className="flex justify-between text-slate-600">
              <dt>Per unit (ex VAT)</dt>
              <dd className="font-medium text-slate-900">
                {formatCurrency(breakdown.unitPriceExVatAfterDiscount)} ×{" "}
                {breakdown.quantity}
              </dd>
            </div>
            <div className="flex justify-between text-slate-600">
              <dt>Subtotal (ex VAT)</dt>
              <dd className="font-medium text-slate-900">
                {formatCurrency(breakdown.subtotalExVat)}
              </dd>
            </div>
            <div className="flex justify-between text-slate-600">
              <dt>VAT ({Math.round(breakdown.vatRate * 100)}%)</dt>
              <dd className="font-medium text-slate-900">
                {formatCurrency(breakdown.vatAmount)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold text-slate-900">
              <dt>Total (inc. VAT)</dt>
              <dd className="tabular-nums">{formatCurrency(breakdown.totalIncVat)}</dd>
            </div>
          </dl>

          <div className="mt-6 space-y-2.5">
            {validation.valid ? (
              <Link
                href={designerHref}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-brand-600"
              >
                Design Artwork or Upload Files
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-slate-200 px-4 py-2.5 text-sm font-medium text-slate-500"
              >
                Fix dimensions or quantity to continue
              </button>
            )}

            <button
              type="button"
              onClick={handleSaveQuote}
              disabled={!validation.valid || savingQuote}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {savingQuote ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BookmarkCheck className="h-4 w-4" />
              )}
              {savingQuote ? "Saving Quote..." : "Save Quote"}
            </button>

            {!isAuthenticated && (
              <p className="flex items-start gap-1.5 pt-1 text-[11px] leading-relaxed text-slate-500">
                <Lock className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                <span>
                  Browsing and live pricing are open to everyone. Launching the designer or saving
                  a quote requires a verified account.
                </span>
              </p>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
