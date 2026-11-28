"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
} from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import type { PipelineStage, Profile } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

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
  justPaid?: boolean;
}

const STAGE_TONE: Record<PipelineStage, "neutral" | "accent" | "warning" | "success"> = {
  QUOTE: "neutral",
  ORDER: "accent",
  ARTWORK: "accent",
  PROOF: "warning",
  PRODUCTION: "accent",
  COMPLETED: "success",
};

const INPUT_CLASS =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none transition focus:border-[#B85D3B] focus:ring-2 focus:ring-[#B85D3B]/15";

type DashboardConfirmState =
  | {
      kind: "approve_proof";
      proof: CustomerProofSummary;
    }
  | {
      kind: "revise_proof";
      proof: CustomerProofSummary;
    }
  | {
      kind: "reorder";
      order: CustomerOrderSummary;
    }
  | null;

export function CustomerDashboardClient({
  profile,
  orders,
  savedDesigns,
  proofs: initialProofs,
  highlightedOrderNumber,
  justPaid = false,
}: CustomerDashboardClientProps) {
  const router = useRouter();
  const toast = useToast();

  const [fullName, setFullName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [profileSaving, setProfileSaving] = useState(false);

  const [proofs, setProofs] = useState(initialProofs);
  const [revisionNotes, setRevisionNotes] = useState<Record<string, string>>({});
  const [modalRevisionNote, setModalRevisionNote] = useState("");
  const [proofBusyId, setProofBusyId] = useState<string | null>(null);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<DashboardConfirmState>(null);

  useEffect(() => {
    if (justPaid && highlightedOrderNumber) {
      toast.success(
        `Order ${highlightedOrderNumber} confirmed`,
        "Payment received and production queued. Your VAT receipt is ready.",
      );
    }
  }, [justPaid, highlightedOrderNumber, toast]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, phone }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error("Update failed", data.error ?? "Could not save profile changes.");
        return;
      }
      toast.success("Profile updated", "Your contact details have been saved.");
      router.refresh();
    } catch {
      toast.error("Network error", "Could not update profile right now.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleProofDecision(
    proof: CustomerProofSummary,
    action: "approve" | "request_changes",
    notesValue: string,
  ) {
    setProofBusyId(proof.id);
    try {
      const res = await fetch(`/api/proofs/${proof.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          notes:
            action === "request_changes"
              ? notesValue
              : "Approved from Customer Dashboard.",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error("Could not update proof", data.error ?? "Please try again.");
        return;
      }

      setProofs((prev) =>
        prev.map((p) =>
          p.id === proof.id
            ? {
                ...p,
                status: action === "approve" ? "approved" : "changes_requested",
                revisionNotes: action === "request_changes" ? notesValue : null,
              }
            : p,
        ),
      );
      setConfirmState(null);
      if (action === "approve") {
        toast.success(
          `Proof ${proof.versionLabel} approved`,
          "Checkout is now unlocked for this design.",
        );
      } else {
        toast.info(
          "Revision request logged",
          "Edit the saved design to generate the next proof version.",
        );
      }
      router.refresh();
    } catch {
      toast.error("Network error", "Could not update proof status.");
    } finally {
      setProofBusyId(null);
    }
  }

  async function handleOneClickReorder(order: CustomerOrderSummary) {
    setReorderingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}/reorder`, {
        method: "POST",
      });
      const data = (await res.json()) as { orderNumber?: string; error?: string };
      if (!res.ok) {
        toast.error("Reorder failed", data.error ?? "Unable to place reorder.");
        return;
      }
      setConfirmState(null);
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

  function openRevisionModal(proof: CustomerProofSummary) {
    setModalRevisionNote(revisionNotes[proof.id] ?? "");
    setConfirmState({ kind: "revise_proof", proof });
  }

  const isDialogBusy = Boolean(proofBusyId || reorderingId);

  return (
    <div className="space-y-8">
      {highlightedOrderNumber && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span>
            Order <strong>{highlightedOrderNumber}</strong> confirmed. Your receipt is
            available below.
          </span>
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

        <form onSubmit={saveProfile} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="dash-email"
              className="mb-1 block text-xs font-medium text-gray-600"
            >
              Email
            </label>
            <input
              id="dash-email"
              disabled
              value={profile.email}
              className="w-full rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500"
            />
          </div>
          <div>
            <label
              htmlFor="dash-name"
              className="mb-1 block text-xs font-medium text-gray-600"
            >
              Full Name
            </label>
            <input
              id="dash-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label
              htmlFor="dash-phone"
              className="mb-1 block text-xs font-medium text-gray-600"
            >
              Phone
            </label>
            <input
              id="dash-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+44 7700 900000"
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={profileSaving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition-all duration-150 hover:bg-gray-800 active:scale-[0.99] disabled:opacity-50"
            >
              {profileSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {profileSaving ? "Saving..." : "Update Profile"}
            </button>
          </div>
        </form>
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
          <div className="py-8 text-center">
            <p className="text-sm text-gray-500">No orders placed yet.</p>
            <Link
              href="/configure"
              className="mt-3 inline-flex rounded-md bg-[#B85D3B] px-4 py-2 text-xs font-medium text-white hover:bg-[#9E4E30]"
            >
              Start Your First Order
            </Link>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {orders.map((order) => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-gray-200 bg-gray-50 p-4 transition-colors hover:border-gray-300"
              >
                <div className="min-w-0">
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
                      className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 shadow-xs transition-colors hover:bg-gray-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Invoice
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmState({ kind: "reorder", order })}
                    disabled={reorderingId === order.id}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#B85D3B] px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-all duration-150 hover:bg-[#9E4E30] active:scale-[0.99] disabled:opacity-50"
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
                className="flex flex-col justify-between rounded-md border border-gray-200 bg-gray-50 p-4 transition-all duration-150 hover:border-gray-300 hover:shadow-xs"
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
            {proofs.map((proof) => {
              const busy = proofBusyId === proof.id;
              return (
                <div
                  key={proof.id}
                  className="rounded-md border border-gray-200 bg-gray-50 p-4 transition-colors hover:border-gray-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <p className="mt-2 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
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
                        disabled={busy}
                        onClick={() =>
                          setConfirmState({ kind: "approve_proof", proof })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-2 text-xs font-medium text-white shadow-xs transition-all duration-150 hover:bg-emerald-800 active:scale-[0.99] disabled:opacity-50"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve {proof.versionLabel}
                      </button>
                      <div className="flex flex-col gap-2 sm:flex-row">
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
                          className="flex-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs outline-none transition focus:border-[#B85D3B] focus:ring-2 focus:ring-[#B85D3B]/15"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openRevisionModal(proof)}
                          className="inline-flex items-center justify-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50"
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
                      className="mt-3 flex w-full items-center justify-center rounded-md bg-[#B85D3B] px-3 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#9E4E30]"
                    >
                      Proceed to Checkout ({proof.versionLabel})
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Confirmation Popups */}
      <ConfirmDialog
        open={confirmState?.kind === "approve_proof"}
        title={
          confirmState?.kind === "approve_proof"
            ? `Approve Proof ${confirmState.proof.versionLabel}?`
            : ""
        }
        description="Approving this digital proof unlocks checkout and locks print artwork for production."
        confirmLabel="Approve Proof"
        tone="success"
        busy={isDialogBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (confirmState?.kind === "approve_proof") {
            void handleProofDecision(confirmState.proof, "approve", "");
          }
        }}
      >
        {confirmState?.kind === "approve_proof" && (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
            <p className="font-medium text-gray-900">
              {confirmState.proof.designTitle} · {confirmState.proof.versionLabel}
            </p>
            <p className="mt-0.5 text-gray-500">
              {confirmState.proof.widthMm}×{confirmState.proof.heightMm} mm ·{" "}
              {confirmState.proof.quantity} units
            </p>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmState?.kind === "revise_proof"}
        title={
          confirmState?.kind === "revise_proof"
            ? `Request Changes on ${confirmState.proof.versionLabel}?`
            : ""
        }
        description="Describe what needs adjusting so you can edit the design and generate a new proof version."
        confirmLabel="Submit Revision Request"
        tone="warning"
        busy={isDialogBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (confirmState?.kind === "revise_proof") {
            const trimmed = modalRevisionNote.trim();
            setRevisionNotes((prev) => ({
              ...prev,
              [confirmState.proof.id]: trimmed,
            }));
            void handleProofDecision(
              confirmState.proof,
              "request_changes",
              trimmed,
            );
          }
        }}
      >
        <textarea
          rows={3}
          value={modalRevisionNote}
          onChange={(e) => setModalRevisionNote(e.target.value)}
          placeholder="e.g. Increase font size on title or shift logo 5mm right..."
          className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none transition focus:border-[#B85D3B] focus:ring-2 focus:ring-[#B85D3B]/15"
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmState?.kind === "reorder"}
        title={
          confirmState?.kind === "reorder"
            ? `Reorder ${confirmState.order.orderNumber}?`
            : ""
        }
        description="This places a repeat order immediately using your saved artwork and approved proof."
        confirmLabel="Place Repeat Order"
        tone="primary"
        busy={isDialogBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (confirmState?.kind === "reorder") {
            void handleOneClickReorder(confirmState.order);
          }
        }}
      >
        {confirmState?.kind === "reorder" && (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
            <p className="font-medium text-gray-900">
              {confirmState.order.productName}
            </p>
            <p className="mt-0.5 text-gray-600">
              {confirmState.order.quantity} units · Proof{" "}
              {confirmState.order.proofVersion} ·{" "}
              <span className="font-semibold text-gray-900">
                {formatCurrency(confirmState.order.totalIncVat)}
              </span>{" "}
              inc. VAT
            </p>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
