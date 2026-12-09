import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  FileDown,
  FileSpreadsheet,
  PoundSterling,
  Users,
} from "lucide-react";
import { requireAdminUser } from "@/lib/auth/session";
import { getAdminJobs, getAdminUsers } from "@/lib/services/admin-console";
import { formatCurrency } from "@/lib/domain/pricing";
import { formatDate } from "@/lib/format";
import { Card, CardHeader, EmptyState, PageHeader, StatCard, TABLE } from "@/components/ui/Panel";
import { PIPELINE_STAGES, PaymentStatusBadge, STAGE_LABEL, StageBadge } from "@/components/ui/StatusBadge";
import { buttonClasses } from "@/components/ui/Button";

export const metadata = { title: "Overview" };

export default async function AdminOverviewPage(props: PageProps<"/admin">) {
  const [, searchParams] = await Promise.all([requireAdminUser(), props.searchParams]);
  const justVerified = searchParams.verified === "1";
  const [jobs, users] = await Promise.all([getAdminJobs(), getAdminUsers()]);

  const active = jobs.filter((j) => !j.isArchived);
  const paidJobs = jobs.filter((j) => j.paymentStatus === "paid");
  const revenueInc = paidJobs.reduce((s, j) => s + j.totalIncVat, 0);
  const revenueEx = paidJobs.reduce((s, j) => s + j.subtotalExVat, 0);
  const filesReady = jobs.filter((j) => j.filesUnlocked).length;
  const customers = users.filter((u) => u.role === "customer").length;

  const stageCounts = PIPELINE_STAGES.map((stage) => ({
    stage,
    count: active.filter((j) => j.pipelineStage === stage).length,
  }));
  const maxStage = Math.max(1, ...stageCounts.map((s) => s.count));

  const byDivision = new Map<string, { orders: number; units: number; revenue: number }>();
  for (const job of paidJobs) {
    const row = byDivision.get(job.divisionName) ?? { orders: 0, units: 0, revenue: 0 };
    row.orders += 1;
    row.units += job.quantity;
    row.revenue += job.totalIncVat;
    byDivision.set(job.divisionName, row);
  }
  const divisions = Array.from(byDivision.entries()).sort((a, b) => b[1].revenue - a[1].revenue);

  const recent = active.slice(0, 6);

  return (
    <>
      <PageHeader
        title="Overview"
        description="Revenue, pipeline health and division throughput at a glance."
        actions={
          <>
            <a href="/api/admin/export/xero" className={buttonClasses("secondary", "md")}>
              <FileSpreadsheet className="h-4 w-4" />
              Export Xero CSV
            </a>
            <Link href="/admin/orders" className={buttonClasses("dark", "md")}>
              <ClipboardList className="h-4 w-4" />
              Manage orders
            </Link>
          </>
        }
      />

      {justVerified && (
        <div
          role="status"
          className="mb-6 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <p>Your email address is verified and your administrator session is active.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Gross revenue"
          value={formatCurrency(revenueInc)}
          hint={`${paidJobs.length} verified paid orders, inc. VAT`}
          icon={PoundSterling}
          emphasis
        />
        <StatCard
          label="Net revenue"
          value={formatCurrency(revenueEx)}
          hint={`${formatCurrency(revenueInc - revenueEx)} VAT collected`}
          icon={PoundSterling}
        />
        <StatCard
          label="Orders"
          value={jobs.length}
          hint={`${active.length} in the active queue`}
          icon={ClipboardList}
          href="/admin/orders"
        />
        <StatCard
          label="Print files ready"
          value={`${filesReady} / ${jobs.length}`}
          hint={`${customers} registered customer${customers === 1 ? "" : "s"}`}
          icon={FileDown}
          href="/admin/orders"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader title="Production pipeline" description="Active orders by stage" />
          <ul className="space-y-1 p-3">
            {stageCounts.map(({ stage, count }) => (
              <li key={stage}>
                <Link
                  href={`/admin/orders?stage=${stage}`}
                  className="group grid grid-cols-[110px_1fr_32px] items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-slate-50"
                >
                  <span className="truncate text-slate-600 group-hover:text-slate-900">
                    {STAGE_LABEL[stage]}
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className="block h-full rounded-full bg-brand-500"
                      style={{ width: `${(count / maxStage) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-medium text-slate-900 tabular-nums">{count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader title="Throughput by division" description="Lifetime orders, units and revenue" />
          {divisions.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No orders yet" />
          ) : (
            <div className={TABLE.wrapper}>
              <table className={TABLE.table}>
                <thead className="bg-slate-50/60">
                  <tr>
                    <th className={TABLE.th}>Division</th>
                    <th className={TABLE.thRight}>Orders</th>
                    <th className={TABLE.thRight}>Units</th>
                    <th className={TABLE.thRight}>Revenue</th>
                    <th className={`${TABLE.th} hidden w-32 sm:table-cell`}>Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {divisions.map(([name, stats]) => {
                    const share = revenueInc > 0 ? (stats.revenue / revenueInc) * 100 : 0;
                    return (
                      <tr key={name} className={TABLE.row}>
                        <td className={`${TABLE.td} font-medium text-slate-900`}>{name}</td>
                        <td className={TABLE.tdRight}>{stats.orders}</td>
                        <td className={TABLE.tdRight}>{stats.units.toLocaleString("en-GB")}</td>
                        <td className={`${TABLE.tdRight} font-medium text-slate-900`}>
                          {formatCurrency(stats.revenue)}
                        </td>
                        <td className={`${TABLE.td} hidden sm:table-cell`}>
                          <div className="flex items-center gap-2">
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <span
                                className="block h-full rounded-full bg-slate-700"
                                style={{ width: `${share}%` }}
                              />
                            </span>
                            <span className="w-9 text-right text-xs text-slate-500 tabular-nums">
                              {Math.round(share)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Latest orders"
          action={
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {recent.length === 0 ? (
          <EmptyState icon={Users} title="No active orders" description="New orders will appear here." />
        ) : (
          <div className={TABLE.wrapper}>
            <table className={TABLE.table}>
              <thead className="bg-slate-50/60">
                <tr>
                  <th className={TABLE.th}>Order</th>
                  <th className={TABLE.th}>Customer</th>
                  <th className={`${TABLE.th} hidden md:table-cell`}>Product</th>
                  <th className={TABLE.th}>Stage</th>
                  <th className={TABLE.thRight}>Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((j) => (
                  <tr key={j.id} className={TABLE.row}>
                    <td className={TABLE.td}>
                      <span className="font-medium text-slate-900">{j.orderNumber}</span>
                      <span className="block text-xs text-slate-500">{formatDate(j.createdAt)}</span>
                    </td>
                    <td className={`${TABLE.td} max-w-[200px] truncate`}>{j.customerName}</td>
                    <td className={`${TABLE.td} hidden max-w-[240px] truncate md:table-cell`}>
                      {j.productName}
                    </td>
                    <td className={TABLE.td}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PaymentStatusBadge
                          status={j.paymentStatus}
                          provider={j.paymentProvider}
                        />
                        <StageBadge stage={j.pipelineStage} />
                      </div>
                    </td>
                    <td className={`${TABLE.tdRight} font-medium text-slate-900`}>
                      {formatCurrency(j.totalIncVat)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
