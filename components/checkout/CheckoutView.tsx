"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CreditCard, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import {
  claimNotificationOnce,
  clearNotificationClaim,
} from "@/lib/domain/checkout-notification";
import type { Orientation, PriceBreakdown } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";

interface CheckoutViewProps {
  designId: string;
  designTitle: string;
  proofId: string;
  proofVersion: string;
  previewSvg: string;
  productName: string;
  materialName: string;
  materialCode: string;
  widthMm: number;
  heightMm: number;
  orientation?: Orientation;
  breakdown: PriceBreakdown;
  customerName: string;
  customerEmail: string;
  paymentCancelled?: boolean;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15";

export function CheckoutView({
  designId,
  designTitle,
  proofId,
  proofVersion,
  previewSvg,
  productName,
  materialName,
  materialCode,
  widthMm,
  heightMm,
  orientation,
  breakdown,
  customerName,
  customerEmail,
  paymentCancelled = false,
}: CheckoutViewProps) {
  const router = useRouter();
  const toast = useToast();
  const cancelledToastSeenRef = useRef<Set<string>>(new Set());
  const cancelledNoticeKey = `checkout-cancelled:${designId}:${proofId}`;
  const [fullName, setFullName] = useState(customerName);
  const [company, setCompany] = useState("");
  const [line1, setLine1] = useState("14 Studio Industrial Way");
  const [city, setCity] = useState("Bristol");
  const [postcode, setPostcode] = useState("BS1 4TR");
  const [country, setCountry] = useState("United Kingdom");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!paymentCancelled) return;
    const storage =
      typeof window !== "undefined" ? window.sessionStorage : null;
    if (claimNotificationOnce(cancelledNoticeKey, cancelledToastSeenRef.current, storage)) {
      toast.warning(
        "Payment cancelled",
        "Your checkout session was cancelled. No charge was made.",
      );
    }
  }, [paymentCancelled, cancelledNoticeKey, toast]);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const storage =
      typeof window !== "undefined" ? window.sessionStorage : null;
    clearNotificationClaim(cancelledNoticeKey, cancelledToastSeenRef.current, storage);
    setSubmitting(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          designId,
          proofId,
          materialCode,
          widthMm,
          heightMm,
          quantity: breakdown.quantity,
          expectedTotalIncVat: breakdown.totalIncVat,
          shippingAddress: {
            fullName,
            company,
            line1,
            city,
            postcode,
            country,
          },
        }),
      });
      const data = (await res.json()) as {
        mode?: "stripe" | "sandbox_test";
        checkoutUrl?: string | null;
        orderNumber?: string;
        error?: string;
      };
      if (!res.ok) {
        const msg = data.error ?? "Checkout failed.";
        setErrorMsg(msg);
        toast.error("Checkout failed", msg);
        return;
      }

      if (data.checkoutUrl) {
        toast.info("Redirecting to payment", "Opening secure Stripe Checkout...");
        window.location.href = data.checkoutUrl;
        return;
      }

      if (data.mode !== "sandbox_test") {
        const msg =
          data.mode === "stripe"
            ? "Stripe Checkout URL missing. No payment was initiated."
            : "Unexpected checkout response: Stripe Checkout URL missing. No payment was confirmed.";
        setErrorMsg(msg);
        toast.error("Checkout incomplete", msg);
        return;
      }

      toast.success(
        "Order placed",
        `Order ${data.orderNumber ?? ""} captured in sandbox evaluation mode.`,
      );
      router.push(
        `/dashboard/orders?order=${encodeURIComponent(data.orderNumber ?? "")}`,
      );
      router.refresh();
    } catch {
      setErrorMsg("Network error submitting order.");
      toast.error("Network error", "Could not submit order. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {paymentCancelled && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Payment cancelled</p>
            <p className="mt-0.5">
              Your Stripe checkout session was cancelled and no charge was made. Review your details and try again when ready.
            </p>
          </div>
        </div>
      )}

      {/* Progress indicator */}
      <ol className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600">
        <li className="inline-flex items-center gap-1.5 text-emerald-700">
          <Check className="h-3.5 w-3.5" />
          1. Configure
        </li>
        <span className="text-slate-300">/</span>
        <li className="inline-flex items-center gap-1.5 text-emerald-700">
          <Check className="h-3.5 w-3.5" />
          2. Proof {proofVersion} Approved
        </li>
        <span className="text-slate-300">/</span>
        <li className="font-semibold text-brand-600">3. Delivery &amp; Payment</li>
      </ol>

      <div className="grid gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleCheckout}
          className="space-y-5 rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Delivery Details
            </h2>
            <Badge tone="success">Proof {proofVersion} Approved</Badge>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="chk-name"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Recipient Name
              </label>
              <input
                id="chk-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="chk-company"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Company (Optional)
              </label>
              <input
                id="chk-company"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="chk-line1"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Street Address
              </label>
              <input
                id="chk-line1"
                required
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="chk-city"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                City
              </label>
              <input
                id="chk-city"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="chk-postcode"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Postcode
              </label>
              <input
                id="chk-postcode"
                required
                value={postcode}
                onChange={(e) => setPostcode(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="chk-country"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Country
              </label>
              <input
                id="chk-country"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <p>
              One-time per-order payment (no subscription). VAT receipt sent to{" "}
              <span className="font-medium text-slate-900">{customerEmail}</span>.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-brand-600 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing order...
              </>
            ) : (
              <>
                <CreditCard className="h-4 w-4" />
                Pay {formatCurrency(breakdown.totalIncVat)} &amp; Place Order
              </>
            )}
          </button>
        </form>

        <aside className="lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 lg:sticky lg:top-24">
            <h3 className="text-base font-semibold text-slate-900">{designTitle}</h3>
            <p className="mt-0.5 text-xs text-slate-600">
              {productName} · {materialName} · {widthMm}×{heightMm} mm
              {orientation ? ` · ${orientation}` : ""}
            </p>

            <div
              className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-3 [&_svg]:h-auto [&_svg]:w-full"
              dangerouslySetInnerHTML={{ __html: previewSvg }}
            />

            <dl className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Quantity</dt>
                <dd className="font-medium text-slate-900">{breakdown.quantity} units</dd>
              </div>
              <div className="flex justify-between text-slate-600">
                <dt>Per unit (inc. VAT)</dt>
                <dd className="font-medium text-slate-900 tabular-nums">
                  {formatCurrency(breakdown.unitPriceIncVat)}
                </dd>
              </div>
              {breakdown.discountPercent > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Volume Discount ({breakdown.discountPercent}%)</dt>
                  <dd>-{formatCurrency(breakdown.discountTotalExVat)}</dd>
                </div>
              )}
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
          </div>
        </aside>
      </div>
    </div>
  );
}
