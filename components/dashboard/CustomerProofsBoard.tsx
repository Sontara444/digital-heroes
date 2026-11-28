"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, FileCheck2, MessageSquareWarning, PenLine } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { CustomerProofSummary } from "@/lib/services/customer-portal";
import { Card, EmptyState, INPUT_CLASS } from "@/components/ui/Panel";
import { PROOF_STATUS_LABEL, ProofStatusBadge, type ProofStatus } from "@/components/ui/StatusBadge";
import { buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { DesignPreview } from "@/components/dashboard/DesignPreview";

type Filter = "all" | ProofStatus;

const FILTERS: Filter[] = ["all", "pending_review", "changes_requested", "approved"];

type ProofDialog =
  | { kind: "approve"; proof: CustomerProofSummary }
  | { kind: "revise"; proof: CustomerProofSummary }
  | null;

export function CustomerProofsBoard({ proofs: initialProofs }: { proofs: CustomerProofSummary[] }) {
  const router = useRouter();
  const toast = useToast();
  const [proofs, setProofs] = useState(initialProofs);
  const [filter, setFilter] = useState<Filter>(() =>
    initialProofs.some((p) => p.status === "pending_review") ? "pending_review" : "all",
  );
  const [dialog, setDialog] = useState<ProofDialog>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: proofs.length,
      pending_review: 0,
      changes_requested: 0,
      approved: 0,
    };
    for (const p of proofs) c[p.status] += 1;
    return c;
  }, [proofs]);

  const visible = filter === "all" ? proofs : proofs.filter((p) => p.status === filter);

  async function decide(proof: CustomerProofSummary, action: "approve" | "request_changes") {
    const notes = action === "request_changes" ? revisionNote.trim() : "";
    setBusyId(proof.id);
    try {
      const res = await fetch(`/api/proofs/${proof.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          notes: action === "request_changes" ? notes : "Approved from Customer Dashboard.",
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
                revisionNotes: action === "request_changes" ? notes : null,
              }
            : p,
        ),
      );
      setDialog(null);
      setRevisionNote("");
      if (action === "approve") {
        toast.success(`Proof ${proof.versionLabel} approved`, "Checkout is now unlocked for this design.");
      } else {
        toast.info("Revision request logged", "Edit the saved design to generate the next proof version.");
      }
      router.refresh();
    } catch {
      toast.error("Network error", "Could not update proof status.");
    } finally {
      setBusyId(null);
    }
  }

  if (proofs.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={FileCheck2}
          title="No proofs yet"
          description="Save a design in the online designer and submit it for proofing. Proofs you need to review will appear here."
          action={
            <Link href="/designer" className={buttonClasses("primary", "md")}>
              Open designer
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <>
      <div
        role="tablist"
        aria-label="Filter proofs"
        className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200"
      >
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(f)}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "border-brand-500 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {f === "all" ? "All proofs" : PROOF_STATUS_LABEL[f]}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {counts[f]}
              </span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={FileCheck2}
            title="Nothing here"
            description="No proofs match this filter."
          />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((proof) => {
            const busy = busyId === proof.id;
            return (
              <Card key={proof.id} className="flex flex-col overflow-hidden">
                <DesignPreview svg={proof.previewSvg} className="h-48 border-b border-slate-100" />
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {proof.designTitle}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Version {proof.versionLabel} · {formatDate(proof.createdAt)}
                      </p>
                    </div>
                    <ProofStatusBadge status={proof.status} />
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <dt className="text-slate-500">Size</dt>
                      <dd className="font-medium text-slate-900">
                        {proof.widthMm} × {proof.heightMm} mm
                      </dd>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                      <dt className="text-slate-500">Quantity</dt>
                      <dd className="font-medium text-slate-900">
                        {proof.quantity.toLocaleString("en-GB")}
                      </dd>
                    </div>
                  </dl>

                  {proof.revisionNotes && (
                    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <span className="font-medium">Your note:</span> {proof.revisionNotes}
                    </p>
                  )}

                  <div className="mt-auto pt-4">
                    {proof.status === "pending_review" && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDialog({ kind: "approve", proof })}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRevisionNote("");
                            setDialog({ kind: "revise", proof });
                          }}
                          className={buttonClasses("secondary", "md", "flex-1")}
                        >
                          <MessageSquareWarning className="h-4 w-4" />
                          Request changes
                        </button>
                      </div>
                    )}

                    {proof.status === "changes_requested" && (
                      <Link
                        href={`/designer?designId=${proof.savedDesignId}`}
                        className={buttonClasses("secondary", "md", "w-full")}
                      >
                        <PenLine className="h-4 w-4" />
                        Edit design &amp; resubmit
                      </Link>
                    )}

                    {proof.status === "approved" && (
                      <Link
                        href={`/checkout?designId=${proof.savedDesignId}&proofId=${proof.id}&qty=${proof.quantity}&mat=${encodeURIComponent(
                          proof.materialCode,
                        )}&w=${proof.widthMm}&h=${proof.heightMm}`}
                        className={buttonClasses("primary", "md", "w-full")}
                      >
                        Proceed to checkout
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={dialog?.kind === "approve"}
        title={dialog?.kind === "approve" ? `Approve proof ${dialog.proof.versionLabel}?` : ""}
        description="Approving this digital proof unlocks checkout and locks the artwork for production."
        confirmLabel="Approve proof"
        tone="success"
        busy={busyId !== null}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.kind === "approve") void decide(dialog.proof, "approve");
        }}
      >
        {dialog?.kind === "approve" && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <p className="font-medium text-slate-900">
              {dialog.proof.designTitle} · {dialog.proof.versionLabel}
            </p>
            <p className="mt-0.5 text-slate-500">
              {dialog.proof.widthMm}×{dialog.proof.heightMm} mm · {dialog.proof.quantity} units
            </p>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog?.kind === "revise"}
        title={dialog?.kind === "revise" ? `Request changes on ${dialog.proof.versionLabel}?` : ""}
        description="Describe what needs adjusting. You can then edit the design and generate a new proof version."
        confirmLabel="Submit request"
        tone="warning"
        busy={busyId !== null}
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.kind === "revise") void decide(dialog.proof, "request_changes");
        }}
      >
        <textarea
          rows={3}
          value={revisionNote}
          onChange={(e) => setRevisionNote(e.target.value)}
          placeholder="e.g. Increase the title font size, or move the logo 5mm right…"
          aria-label="Revision notes"
          className={INPUT_CLASS}
        />
      </ConfirmDialog>
    </>
  );
}
