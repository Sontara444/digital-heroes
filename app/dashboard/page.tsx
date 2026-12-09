import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Factory,
  FileCheck2,
  Images,
  Palette,
  Plus,
  Receipt,
  Sparkles,
  Wallet,
} from "lucide-react";
import { requireCustomerUser } from "@/lib/auth/session";
import {
  getCustomerOrders,
  getCustomerProofs,
  getCustomerSavedDesignCount,
} from "@/lib/services/customer-portal";
import { formatCurrency } from "@/lib/domain/pricing";
import { formatDate } from "@/lib/format";
import { Card, CardHeader, EmptyState, PageHeader, StatCard, TABLE } from "@/components/ui/Panel";
import { PaymentStatusBadge, ProofStatusBadge, StageBadge } from "@/components/ui/StatusBadge";
import { buttonClasses } from "@/components/ui/Button";

export const metadata = { title: "Overview" };

const IN_PROGRESS = new Set(["ORDER", "ARTWORK", "PROOF", "PRODUCTION"]);

export default async function CustomerOverviewPage(props: PageProps<"/dashboard">) {
  const searchParams = await props.searchParams;

  // Older checkout links landed here; order confirmations now live on the Orders page.
  if (typeof searchParams.order === "string") {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) {
      if (typeof value === "string") qs.set(key, value);
    }
    redirect(`/dashboard/orders?${qs.toString()}`);
  }

  const { profile, userId } = await requireCustomerUser();
  const [orders, proofs, savedDesignCount] = await Promise.all([
    getCustomerOrders(userId),
    getCustomerProofs(userId),
    getCustomerSavedDesignCount(userId),
  ]);

  const awaitingReview = proofs.filter((p) => p.status === "pending_review");
  const needsEdits = proofs.filter((p) => p.status === "changes_requested");
  const readyToOrder = proofs.filter((p) => p.status === "approved").length;
  const paidOrders = orders.filter((o) => o.paymentStatus === "paid");
  const unpaidOrdersCount = orders.length - paidOrders.length;
  const inProgress = paidOrders.filter((o) => IN_PROGRESS.has(o.pipelineStage)).length;
  const totalSpent = paidOrders.reduce((sum, o) => sum + o.totalIncVat, 0);
  const firstName = (profile.fullName ?? "").trim().split(/\s+/)[0];
  const justVerified = searchParams.verified === "1";
  const actionItems = [...awaitingReview, ...needsEdits].slice(0, 4);
  const recentOrders = orders.slice(0, 5);

  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        description="Track your print jobs, review proofs and reorder past work."
        actions={
          <>
            <Link href="/designer" className={buttonClasses("secondary", "md")}>
              <Palette className="h-4 w-4" />
              Open designer
            </Link>
            <Link href="/configure" className={buttonClasses("primary", "md")}>
              <Plus className="h-4 w-4" />
              New order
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
          <p>
            Your email address is verified and your account is active. Welcome to Digital
            Heroes!
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Proofs to review"
          value={awaitingReview.length}
          hint={awaitingReview.length > 0 ? "Waiting on your approval" : "You're all caught up"}
          icon={FileCheck2}
          href="/dashboard/proofs"
          emphasis={awaitingReview.length > 0}
        />
        <StatCard
          label="Orders in progress"
          value={inProgress}
          hint={
            unpaidOrdersCount > 0
              ? `${paidOrders.length} paid · ${unpaidOrdersCount} awaiting payment`
              : `${orders.length} order${orders.length === 1 ? "" : "s"} in total`
          }
          icon={Factory}
          href="/dashboard/orders"
        />
        <StatCard
          label="Saved designs"
          value={savedDesignCount}
          hint={`${readyToOrder} approved and ready to order`}
          icon={Palette}
          href="/dashboard/designs"
        />
        <StatCard
          label="Total spent"
          value={formatCurrency(totalSpent)}
          hint="Verified paid orders inc. VAT"
          icon={Wallet}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Recent orders"
            description="Your latest print jobs and where they are in production."
            action={
              orders.length > 0 ? (
                <Link
                  href="/dashboard/orders"
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : undefined
            }
          />
          {recentOrders.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No orders yet"
              description="Once you check out an approved proof, your orders will show up here."
              action={
                <Link href="/configure" className={buttonClasses("primary", "md")}>
                  Start your first order
                </Link>
              }
            />
          ) : (
            <div className={TABLE.wrapper}>
              <table className={TABLE.table}>
                <thead className="bg-slate-50/60">
                  <tr>
                    <th className={TABLE.th}>Order</th>
                    <th className={`${TABLE.th} hidden sm:table-cell`}>Product</th>
                    <th className={TABLE.th}>Status</th>
                    <th className={TABLE.thRight}>Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((o) => (
                    <tr key={o.id} className={TABLE.row}>
                      <td className={TABLE.td}>
                        <span className="font-medium text-slate-900">{o.orderNumber}</span>
                        <span className="block text-xs text-slate-500">
                          {formatDate(o.createdAt)}
                        </span>
                      </td>
                      <td className={`${TABLE.td} hidden sm:table-cell`}>
                        {o.productName}
                        <span className="block text-xs text-slate-500">{o.quantity} units</span>
                      </td>
                      <td className={TABLE.td}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PaymentStatusBadge
                            status={o.paymentStatus}
                            provider={o.paymentProvider}
                          />
                          <StageBadge stage={o.pipelineStage} />
                        </div>
                      </td>
                      <td className={`${TABLE.tdRight} font-medium text-slate-900`}>
                        {formatCurrency(o.totalIncVat)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Needs your attention" />
            {actionItems.length === 0 ? (
              <div className="flex items-center gap-3 px-5 py-6 text-sm text-slate-500">
                <Sparkles className="h-4 w-4 text-emerald-500" />
                Nothing needs your attention right now.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {actionItems.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={
                        p.status === "changes_requested"
                          ? `/designer?designId=${p.savedDesignId}`
                          : "/dashboard/proofs"
                      }
                      className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {p.designTitle}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {p.status === "pending_review"
                            ? `Proof ${p.versionLabel} is ready to review`
                            : `Update the design for ${p.versionLabel}`}
                        </p>
                      </div>
                      <ProofStatusBadge status={p.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Quick links" />
            <ul className="divide-y divide-slate-100 text-sm">
              {[
                { href: "/configure", label: "Get an instant price", icon: Wallet },
                { href: "/designer", label: "Design a new product", icon: Palette },
                { href: "/gallery", label: "Browse recent print work", icon: Images },
              ].map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="flex items-center gap-3 px-5 py-3 text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                  >
                    <link.icon className="h-4 w-4 text-slate-400" />
                    <span className="flex-1">{link.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
