"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  MessageSquareWarning,
  RefreshCw,
} from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import type { PipelineStage, Profile } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string;
  pipelineStage: PipelineStage;
  totalIncVat: number;
  subtotalExVat: number;
  vatTotal: number;
  createdAt: string;
  productName: string;
  quantity: number;
  proofVersion: string;
  hasInvoice: boolean;
}

export interface CustomerSavedDesignSummary {
  id: string;
  title: string;
  productSlug: string;
  productName: string;
  widthMm: number;
  heightMm: number;
  materialCode?: string;
  materialName: string;
  quantity: number;
  readinessScore: number;
  dpi: number;
  bleedMm: number;
  previewSvg: string | null;
  createdAt: string;
}

export interface CustomerProofSummary {
  id: string;
  savedDesignId: string;
  designTitle: string;
  versionLabel: string;
  status: "pending_review" | "changes_requested" | "approved";
  revisionNotes: string | null;
  previewSvg: string;
  productSlug: string;
  widthMm: number;
  heightMm: number;
  materialCode: string;
  quantity: number;
  createdAt: string;
}

interface CustomerDashboardClientProps {
  profile: Profile;
  orders: CustomerOrderSummary[];
  savedDesigns: CustomerSavedDesignSummary[];
  proofs: CustomerProofSummary[];
  highlightedOrderNumber?: string;
}

const STAGE_TONE: Record<PipelineStage, "neutral" | "accent" | "warning" | "success"> = {
  QUOTE: "neutral",
  ORDER: "accent",
  ARTWORK: "accent",
  PROOF: "warning",
  PRODUCTION: "accent",
  COMPLETED: "success",
};

export function CustomerDashboardClient({
  profile,
  orders,
  savedDesigns,
  proofs: initialProofs,
  highlightedOrderNumber,
}: CustomerDashboardClientProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [proofs, setProofs] = useState(initialProofs);
  const [revisionNotes, setRevisionNotes] = useState<Record<string, string>>({});
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone }),
      });
      const data = (await res.json()) as { error?: string };
      setProfileMsg(res.ok ? "Profile updated." : data.error ?? "Update failed.");
      if (res.ok) router.refresh();
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleProofDecision(
    proofId: string,
    action: "approve" | "request_changes",
  ) {
    setActionMsg(null);
    const res = await fetch(`/api/proofs/${proofId}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        notes:
          action === "request_changes"
            ? revisionNotes[proofId] ?? ""
            : "Approved from Customer Dashboard.",
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionMsg(data.error ?? "Could not update proof.");
      return;
    }

    setProofs((prev) =>
      prev.map((p) =>
        p.id === proofId
          ? {
              ...p,
              status: action === "approve" ? "approved" : "changes_requested",
              revisionNotes:
                action === "request_changes" ? revisionNotes[proofId] ?? "" : null,
            }
          : p,
      ),
    );
    setActionMsg(
      action === "approve"
        ? "Proof approved. You can now proceed to checkout."
        : "Change request logged.",
    );
  }

  async function handleOneClickReorder(orderId: string) {
    setReorderingId(orderId);
    setActionMsg(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/reorder`, {
        method: "POST",
      });
      const data = (await res.json()) as { orderNumber?: string; error?: string };
      if (!res.ok) {
        setActionMsg(data.error ?? "Reorder failed.");
        return;
      }
      setActionMsg(`Reorder placed: ${data.orderNumber}.`);
      router.refresh();
    } finally {
      setReorderingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {highlightedOrderNumber && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          Order <strong>{highlightedOrderNumber}</strong> confirmed. Your receipt is
          available below.
        </div>
      )}

      {actionMsg && (
        <div
          role="status"
          className="rounded-md border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900"
        >
          {actionMsg}
        </div>
      )}

      {/* Account & Profile Status */}
      <section className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-4">
          <h2 className="text-base font-semibold text-gray-900">
            Account &amp; Profile
          </h2>
          <Badge tone="success">{profile.accountStatus}</Badge>
        </div>

        <form onSubmit={saveProfile} className="mt-4 grid gap-4 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Email
            </label>
            <input
              disabled
              value={profile.email}
              className="w-full rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Full Name
            </label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Phone
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+44 7700 900000"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {profileSaving ? "Saving..." : "Update Profile"}
            </button>
          </div>
        </form>
        {profileMsg && (
          <p className="mt-2 text-xs text-emerald-700">{profileMsg}</p>
        )}
      </section>

      {/* Order History & One-Click Reorder */}
      <section className="rounded-lg border border-gray-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-4">
          <h2 className="text-base font-semibold text-gray-900">
            Order History ({orders.length})
          </h2>
          <Link
            href="/configure"
            className="text-sm font-medium text-[#B85D3B] hover:underline"
          >
            New configuration
          </Link>
        </div>

        {orders.length === 0 ? (
          <p className="py-6 text-sm text-gray-500">No orders placed yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {orders.map((order) => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-gray-200 bg-gray-50 p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900">
                      {order.orderNumber}
                    </span>
                    <Badge tone={STAGE_TONE[order.pipelineStage]}>
                      {order.pipelineStage}
                    </Badge>
                    <span className="text-xs text-gray-500">
                      Proof {order.proofVersion}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-gray-700">
                    {order.productName} · {order.quantity} units ·{" "}
                    <span className="font-semibold">
                      {formatCurrency(order.totalIncVat)}
                    </span>{" "}
                    (inc. VAT)
                  </p>
                  <p className="text-xs text-gray-500">
                    Ordered {order.createdAt.slice(0, 10)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.hasInvoice && (
                    <a
                      href={`/api/invoices/${order.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Invoice
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOneClickReorder(order.id)}
                    disabled={reorderingId === order.id}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#B85D3B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#9E4E30] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        reorderingId === order.id ? "animate-spin" : ""
                      }`}
                    />
                    {reorderingId === order.id ? "Reordering..." : "Reorder"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Designs */}
      <section className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="border-b border-gray-100 pb-4 text-base font-semibold text-gray-900">
          Saved Designs ({savedDesigns.length})
        </h2>

        {savedDesigns.length === 0 ? (
          <p className="py-6 text-sm text-gray-500">
            No saved designs yet. Open the{" "}
            <Link href="/designer" className="font-medium text-[#B85D3B] underline">
              Online Designer
            </Link>{" "}
            to create one.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedDesigns.map((design) => (
              <div
                key={design.id}
                className="flex flex-col justify-between rounded-md border border-gray-200 bg-gray-50 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="success">Score {design.readinessScore}/100</Badge>
                    <span className="text-xs text-gray-500">
                      {design.dpi} DPI · {design.bleedMm}mm bleed
                    </span>
                  </div>
                  {design.previewSvg && (
                    <div
                      className="mt-3 flex h-36 items-center justify-center overflow-hidden rounded border border-gray-200 bg-white p-2 [&_svg]:max-h-32 [&_svg]:w-auto"
                      dangerouslySetInnerHTML={{ __html: design.previewSvg }}
                    />
                  )}
                  <h3 className="mt-3 text-sm font-semibold text-gray-900">
                    {design.title}
                  </h3>
                  <p className="mt-1 text-xs text-gray-600">
                    {design.productName} · {design.widthMm}×{design.heightMm}mm ·{" "}
                    {design.materialName} · {design.quantity} units
                  </p>
                </div>

                <Link
                  href={`/designer?designId=${design.id}`}
                  className="mt-4 text-xs font-medium text-[#B85D3B] hover:underline"
                >
                  Open Saved Design in Designer →
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Proofs */}
      <section className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="border-b border-gray-100 pb-4 text-base font-semibold text-gray-900">
          Proofs &amp; Versions ({proofs.length})
        </h2>

        {proofs.length === 0 ? (
          <p className="py-6 text-sm text-gray-500">No proofs generated yet.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {proofs.map((proof) => (
              <div
                key={proof.id}
                className="rounded-md border border-gray-200 bg-gray-50 p-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-semibold text-gray-900">
                      {proof.designTitle} ({proof.versionLabel})
                    </span>
                    <p className="text-xs text-gray-500">
                      {proof.createdAt.slice(0, 10)}
                    </p>
                  </div>
                  <Badge
                    tone={
                      proof.status === "approved"
                        ? "success"
                        : proof.status === "changes_requested"
                          ? "warning"
                          : "accent"
                    }
                  >
                    {proof.status.replace("_", " ")}
                  </Badge>
                </div>

                <div
                  className="mt-3 flex h-36 items-center justify-center overflow-hidden rounded border border-gray-200 bg-white p-2 [&_svg]:max-h-32 [&_svg]:w-auto"
                  dangerouslySetInnerHTML={{ __html: proof.previewSvg }}
                />

                {proof.revisionNotes && (
                  <p className="mt-2 text-xs text-amber-800">
                    Revision note: {proof.revisionNotes}
                  </p>
                )}

                {proof.status === "changes_requested" && (
                  <Link
                    href={`/designer?designId=${proof.savedDesignId}`}
                    className="mt-3 inline-flex text-xs font-medium text-[#B85D3B] hover:underline"
                  >
                    Edit Design &amp; Submit New Proof Version →
                  </Link>
                )}

                {proof.status === "pending_review" && (
                  <div className="mt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() => handleProofDecision(proof.id, "approve")}
                      className="flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve {proof.versionLabel}
                    </button>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={revisionNotes[proof.id] ?? ""}
                        onChange={(e) =>
                          setRevisionNotes((prev) => ({
                            ...prev,
                            [proof.id]: e.target.value,
                          }))
                        }
                        placeholder="Request revision notes..."
                        className="flex-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleProofDecision(proof.id, "request_changes")
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900"
                      >
                        <MessageSquareWarning className="h-3.5 w-3.5" />
                        Revise
                      </button>
                    </div>
                  </div>
                )}

                {proof.status === "approved" && (
                  <Link
                    href={`/checkout?designId=${proof.savedDesignId}&proofId=${proof.id}&qty=${proof.quantity}&mat=${encodeURIComponent(
                      proof.materialCode,
                    )}&w=${proof.widthMm}&h=${proof.heightMm}`}
                    className="mt-3 flex w-full items-center justify-center rounded-md bg-[#B85D3B] px-3 py-2 text-xs font-medium text-white hover:bg-[#9E4E30]"
                  >
                    Proceed to Checkout ({proof.versionLabel})
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
