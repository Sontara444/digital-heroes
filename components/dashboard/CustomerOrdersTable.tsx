"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Receipt, RefreshCw, Search, XCircle } from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import { formatDate } from "@/lib/format";
import type { CustomerOrderSummary } from "@/lib/services/customer-portal";
import type { PipelineStage } from "@/types/domain";
import { Card, EmptyState, INPUT_CLASS, SELECT_CLASS, TABLE } from "@/components/ui/Panel";
import { PIPELINE_STAGES, PaymentStatusBadge, STAGE_LABEL, StageBadge } from "@/components/ui/StatusBadge";
import { buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

interface CustomerOrdersTableProps {
  orders: CustomerOrderSummary[];
  highlightedOrderNumber?: string;
  returnedFromCheckout?: boolean;
  paymentCancelled?: boolean;
}

export function CustomerOrdersTable({
  orders,
  highlightedOrderNumber,
  returnedFromCheckout = false,
  paymentCancelled = false,
}: CustomerOrdersTableProps) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<"ALL" | PipelineStage>("ALL");
  const [reorderTarget, setReorderTarget] = useState<CustomerOrderSummary | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  const highlightedOrder = useMemo(
    () =>
      highlightedOrderNumber
        ? orders.find((o) => o.orderNumber === highlightedOrderNumber)
        : undefined,
    [orders, highlightedOrderNumber],
  );
  const isVerifiedPaid = highlightedOrder?.paymentStatus === "paid";

  useEffect(() => {
    if (!returnedFromCheckout || !highlightedOrderNumber || paymentCancelled) return;
    if (isVerifiedPaid) {
      toast.success(
        `Order ${highlightedOrderNumber} confirmed`,
        highlightedOrder?.paymentProvider === "sandbox_test"
          ? "Order captured in sandbox evaluation mode."
          : "Stripe payment verified and production queued. Your VAT receipt is ready.",
      );
    } else if (highlightedOrder) {
      toast.warning(
        `Awaiting payment confirmation for ${highlightedOrderNumber}`,
        "We have not yet received verified payment confirmation from Stripe.",
      );
    }
  }, [
    returnedFromCheckout,
    highlightedOrderNumber,
    paymentCancelled,
    isVerifiedPaid,
    highlightedOrder,
    toast,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (stage !== "ALL" && o.pipelineStage !== stage) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) || o.productName.toLowerCase().includes(q)
      );
    });
  }, [orders, query, stage]);

  async function handleReorder(order: CustomerOrderSummary) {
    setReorderingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}/reorder`, { method: "POST" });
      const data = (await res.json()) as {
        mode?: "stripe" | "sandbox_test";
        checkoutUrl?: string | null;
        orderNumber?: string;
        error?: string;
      };
      if (!res.ok) {
        toast.error("Reorder failed", data.error ?? "Unable to place reorder.");
        return;
      }
      // Reorders are paid like any other order: hand off to Stripe Checkout.
      if (data.mode === "stripe" && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      setReorderTarget(null);
      toast.success(
        `Reorder placed: ${data.orderNumber ?? ""}`,
        `${order.productName} (${order.quantity} units) queued from your approved proof.`,
      );
      router.refresh();
    } catch {
      toast.error("Network error", "Could not place reorder right now.");
    } finally {
      setReorderingId(null);
    }
  }

  return (
    <>
      {highlightedOrderNumber && (paymentCancelled || (returnedFromCheckout && highlightedOrder)) && (
        <div
          role="status"
          className={`mb-6 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            paymentCancelled || !isVerifiedPaid
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {paymentCancelled || !isVerifiedPaid ? (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <p>
            {paymentCancelled ? (
              <>
                Payment for <strong>{highlightedOrderNumber}</strong> was cancelled. No charge
                was made.
              </>
            ) : isVerifiedPaid ? (
              <>
                Order <strong>{highlightedOrderNumber}</strong> is paid and confirmed. Your VAT
                receipt is available from the invoice link below.
              </>
            ) : highlightedOrder?.paymentStatus === "failed" ? (
              <>
                Payment for <strong>{highlightedOrderNumber}</strong> did not succeed. Production
                has not started.
              </>
            ) : (
              <>
                Order <strong>{highlightedOrderNumber}</strong> is awaiting verified Stripe payment
                confirmation. Production will start automatically once payment settles.
              </>
            )}
          </p>
        </div>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by order number or product"
              aria-label="Search orders"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by status"
            value={stage}
            onChange={(e) => setStage(e.target.value as "ALL" | PipelineStage)}
            className={`${SELECT_CLASS} sm:w-48`}
          >
            <option value="ALL">All statuses</option>
            {PIPELINE_STAGES.map((s) => (
              <option key={s} value={s}>
                {STAGE_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        {orders.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No orders yet"
            description="Configure a product, approve your proof and your orders will appear here."
            action={
              <Link href="/configure" className={buttonClasses("primary", "md")}>
                Start your first order
              </Link>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No matching orders"
            description="Try a different search term or status filter."
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className={`${TABLE.wrapper} hidden md:block`}>
              <table className={TABLE.table}>
                <thead className="bg-slate-50/60">
                  <tr>
                    <th className={TABLE.th}>Order</th>
                    <th className={TABLE.th}>Product</th>
                    <th className={TABLE.th}>Payment</th>
                    <th className={TABLE.th}>Status</th>
                    <th className={TABLE.th}>Date</th>
                    <th className={TABLE.thRight}>Total</th>
                    <th className={TABLE.thRight}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((order) => {
                    const highlighted = order.orderNumber === highlightedOrderNumber;
                    return (
                      <tr
                        key={order.id}
                        className={`${TABLE.row} ${highlighted ? "bg-brand-50/50" : ""}`}
                      >
                        <td className={TABLE.td}>
                          <span className="font-medium text-slate-900">{order.orderNumber}</span>
                          <span className="block text-xs text-slate-500">
                            Proof {order.proofVersion}
                          </span>
                        </td>
                        <td className={TABLE.td}>
                          <span className="text-slate-900">{order.productName}</span>
                          <span className="block text-xs text-slate-500">
                            {order.quantity.toLocaleString("en-GB")} units
                          </span>
                        </td>
                        <td className={TABLE.td}>
                          <PaymentStatusBadge
                            status={order.paymentStatus}
                            provider={order.paymentProvider}
                          />
                        </td>
                        <td className={TABLE.td}>
                          <StageBadge stage={order.pipelineStage} />
                        </td>
                        <td className={TABLE.td}>{formatDate(order.createdAt)}</td>
                        <td className={TABLE.tdRight}>
                          <span className="font-medium text-slate-900">
                            {formatCurrency(order.totalIncVat)}
                          </span>
                          <span className="block text-xs text-slate-500">inc. VAT</span>
                        </td>
                        <td className={TABLE.tdRight}>
                          <OrderActions
                            order={order}
                            busy={reorderingId === order.id}
                            onReorder={() => setReorderTarget(order)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {filtered.map((order) => (
                <li
                  key={order.id}
                  className={`p-4 ${
                    order.orderNumber === highlightedOrderNumber ? "bg-brand-50/50" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{order.orderNumber}</p>
                      <p className="mt-0.5 truncate text-sm text-slate-600">
                        {order.productName} · {order.quantity} units
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDate(order.createdAt)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(order.totalIncVat)}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PaymentStatusBadge
                        status={order.paymentStatus}
                        provider={order.paymentProvider}
                      />
                      <StageBadge stage={order.pipelineStage} />
                    </div>
                    <OrderActions
                      order={order}
                      busy={reorderingId === order.id}
                      onReorder={() => setReorderTarget(order)}
                    />
                  </div>
                </li>
              ))}
            </ul>

            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              Showing {filtered.length} of {orders.length} orders
            </div>
          </>
        )}
      </Card>

      <ConfirmDialog
        open={reorderTarget !== null}
        title={reorderTarget ? `Reorder ${reorderTarget.orderNumber}?` : ""}
        description="Repeats this order with your saved artwork and approved proof — no redesign needed. It is re-priced at today's rates and you'll pay at checkout."
        confirmLabel="Reorder & pay"
        tone="primary"
        busy={reorderingId !== null}
        onCancel={() => setReorderTarget(null)}
        onConfirm={() => {
          if (reorderTarget) void handleReorder(reorderTarget);
        }}
      >
        {reorderTarget && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <p className="font-medium text-slate-900">{reorderTarget.productName}</p>
            <p className="mt-0.5 text-slate-600">
              {reorderTarget.quantity} units · Proof {reorderTarget.proofVersion} ·{" "}
              <span className="font-semibold text-slate-900">
                {formatCurrency(reorderTarget.totalIncVat)}
              </span>{" "}
              inc. VAT last time
            </p>
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

function OrderActions({
  order,
  busy,
  onReorder,
}: {
  order: CustomerOrderSummary;
  busy: boolean;
  onReorder: () => void;
}) {
  return (
    <div className="inline-flex items-center gap-1.5">
      {order.hasInvoice && (
        <a
          href={`/api/invoices/${order.id}`}
          target="_blank"
          rel="noreferrer"
          className={buttonClasses("secondary", "sm")}
          title="Download VAT invoice"
        >
          <FileText className="h-3.5 w-3.5" />
          Invoice
        </a>
      )}
      <button
        type="button"
        onClick={onReorder}
        disabled={busy}
        className={buttonClasses("secondary", "sm")}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
        {busy ? "Reordering…" : "Reorder"}
      </button>
    </div>
  );
}
