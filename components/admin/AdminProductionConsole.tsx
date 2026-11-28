"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Search,
} from "lucide-react";
import { formatCurrency } from "@/lib/domain/pricing";
import type { PipelineStage } from "@/types/domain";
import { Badge } from "@/components/ui/Badge";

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

export function AdminProductionConsole({
  jobs: initialJobs,
  users: initialUsers,
  products: initialProducts,
}: AdminProductionConsoleProps) {
  const router = useRouter();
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
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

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

  async function updateJobStage(orderId: string, pipelineStage: PipelineStage) {
    setBusyMessage("Updating status...");
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineStage }),
      });
      if (res.ok) {
        setJobs((prev) =>
          prev.map((j) => (j.id === orderId ? { ...j, pipelineStage } : j)),
        );
        router.refresh();
      }
    } finally {
      setBusyMessage(null);
    }
  }

  async function toggleArchive(orderId: string, isArchived: boolean) {
    setBusyMessage(isArchived ? "Archiving..." : "Restoring...");
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived }),
      });
      if (res.ok) {
        setJobs((prev) =>
          prev.map((j) => (j.id === orderId ? { ...j, isArchived } : j)),
        );
      }
    } finally {
      setBusyMessage(null);
    }
  }

  async function updateUser(
    userId: string,
    patch: { role?: "customer" | "admin"; accountStatus?: AdminUserRecord["accountStatus"] },
  ) {
    setBusyMessage("Updating user...");
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...patch }),
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
        );
      }
    } finally {
      setBusyMessage(null);
    }
  }

  async function toggleProductActive(productId: string, isActive: boolean) {
    setBusyMessage("Updating product...");
    try {
      const res = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, isActive }),
      });
      if (res.ok) {
        setProducts((prev) =>
          prev.map((p) => (p.id === productId ? { ...p, isActive } : p)),
        );
      }
    } finally {
      setBusyMessage(null);
    }
  }

  async function saveProductPricing(productId: string) {
    const draft = pricingDrafts[productId];
    if (!draft) return;
    const baseSetupFee = Number(draft.setup);
    const ratePerSqCm = Number(draft.rate);
    if (!Number.isFinite(baseSetupFee) || !Number.isFinite(ratePerSqCm) || ratePerSqCm <= 0) {
      setBusyMessage("Setup fee must be >= 0 and area rate > 0.");
      return;
    }

    setBusyMessage("Saving pricing rule...");
    try {
      const res = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, baseSetupFee, ratePerSqCm }),
      });
      if (res.ok) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === productId ? { ...p, baseSetupFee, ratePerSqCm } : p,
          ),
        );
        setBusyMessage("Pricing rule updated.");
      }
    } catch {
      setBusyMessage("Failed to update pricing rule.");
    }
  }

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
              className={`rounded-lg border p-3.5 text-left transition-colors ${
                stageFilter === stage
                  ? "border-[#B85D3B] bg-orange-50/40"
                  : "border-gray-200 bg-white hover:bg-gray-50"
              }`}
            >
              <p className="text-xs font-medium text-gray-500">{stage}</p>
              <p className="mt-1 text-2xl font-semibold text-gray-900">{count}</p>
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
              className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? "bg-gray-900 text-white"
                  : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <a
          href="/api/admin/export/xero"
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Export Xero CSV
        </a>
      </div>

      {busyMessage && <p className="text-xs text-[#B85D3B]">{busyMessage}</p>}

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
                className="w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-3 text-xs text-gray-900"
              />
            </div>
            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900"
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
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900"
            />
            <input
              type="date"
              aria-label="Filter to date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-900"
            />
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium ${
                showArchived
                  ? "border-[#B85D3B] bg-orange-50 text-[#9E4E30]"
                  : "border-gray-300 bg-white text-gray-700"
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
              {filteredJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-gray-200 bg-white p-5"
                >
                  <div className="space-y-1">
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
                    <p className="text-xs text-gray-500">
                      {job.customerName} ({job.customerEmail}) ·{" "}
                      {job.createdAt.slice(0, 10)}
                      {job.outputDirectory ? ` · ${job.outputDirectory}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Stage for ${job.orderNumber}`}
                      value={job.pipelineStage}
                      onChange={(e) =>
                        updateJobStage(job.id, e.target.value as PipelineStage)
                      }
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-900"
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
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#B85D3B] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#9E4E30]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download ZIP
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleArchive(job.id, !job.isArchived)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      {job.isArchived ? "Restore" : "Archive"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "reports" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Total Orders</p>
              <p className="mt-2 text-2xl font-semibold text-gray-900">
                {analytics.totalOrders}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Revenue (inc. VAT)</p>
              <p className="mt-2 text-2xl font-semibold text-gray-900">
                {formatCurrency(analytics.totalRevenueIncVat)}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Net Revenue (ex VAT)</p>
              <p className="mt-2 text-2xl font-semibold text-gray-900">
                {formatCurrency(analytics.totalRevenueExVat)}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-5">
              <p className="text-xs font-medium text-gray-500">Files Unlocked</p>
              <p className="mt-2 text-2xl font-semibold text-[#B85D3B]">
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
                  <div className="flex gap-6 text-gray-600">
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
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-gray-200 bg-gray-50 p-3 text-xs"
              >
                <div>
                  <p className="font-medium text-gray-900">
                    {u.fullName ?? u.email}
                  </p>
                  <p className="text-gray-500">{u.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={u.role === "admin" ? "accent" : "neutral"}>
                    {u.role}
                  </Badge>
                  <select
                    aria-label={`Role for ${u.email}`}
                    value={u.role}
                    onChange={(e) =>
                      updateUser(u.id, {
                        role: e.target.value as "customer" | "admin",
                      })
                    }
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900"
                  >
                    <option value="customer">customer</option>
                    <option value="admin">admin</option>
                  </select>
                  <select
                    aria-label={`Account status for ${u.email}`}
                    value={u.accountStatus}
                    onChange={(e) =>
                      updateUser(u.id, {
                        accountStatus: e.target
                          .value as AdminUserRecord["accountStatus"],
                      })
                    }
                    className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900"
                  >
                    <option value="active">active</option>
                    <option value="suspended">suspended</option>
                    <option value="pending">pending</option>
                  </select>
                </div>
              </div>
            ))}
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
                        className="w-20 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900"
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
                        className="w-24 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-900"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => saveProductPricing(prod.id)}
                      className="rounded-md bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800"
                    >
                      Save Rule
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleProductActive(prod.id, !prod.isActive)}
                      className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                        prod.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-gray-300 bg-white text-gray-600"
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
    </div>
  );
}
