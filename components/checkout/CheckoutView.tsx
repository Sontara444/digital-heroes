"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, Loader2 } from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import type { PriceBreakdown } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";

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
  breakdown: PriceBreakdown;
  customerName: string;
  customerEmail: string;
}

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
  breakdown,
  customerName,
  customerEmail,
}: CheckoutViewProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(customerName);
  const [company, setCompany] = useState("");
  const [line1, setLine1] = useState("14 Studio Industrial Way");
  const [city, setCity] = useState("Bristol");
  const [postcode, setPostcode] = useState("BS1 4TR");
  const [country, setCountry] = useState("United Kingdom");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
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
        checkoutUrl?: string;
        orderNumber?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Checkout failed.");
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      router.push(`/dashboard?order=${data.orderNumber ?? ""}&paid=1`);
      router.refresh();
    } catch {
      setErrorMsg("Network error submitting order.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <form
        onSubmit={handleCheckout}
        className="space-y-5 rounded-lg border border-gray-200 bg-white p-6 lg:col-span-7"
      >
        <div className="flex items-center justify-between border-b border-gray-100 pb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Delivery Details
          </h2>
          <Badge tone="success">Proof {proofVersion} Approved</Badge>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {errorMsg}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Recipient Name
            </label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Company (Optional)
            </label>
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Street Address
            </label>
            <input
              required
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">
              City
            </label>
            <input
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Postcode
            </label>
            <input
              required
              value={postcode}
              onChange={(e) => setPostcode(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-gray-700">
              Country
            </label>
            <input
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <p className="rounded-md bg-gray-50 p-3 text-xs text-gray-600">
          One-time per-order payment (no subscription). Receipt sent to{" "}
          <span className="font-medium text-gray-900">{customerEmail}</span>.
        </p>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#B85D3B] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9E4E30] disabled:opacity-50"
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
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-6">
          <h3 className="text-base font-semibold text-gray-900">{designTitle}</h3>
          <p className="mt-0.5 text-xs text-gray-600">
            {productName} · {materialName} · {widthMm}×{heightMm} mm
          </p>

          <div
            className="mt-4 overflow-hidden rounded-md border border-gray-200 bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: previewSvg }}
          />

          <dl className="mt-5 space-y-2 border-t border-gray-200 pt-4 text-sm">
            <div className="flex justify-between text-gray-600">
              <dt>Quantity</dt>
              <dd className="font-medium text-gray-900">{breakdown.quantity} units</dd>
            </div>
            {breakdown.discountPercent > 0 && (
              <div className="flex justify-between text-emerald-700">
                <dt>Volume Discount ({breakdown.discountPercent}%)</dt>
                <dd>-{formatCurrency(breakdown.discountTotalExVat)}</dd>
              </div>
            )}
            <div className="flex justify-between text-gray-600">
              <dt>Subtotal (ex VAT)</dt>
              <dd className="font-medium text-gray-900">
                {formatCurrency(breakdown.subtotalExVat)}
              </dd>
            </div>
            <div className="flex justify-between text-gray-600">
              <dt>VAT ({Math.round(breakdown.vatRate * 100)}%)</dt>
              <dd className="font-medium text-gray-900">
                {formatCurrency(breakdown.vatAmount)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-semibold text-gray-900">
              <dt>Total (inc. VAT)</dt>
              <dd>{formatCurrency(breakdown.totalIncVat)}</dd>
            </div>
          </dl>

          <p className="mt-4 flex items-center gap-1.5 text-xs text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Proof {proofVersion} verified for production
          </p>
        </div>
      </aside>
    </div>
  );
}
