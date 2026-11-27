"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, Loader2, ShieldCheck } from "lucide-react";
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
        className="space-y-6 rounded-2xl border border-[#DCD7CC] bg-white p-6 lg:col-span-7"
      >
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
          <div>
            <Badge tone="success">Proof {proofVersion} Approved</Badge>
            <h2 className="mt-2 text-xl font-bold text-zinc-950">
              Dispatch &amp; Per-Order Checkout
            </h2>
          </div>
          <ShieldCheck className="h-6 w-6 text-emerald-700" />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {errorMsg}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-zinc-600">
              Recipient Name
            </label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-zinc-600">
              Company / Club (Optional)
            </label>
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase text-zinc-600">
              Delivery Address
            </label>
            <input
              required
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-zinc-600">
              City
            </label>
            <input
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-zinc-600">
              Postcode
            </label>
            <input
              required
              value={postcode}
              onChange={(e) => setPostcode(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase text-zinc-600">
              Country
            </label>
            <input
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-[#FAF9F5] p-4 text-xs text-zinc-600">
          <p className="font-semibold text-zinc-900">
            Transactional Single-Order Payment (No Subscription)
          </p>
          <p className="mt-1">
            Receipt &amp; invoice emailed to <span className="font-mono">{customerEmail}</span>{" "}
            in Xero-ready accounting structure. High-res server print files generate
            immediately upon payment confirmation.
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C84B1F] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#AD3D16] disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Capturing order &amp; generating print files...
            </>
          ) : (
            <>
              <CreditCard className="h-4 w-4" />
              Pay {formatCurrency(breakdown.totalIncVat)} &amp; Send to Print Floor
            </>
          )}
        </button>
      </form>

      <aside className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-zinc-900 bg-zinc-950 p-6 text-zinc-100">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#E05A2B]">
            Approved Proof Summary
          </p>
          <h3 className="mt-1 text-lg font-bold text-white">{designTitle}</h3>
          <p className="font-mono text-xs text-zinc-400">
            {productName} · {materialName} · {widthMm}×{heightMm}mm
          </p>

          <div
            className="mt-4 overflow-hidden rounded-xl border border-zinc-800 bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: previewSvg }}
          />

          <dl className="mt-5 space-y-2 border-t border-zinc-800 pt-4 font-mono text-xs">
            <div className="flex justify-between text-zinc-400">
              <dt>Quantity</dt>
              <dd className="text-white">{breakdown.quantity} units</dd>
            </div>
            {breakdown.discountPercent > 0 && (
              <div className="flex justify-between text-emerald-400">
                <dt>Volume Discount ({breakdown.discountPercent}%)</dt>
                <dd>-{formatCurrency(breakdown.discountTotalExVat)}</dd>
              </div>
            )}
            <div className="flex justify-between text-zinc-400">
              <dt>Subtotal (ex VAT)</dt>
              <dd className="text-white">{formatCurrency(breakdown.subtotalExVat)}</dd>
            </div>
            <div className="flex justify-between text-zinc-400">
              <dt>VAT ({Math.round(breakdown.vatRate * 100)}%)</dt>
              <dd className="text-white">{formatCurrency(breakdown.vatAmount)}</dd>
            </div>
            <div className="flex justify-between border-t border-zinc-800 pt-2 text-base font-bold text-white">
              <dt>Total Payable</dt>
              <dd>{formatCurrency(breakdown.totalIncVat)}</dd>
            </div>
          </dl>

          <div className="mt-4 flex items-center gap-2 font-mono text-[11px] text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Approval Gate Verified ({proofVersion})
          </div>
        </div>
      </aside>
    </div>
  );
}
