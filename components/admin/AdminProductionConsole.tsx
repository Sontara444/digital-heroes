"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  Search,
} from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import type { PipelineStage } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

export interface AdminJobRecord {
  id: string;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  divisionName: string;
  productName: string;
  pipelineStage: PipelineStage;
  filesUnlocked: boolean;
  isArchived: boolean;
  quantity: number;
  totalIncVat: number;
  subtotalExVat: number;
  outputDirectory: string | null;
  fileCount: number;
  createdAt: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string | null;
  role: "customer" | "admin";
  accountStatus: "active" | "suspended" | "pending";
  createdAt: string;
}

export interface AdminProductRecord {
  id: string;
  name: string;
  slug: string;
  divisionName: string;
  isActive: boolean;
  baseSetupFee: number;
  ratePerSqCm: number;
  templateCount: number;
}

interface AdminProductionConsoleProps {
  jobs: AdminJobRecord[];
  users: AdminUserRecord[];
  products: AdminProductRecord[];
}

const PIPELINE_STAGES: PipelineStage[] = [
  "QUOTE",
  "ORDER",
  "ARTWORK",
  "PROOF",
  "PRODUCTION",
  "COMPLETED",
];

type AdminConfirmState =
  | {
      kind: "archive_order";
      job: AdminJobRecord;
      nextArchived: boolean;
    }
  | {
      kind: "toggle_product";
      product: AdminProductRecord;
      nextActive: boolean;
    }
  | {
      kind: "update_user";
      user: AdminUserRecord;
      patch: { role?: "customer" | "admin"; accountStatus?: AdminUserRecord["accountStatus"] };
      title: string;
      description: string;
      tone: "warning" | "danger";
    }
  | null;

const CONTROL_CLASS =
  "rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900 outline-none transition focus:border-[#B85D3B] focus:ring-2 focus:ring-[#B85D3B]/15";

export function AdminProductionConsole({
  jobs: initialJobs,
  users: initialUsers,
  products: initialProducts,
}: AdminProductionConsoleProps) {
  const router = useRouter();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<
    "pipeline" | "reports" | "users" | "products"
  >("pipeline");

  const [jobs, setJobs] = useState(initialJobs);
  const [users, setUsers] = useState(initialUsers);
  const [products, setProducts] = useState(initialProducts);
  const [pricingDrafts, setPricingDrafts] = useState<
    Record<string, { setup: string; rate: string }>
  >(() =>
    Object.fromEntries(
      initialProducts.map((p) => [
        p.id,
        { setup: String(p.baseSetupFee), rate: String(p.ratePerSqCm) },
      ]),
    ),
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [divisionFilter, setDivisionFilter] = useState<string>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<AdminConfirmState>(null);

  const uniqueDivisions = useMemo(
    () => Array.from(new Set(jobs.map((j) => j.divisionName))).sort(),
    [jobs],
  );

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (job.isArchived !== showArchived) return false;
      if (stageFilter !== "ALL" && job.pipelineStage !== stageFilter) return false;
      if (divisionFilter !== "ALL" && job.divisionName !== divisionFilter) {
        return false;
      }
      const createdDate = job.createdAt.slice(0, 10);
      if (dateFrom && createdDate < dateFrom) return false;
      if (dateTo && createdDate > dateTo) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          job.orderNumber.toLowerCase().includes(q) ||
          job.customerEmail.toLowerCase().includes(q) ||
          job.customerName.toLowerCase().includes(q) ||
          job.productName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [jobs, showArchived, stageFilter, divisionFilter, dateFrom, dateTo, searchQuery]);

  const analytics = useMemo(() => {
    const totalOrders = jobs.length;
    const totalRevenueIncVat = jobs.reduce((acc, j) => acc + j.totalIncVat, 0);
    const totalRevenueExVat = jobs.reduce((acc, j) => acc + j.subtotalExVat, 0);
    const unlockedCount = jobs.filter((j) => j.filesUnlocked).length;

    const byDivision = new Map<
      string,
      { orders: number; units: number; revenueIncVat: number }
    >();
    for (const job of jobs) {
      const curr = byDivision.get(job.divisionName) ?? {
        orders: 0,
        units: 0,
        revenueIncVat: 0,
      };
      curr.orders += 1;
      curr.units += job.quantity;
      curr.revenueIncVat += job.totalIncVat;
      byDivision.set(job.divisionName, curr);
    }

    return {
      totalOrders,
      totalRevenueIncVat,
      totalRevenueExVat,
      unlockedCount,
      throughput: Array.from(byDivision.entries()),
    };
  }, [jobs]);

  async function updateJobStage(job: AdminJobRecord, pipelineStage: PipelineStage) {
    setBusyOrderId(job.id);
    try {
      const res = await fetch(`/api/admin/orders/${job.id}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineStage }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("Stage update failed", data.error ?? "Could not update stage.");
        return;
      }
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, pipelineStage } : j)),
      );
      toast.success(
        `Order ${job.orderNumber} updated`,
        `Pipeline moved to ${pipelineStage}.`,
      );
      router.refresh();
    } catch {
      toast.error("Network error", "Could not update order pipeline.");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function toggleArchive(job: AdminJobRecord, isArchived: boolean) {
    setBusyOrderId(job.id);
    try {
      const res = await fetch(`/api/admin/orders/${job.id}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("Action failed", data.error ?? "Could not update archive status.");
        return;
      }
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, isArchived } : j)),
      );
      setConfirmState(null);
      toast.success(
        isArchived
          ? `Order ${job.orderNumber} archived`
          : `Order ${job.orderNumber} restored`,
      );
    } catch {
      toast.error("Network error", "Could not update archive state.");
    } finally {
      setBusyOrderId(null);
    }
  }

  async function updateUser(
    user: AdminUserRecord,
    patch: { role?: "customer" | "admin"; accountStatus?: AdminUserRecord["accountStatus"] },
  ) {
    setBusyUserId(user.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, ...patch }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("User update failed", data.error ?? "Could not update user.");
        return;
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, ...patch } : u)),
      );
      setConfirmState(null);
      toast.success("User updated", `${user.email} permissions updated.`);
    } catch {
      toast.error("Network error", "Could not update user right now.");
    } finally {
      setBusyUserId(null);
    }
  }

  function requestUserPatch(
    user: AdminUserRecord,
    patch: { role?: "customer" | "admin"; accountStatus?: AdminUserRecord["accountStatus"] },
  ) {
    if (patch.role === "admin" && user.role !== "admin") {
      setConfirmState({
        kind: "update_user",
        user,
        patch,
        title: `Grant Admin Access to ${user.email}?`,
        description:
          "Administrators can view all orders, download production files, and manage user accounts.",
        tone: "warning",
      });
      return;
    }

    if (patch.accountStatus === "suspended" && user.accountStatus !== "suspended") {
      setConfirmState({
        kind: "update_user",
        user,
        patch,
        title: `Suspend ${user.email}?`,
        description:
          "Suspended users cannot place orders or access active account tools until reactivated.",
        tone: "danger",
      });
      return;
    }

    void updateUser(user, patch);
  }

  async function toggleProductActive(product: AdminProductRecord, isActive: boolean) {
    setBusyProductId(product.id);
    try {
      const res = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id, isActive }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("Product update failed", data.error ?? "Could not update product.");
        return;
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, isActive } : p)),
      );
      setConfirmState(null);
      toast.success(
        isActive ? `${product.name} enabled` : `${product.name} disabled`,
        isActive
          ? "Product is now visible in the storefront."
          : "Product is hidden from new customer configurations.",
      );
    } catch {
      toast.error("Network error", "Could not update product visibility.");
    } finally {
      setBusyProductId(null);
    }
  }

  async function saveProductPricing(product: AdminProductRecord) {
    const draft = pricingDrafts[product.id];
    if (!draft) return;
    const baseSetupFee = Number(draft.setup);
    const ratePerSqCm = Number(draft.rate);
    if (!Number.isFinite(baseSetupFee) || !Number.isFinite(ratePerSqCm) || ratePerSqCm <= 0) {
      toast.warning(
        "Invalid pricing values",
        "Setup fee must be >= 0 and area rate must be > 0.",
      );
      return;
    }

    setBusyProductId(product.id);
    try {
      const res = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id, baseSetupFee, ratePerSqCm }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        toast.error("Pricing update failed", data.error ?? "Could not save rule.");
        return;
      }
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, baseSetupFee, ratePerSqCm } : p,
        ),
      );
      toast.success("Pricing rule updated", `${product.name} pricing saved.`);
    } catch {
      toast.error("Failed to update pricing rule.");
    } finally {
      setBusyProductId(null);
    }
  }

  const isDialogBusy = Boolean(busyOrderId || busyUserId || busyProductId);

  return (
    <div className="space-y-6">
      {/* Stage Counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {PIPELINE_STAGES.map((stage) => {
          const count = jobs.filter(
            (j) => !j.isArchived && j.pipelineStage === stage,
          ).length;
          return (
            <button
              key={stage}
              type="button"
              onClick={() => {
                setActiveTab("pipeline");
                setShowArchived(false);
                setStageFilter(stageFilter === stage ? "ALL" : stage);
              }}
              className={`rounded-lg border p-3.5 text-left transition-all duration-150 ${
                stageFilter === stage
                  ? "border-[#B85D3B] bg-orange-50/40 ring-1 ring-[#B85D3B]/30"
                  : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50"
              }`}
            >
              <p className="text-xs font-medium text-gray-500">{stage}</p>
              <p className="mt-1 text-2xl font-semibold text-gray-900 tabular-nums">
                {count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "pipeline", label: "Jobs & Files" },
              { id: "reports", label: "Reports" },
              { id: "users", label: "Users" },
              { id: "products", label: "Products & Pricing" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md px-3.5 py-2 text-xs font-medium transition-all duration-150 ${
                activeTab === tab.id
                  ? "bg-gray-900 text-white shadow-xs"
                  : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <a
          href="/api/admin/export/xero"
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 shadow-xs transition-colors hover:bg-gray-50"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Export Xero CSV
        </a>
      </div>

      {activeTab === "pipeline" && (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order #, customer, product..."
                className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-xs text-gray-900 outline-none transition focus:border-[#B85D3B] focus:ring-2 focus:ring-[#B85D3B]/15"
              />
            </div>
            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className={CONTROL_CLASS}
            >
              <option value="ALL">All Divisions</option>
              {uniqueDivisions.map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Filter from date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={CONTROL_CLASS}
            />
            <input
              type="date"
              aria-label="Filter to date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={CONTROL_CLASS}
            />
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                showArchived
                  ? "border-[#B85D3B] bg-orange-50 text-[#9E4E30]"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              {showArchived ? "Archive" : "Active Queue"}
            </button>
          </div>

          {filteredJobs.length === 0 ? (
            <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              No matching jobs found.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredJobs.map((job) => {
                const isBusy = busyOrderId === job.id;
                return (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-gray-200 bg-white p-5 transition-colors hover:border-gray-300"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-gray-900">
                          {job.orderNumber}
                        </span>
                        <Badge tone="accent">{job.divisionName}</Badge>
                        {job.filesUnlocked ? (
                          <Badge tone="success">
                            <CheckCircle2 className="h-3 w-3" />
                            Ready ({job.fileCount} files)
                          </Badge>
                        ) : (
                          <Badge tone="warning">
                            <Lock className="h-3 w-3" />
                            Locked (Awaiting Proof)
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-gray-800">
                        {job.productName} · {job.quantity} units ·{" "}
                        <span className="font-semibold">
                          {formatCurrency(job.totalIncVat)}
                        </span>
                      </p>
                      <p className="truncate text-xs text-gray-500">
                        {job.customerName} ({job.customerEmail}) ·{" "}
                        {job.createdAt.slice(0, 10)}
                        {job.outputDirectory ? ` · ${job.outputDirectory}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Stage for ${job.orderNumber}`}
                        value={job.pipelineStage}
                        disabled={isBusy}
                        onChange={(e) =>
                          void updateJobStage(job, e.target.value as PipelineStage)
                        }
                        className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900 outline-none transition focus:border-[#B85D3B] disabled:opacity-50"
                      >
                        {PIPELINE_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>

                      {job.filesUnlocked && (
                        <a
                          href={`/api/admin/orders/${job.id}/download`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#B85D3B] px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#9E4E30]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download ZIP
                        </a>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setConfirmState({
                            kind: "archive_order",
                            job,
                            nextArchived: !job.isArchived,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                      >
                        {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {job.isArchived ? "Restore" : "Archive"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "reports" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Total Orders</p>
              <p className="mt-2 text-2xl font-semibold text-gray-900 tabular-nums">
                {analytics.totalOrders}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Revenue (inc. VAT)</p>
              <p className="mt-2 text-2xl font-semibold text-gray-900 tabular-nums">
                {formatCurrency(analytics.totalRevenueIncVat)}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Net Revenue (ex VAT)</p>
              <p className="mt-2 text-2xl font-semibold text-gray-900 tabular-nums">
                {formatCurrency(analytics.totalRevenueExVat)}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Files Unlocked</p>
              <p className="mt-2 text-2xl font-semibold text-[#B85D3B] tabular-nums">
                {analytics.unlockedCount} / {analytics.totalOrders}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-gray-900">
              Throughput by Division
            </h3>
            <div className="mt-4 space-y-2">
              {analytics.throughput.map(([division, stats]) => (
                <div
                  key={division}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-200 bg-gray-50 p-3 text-xs"
                >
                  <span className="font-semibold text-gray-900">{division}</span>
                  <div className="flex flex-wrap gap-6 text-gray-600">
                    <span>{stats.orders} orders</span>
                    <span>{stats.units} units</span>
                    <span className="font-semibold text-gray-900">
                      {formatCurrency(stats.revenueIncVat)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "users" && (
        <div className="rounded-lg border border-gray-200 bg-white p-6">
          <h3 className="text-sm font-semibold text-gray-900">
            Users ({users.length})
          </h3>
          <div className="mt-4 space-y-2">
            {users.map((u) => {
              const isBusy = busyUserId === u.id;
              return (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-gray-200 bg-gray-50 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900">
                      {u.fullName ?? u.email}
                    </p>
                    <p className="truncate text-gray-500">{u.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-gray-500" />}
                    <Badge tone={u.role === "admin" ? "accent" : "neutral"}>
                      {u.role}
                    </Badge>
                    <select
                      aria-label={`Role for ${u.email}`}
                      value={u.role}
                      disabled={isBusy}
                      onChange={(e) =>
                        requestUserPatch(u, {
                          role: e.target.value as "customer" | "admin",
                        })
                      }
                      className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none transition focus:border-[#B85D3B] disabled:opacity-50"
                    >
                      <option value="customer">customer</option>
                      <option value="admin">admin</option>
                    </select>
                    <select
                      aria-label={`Account status for ${u.email}`}
                      value={u.accountStatus}
                      disabled={isBusy}
                      onChange={(e) =>
                        requestUserPatch(u, {
                          accountStatus: e.target
                            .value as AdminUserRecord["accountStatus"],
                        })
                      }
                      className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none transition focus:border-[#B85D3B] disabled:opacity-50"
                    >
                      <option value="active">active</option>
                      <option value="suspended">suspended</option>
                      <option value="pending">pending</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === "products" && (
        <div className="rounded-lg border border-gray-200 bg-white p-6">
          <h3 className="text-sm font-semibold text-gray-900">
            Products, Templates &amp; Pricing ({products.length})
          </h3>
          <div className="mt-4 space-y-3">
            {products.map((prod) => {
              const draft = pricingDrafts[prod.id] ?? {
                setup: String(prod.baseSetupFee),
                rate: String(prod.ratePerSqCm),
              };
              const isBusy = busyProductId === prod.id;
              return (
                <div
                  key={prod.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-gray-200 bg-gray-50 p-4 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#B85D3B]">{prod.divisionName}</p>
                    <p className="text-sm font-semibold text-gray-900">{prod.name}</p>
                    <p className="text-gray-500">
                      {prod.templateCount} template(s) configured
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-gray-600">
                      <span>Setup £</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={draft.setup}
                        onChange={(e) =>
                          setPricingDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, setup: e.target.value },
                          }))
                        }
                        className="w-20 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none focus:border-[#B85D3B]"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-gray-600">
                      <span>Rate/cm² £</span>
                      <input
                        type="number"
                        step="0.0005"
                        min="0.0001"
                        value={draft.rate}
                        onChange={(e) =>
                          setPricingDrafts((prev) => ({
                            ...prev,
                            [prod.id]: { ...draft, rate: e.target.value },
                          }))
                        }
                        className="w-24 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none focus:border-[#B85D3B]"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void saveProductPricing(prod)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-gray-800 disabled:opacity-50"
                    >
                      {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      Save Rule
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setConfirmState({
                          kind: "toggle_product",
                          product: prod,
                          nextActive: !prod.isActive,
                        })
                      }
                      className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                        prod.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {prod.isActive ? "Active" : "Disabled"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmState?.kind === "archive_order"}
        title={
          confirmState?.kind === "archive_order"
            ? confirmState.nextArchived
              ? `Archive Order ${confirmState.job.orderNumber}?`
              : `Restore Order ${confirmState.job.orderNumber}?`
            : ""
        }
        description={
          confirmState?.kind === "archive_order"
            ? confirmState.nextArchived
              ? "Archived orders are moved out of the active queue. You can restore them anytime."
              : "This returns the order to the active production queue."
            : ""
        }
        confirmLabel={
          confirmState?.kind === "archive_order" && confirmState.nextArchived
            ? "Archive Order"
            : "Restore Order"
        }
        tone={
          confirmState?.kind === "archive_order" && confirmState.nextArchived
            ? "warning"
            : "primary"
        }
        busy={isDialogBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (confirmState?.kind === "archive_order") {
            void toggleArchive(confirmState.job, confirmState.nextArchived);
          }
        }}
      />

      <ConfirmDialog
        open={confirmState?.kind === "toggle_product"}
        title={
          confirmState?.kind === "toggle_product"
            ? confirmState.nextActive
              ? `Enable ${confirmState.product.name}?`
              : `Disable ${confirmState.product.name}?`
            : ""
        }
        description={
          confirmState?.kind === "toggle_product"
            ? confirmState.nextActive
              ? "Customers will be able to configure and order this product again."
              : "Customers will no longer see this product for new configurations."
            : ""
        }
        confirmLabel={
          confirmState?.kind === "toggle_product" && confirmState.nextActive
            ? "Enable Product"
            : "Disable Product"
        }
        tone={
          confirmState?.kind === "toggle_product" && confirmState.nextActive
            ? "success"
            : "warning"
        }
        busy={isDialogBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (confirmState?.kind === "toggle_product") {
            void toggleProductActive(confirmState.product, confirmState.nextActive);
          }
        }}
      />

      <ConfirmDialog
        open={confirmState?.kind === "update_user"}
        title={confirmState?.kind === "update_user" ? confirmState.title : ""}
        description={
          confirmState?.kind === "update_user" ? confirmState.description : ""
        }
        confirmLabel="Confirm Change"
        tone={confirmState?.kind === "update_user" ? confirmState.tone : "warning"}
        busy={isDialogBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          if (confirmState?.kind === "update_user") {
            void updateUser(confirmState.user, confirmState.patch);
          }
        }}
      />
    </div>
  );
}
