"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ClipboardList,
  Download,
  Loader2,
  Lock,
  Search,
  X,
} from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import { formatDate } from "@/lib/format";
import type { AdminJobRecord } from "@/lib/services/admin-console";
import type { PipelineStage } from "@/types/domain";
import { Card, EmptyState, INPUT_CLASS, SELECT_CLASS, TABLE } from "@/components/ui/Panel";
import { PIPELINE_STAGES, PaymentStatusBadge, STAGE_LABEL } from "@/components/ui/StatusBadge";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

interface AdminOrdersManagerProps {
  jobs: AdminJobRecord[];
  initialStage?: PipelineStage;
}

export function AdminOrdersManager({ jobs: initialJobs, initialStage }: AdminOrdersManagerProps) {
  const router = useRouter();
  const toast = useToast();
  const [jobs, setJobs] = useState(initialJobs);

  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<"ALL" | PipelineStage>(initialStage ?? "ALL");
  const [divisionFilter, setDivisionFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminJobRecord | null>(null);

  const divisions = useMemo(
    () => Array.from(new Set(jobs.map((j) => j.divisionName))).sort(),
    [jobs],
  );

  const scoped = useMemo(() => jobs.filter((j) => j.isArchived === showArchived), [jobs, showArchived]);

  const stageCounts = useMemo(() => {
    const counts = Object.fromEntries(PIPELINE_STAGES.map((s) => [s, 0])) as Record<
      PipelineStage,
      number
    >;
    for (const j of scoped) counts[j.pipelineStage] += 1;
    return counts;
  }, [scoped]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped.filter((job) => {
      if (stageFilter !== "ALL" && job.pipelineStage !== stageFilter) return false;
      if (divisionFilter !== "ALL" && job.divisionName !== divisionFilter) return false;
      const created = job.createdAt.slice(0, 10);
      if (dateFrom && created < dateFrom) return false;
      if (dateTo && created > dateTo) return false;
      if (!q) return true;
      return (
        job.orderNumber.toLowerCase().includes(q) ||
        job.customerEmail.toLowerCase().includes(q) ||
        job.customerName.toLowerCase().includes(q) ||
        job.productName.toLowerCase().includes(q)
      );
    });
  }, [scoped, stageFilter, divisionFilter, dateFrom, dateTo, query]);

  const hasFilters =
    query !== "" || stageFilter !== "ALL" || divisionFilter !== "ALL" || dateFrom !== "" || dateTo !== "";

  function clearFilters() {
    setQuery("");
    setStageFilter("ALL");
    setDivisionFilter("ALL");
    setDateFrom("");
    setDateTo("");
  }

  async function patchOrder(
    job: AdminJobRecord,
    body: { pipelineStage?: PipelineStage; isArchived?: boolean },
  ) {
    setBusyId(job.id);
    try {
      const res = await fetch(`/api/admin/orders/${job.id}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("Update failed", data.error ?? "Could not update this order.");
        return;
      }
      setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, ...body } : j)));
      setArchiveTarget(null);
      if (body.pipelineStage) {
        toast.success(`${job.orderNumber} updated`, `Moved to ${STAGE_LABEL[body.pipelineStage]}.`);
      } else {
        toast.success(body.isArchived ? `${job.orderNumber} archived` : `${job.orderNumber} restored`);
      }
      router.refresh();
    } catch {
      toast.error("Network error", "Could not reach the server.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <Card>
        {/* Queue switch + stage pills */}
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium">
            {[
              { value: false, label: "Active queue" },
              { value: true, label: "Archived" },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setShowArchived(opt.value)}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  showArchived === opt.value
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            <StagePill
              label="All"
              count={scoped.length}
              active={stageFilter === "ALL"}
              onClick={() => setStageFilter("ALL")}
            />
            {PIPELINE_STAGES.map((s) => (
              <StagePill
                key={s}
                label={STAGE_LABEL[s]}
                count={stageCounts[s]}
                active={stageFilter === s}
                onClick={() => setStageFilter(stageFilter === s ? "ALL" : s)}
              />
            ))}
          </div>
        </div>

        {/* Filters */}
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_200px_160px_160px_auto]">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order, customer or product"
              aria-label="Search orders"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>
          <select
            aria-label="Filter by division"
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="ALL">All divisions</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Created from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={SELECT_CLASS}
          />
          <input
            type="date"
            aria-label="Created to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={SELECT_CLASS}
          />
          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasFilters}
            className={buttonClasses("ghost", "md")}
          >
            <X className="h-4 w-4" />
            Clear
          </button>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={jobs.length === 0 ? "No orders yet" : "No matching orders"}
            description={
              jobs.length === 0
                ? "Orders will appear here as soon as customers check out."
                : "Adjust the filters or switch between the active queue and archive."
            }
          />
        ) : (
          <>
            <div className={TABLE.wrapper}>
              <table className={TABLE.table}>
                <thead className="bg-slate-50/60">
                  <tr>
                    <th className={TABLE.th}>Order</th>
                    <th className={TABLE.th}>Customer</th>
                    <th className={TABLE.th}>Product</th>
                    <th className={TABLE.th}>Payment</th>
                    <th className={TABLE.th}>Print files</th>
                    <th className={TABLE.th}>Stage</th>
                    <th className={TABLE.thRight}>Total</th>
                    <th className={TABLE.thRight}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((job) => {
                    const busy = busyId === job.id;
                    return (
                      <tr key={job.id} className={TABLE.row}>
                        <td className={TABLE.td}>
                          <span className="font-medium text-slate-900">{job.orderNumber}</span>
                          <span className="block text-xs text-slate-500">
                            {formatDate(job.createdAt)}
                          </span>
                        </td>
                        <td className={`${TABLE.td} max-w-[220px]`}>
                          <span className="block truncate text-slate-900">{job.customerName}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {job.customerEmail}
                          </span>
                        </td>
                        <td className={`${TABLE.td} max-w-[240px]`}>
                          <span className="block truncate text-slate-900">{job.productName}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {job.divisionName} · {job.quantity.toLocaleString("en-GB")} units
                          </span>
                        </td>
                        <td className={TABLE.td}>
                          <PaymentStatusBadge
                            status={job.paymentStatus}
                            provider={job.paymentProvider}
                          />
                        </td>
                        <td className={TABLE.td}>
                          {job.filesUnlocked ? (
                            <Badge tone="success">
                              <CheckCircle2 className="h-3 w-3" />
                              {job.fileCount} file{job.fileCount === 1 ? "" : "s"} ready
                            </Badge>
                          ) : (
                            <Badge tone="neutral">
                              <Lock className="h-3 w-3" />
                              {job.paymentStatus === "paid" ? "Print locked" : "Awaiting payment"}
                            </Badge>
                          )}
                        </td>
                        <td className={TABLE.td}>
                          <div className="flex items-center gap-2">
                            <select
                              aria-label={`Stage for ${job.orderNumber}`}
                              value={job.pipelineStage}
                              disabled={busy}
                              onChange={(e) =>
                                void patchOrder(job, {
                                  pipelineStage: e.target.value as PipelineStage,
                                })
                              }
                              className={`${SELECT_CLASS} py-1.5 text-xs`}
                            >
                              {PIPELINE_STAGES.map((s) => (
                                <option key={s} value={s}>
                                  {STAGE_LABEL[s]}
                                </option>
                              ))}
                            </select>
                            {busy && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                          </div>
                        </td>
                        <td className={TABLE.tdRight}>
                          <span className="font-medium text-slate-900">
                            {formatCurrency(job.totalIncVat)}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {formatCurrency(job.subtotalExVat)} ex VAT
                          </span>
                        </td>
                        <td className={TABLE.tdRight}>
                          <div className="inline-flex items-center gap-1.5">
                            {job.filesUnlocked && (
                              <a
                                href={`/api/admin/orders/${job.id}/download`}
                                className={buttonClasses("secondary", "sm")}
                                title={job.outputDirectory ?? "Download production ZIP"}
                              >
                                <Download className="h-3.5 w-3.5" />
                                ZIP
                              </a>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setArchiveTarget(job)}
                              className={buttonClasses("ghost", "sm")}
                              title={job.isArchived ? "Restore to active queue" : "Archive order"}
                            >
                              {job.isArchived ? (
                                <ArchiveRestore className="h-3.5 w-3.5" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                              <span className="sr-only sm:not-sr-only">
                                {job.isArchived ? "Restore" : "Archive"}
                              </span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              Showing {filtered.length} of {scoped.length}{" "}
              {showArchived ? "archived" : "active"} orders
            </div>
          </>
        )}
      </Card>

      <ConfirmDialog
        open={archiveTarget !== null}
        title={
          archiveTarget
            ? archiveTarget.isArchived
              ? `Restore ${archiveTarget.orderNumber}?`
              : `Archive ${archiveTarget.orderNumber}?`
            : ""
        }
        description={
          archiveTarget?.isArchived
            ? "This returns the order to the active production queue."
            : "Archived orders are moved out of the active queue. You can restore them anytime."
        }
        confirmLabel={archiveTarget?.isArchived ? "Restore order" : "Archive order"}
        tone={archiveTarget?.isArchived ? "primary" : "warning"}
        busy={busyId !== null}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) void patchOrder(archiveTarget, { isArchived: !archiveTarget.isArchived });
        }}
      />
    </>
  );
}

function StagePill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        active
          ? "border-slate-900 bg-slate-900 text-white"
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
      }`}
    >
      {label}
      <span className={`tabular-nums ${active ? "text-slate-300" : "text-slate-400"}`}>{count}</span>
    </button>
  );
}
