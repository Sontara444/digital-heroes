"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Package,
  Search,
  Settings,
  Users,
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

  // Searchable Job Database filters (PRD §11)
  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [divisionFilter, setDivisionFilter] = useState<string>("ALL");
  const [dateFrom, setDateFrom] = useState("");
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
      if (dateFrom && job.createdAt.slice(0, 10) < dateFrom) return false;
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
  }, [jobs, showArchived, stageFilter, divisionFilter, dateFrom, searchQuery]);

  // Analytics calculations (PRD §11: orders, revenue, product-family throughput)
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
    setBusyMessage("Updating pipeline stage...");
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
    setBusyMessage(isArchived ? "Archiving job..." : "Restoring job...");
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

  async function toggleUserRole(userId: string, nextRole: "customer" | "admin") {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role: nextRole }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: nextRole } : u)),
      );
    }
  }

  async function toggleProductActive(productId: string, isActive: boolean) {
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
  }

  return (
    <div className="space-y-6">
      {/* Top Pipeline Overview Strip */}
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
              className={`rounded-xl border p-3.5 text-left transition ${
                stageFilter === stage
                  ? "border-[#E05A2B] bg-zinc-900"
                  : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-600"
              }`}
            >
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {stage}
              </p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-white">
                {count}
              </p>
            </button>
          );
        })}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "pipeline", label: "Job Pipeline & Files", icon: Package },
              { id: "reports", label: "Reports & Analytics", icon: BarChart3 },
              { id: "users", label: "Users", icon: Users },
              { id: "products", label: "Products & Pricing", icon: Settings },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-[#C84B1F] text-white"
                    : "border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <a
          href="/api/admin/export/xero"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 font-mono text-xs font-semibold text-zinc-200 hover:border-zinc-500"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-[#E05A2B]" />
          Export Xero CSV
        </a>
      </div>

      {busyMessage && (
        <p className="font-mono text-xs text-[#E05A2B]">{busyMessage}</p>
      )}

      {activeTab === "pipeline" && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="grid gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order #, customer, product..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 py-2 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500"
              />
            </div>
            <select
              value={divisionFilter}
              onChange={(e) => setDivisionFilter(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Product Families</option>
              {uniqueDivisions.map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-white"
            />
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                showArchived
                  ? "border-[#E05A2B] bg-[#E05A2B]/15 text-[#E05A2B]"
                  : "border-zinc-700 bg-zinc-950 text-zinc-300"
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              {showArchived ? "Viewing Archive" : "Active Queue"}
            </button>
          </div>

          {filteredJobs.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center text-sm text-zinc-400">
              No matching jobs in {showArchived ? "archive" : "active queue"}.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-white">
                        {job.orderNumber}
                      </span>
                      <Badge tone="accent">{job.divisionName}</Badge>
                      {job.filesUnlocked ? (
                        <Badge tone="success">
                          <CheckCircle2 className="h-3 w-3" />
                          Ready for Production ({job.fileCount} files)
                        </Badge>
                      ) : (
                        <Badge tone="warning">
                          <Lock className="h-3 w-3" />
                          Files Locked (Awaiting Proof)
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-zinc-200">
                      {job.productName} · {job.quantity} units ·{" "}
                      <span className="font-mono font-bold">
                        {formatCurrency(job.totalIncVat)}
                      </span>
                    </p>
                    <p className="font-mono text-xs text-zinc-400">
                      Customer: {job.customerName} ({job.customerEmail}) ·{" "}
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
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs font-semibold text-white"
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
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#C84B1F] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#AD3D16]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download ZIP
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleArchive(job.id, !job.isArchived)}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-500"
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
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <p className="font-mono text-xs uppercase text-zinc-400">Total Orders</p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-white">
                {analytics.totalOrders}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <p className="font-mono text-xs uppercase text-zinc-400">
                Revenue (inc. VAT)
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-emerald-400">
                {formatCurrency(analytics.totalRevenueIncVat)}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <p className="font-mono text-xs uppercase text-zinc-400">
                Net Revenue (ex VAT)
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-white">
                {formatCurrency(analytics.totalRevenueExVat)}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <p className="font-mono text-xs uppercase text-zinc-400">
                Print-Ready Unlocked
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-[#E05A2B]">
                {analytics.unlockedCount} / {analytics.totalOrders}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">
              Product-Family Throughput
            </h3>
            <div className="mt-4 space-y-3">
              {analytics.throughput.map(([division, stats]) => (
                <div
                  key={division}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs"
                >
                  <span className="font-bold text-white">{division}</span>
                  <div className="flex gap-6 text-zinc-300">
                    <span>{stats.orders} orders</span>
                    <span>{stats.units} units</span>
                    <span className="text-emerald-400">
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
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-white">
            Platform Users ({users.length})
          </h3>
          <div className="mt-4 space-y-2.5">
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-white">
                    {u.fullName ?? u.email}
                  </p>
                  <p className="font-mono text-zinc-400">{u.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={u.role === "admin" ? "accent" : "neutral"}>
                    {u.role}
                  </Badge>
                  <select
                    aria-label={`Role for ${u.email}`}
                    value={u.role}
                    onChange={(e) =>
                      toggleUserRole(u.id, e.target.value as "customer" | "admin")
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-xs text-white"
                  >
                    <option value="customer">customer</option>
                    <option value="admin">admin</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "products" && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-white">
            Parameter-Driven Products &amp; Pricing Rules ({products.length})
          </h3>
          <div className="mt-4 space-y-2.5">
            {products.map((prod) => (
              <div
                key={prod.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-xs"
              >
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#E05A2B]">
                    {prod.divisionName}
                  </p>
                  <p className="text-sm font-bold text-white">{prod.name}</p>
                  <p className="font-mono text-zinc-400">
                    Setup: {formatCurrency(prod.baseSetupFee)} · Area Rate: £
                    {prod.ratePerSqCm.toFixed(4)}/cm²
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleProductActive(prod.id, !prod.isActive)}
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold ${
                    prod.isActive
                      ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                      : "border-zinc-700 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {prod.isActive ? "Active" : "Disabled"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
