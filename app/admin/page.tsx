import { Suspense } from "react";
import Link from "next/link";
import { requireAdminUser } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SignOutButton } from "@/components/auth/SignOutButton";
import {
  AdminProductionConsole,
  type AdminJobRecord,
  type AdminProductRecord,
  type AdminUserRecord,
} from "@/components/admin/AdminProductionConsole";
import type { PipelineStage } from "@/types/domain";

async function AdminDashboardContent() {
  const { profile } = await requireAdminUser();
  const admin = createSupabaseAdminClient();

  const [ordersRes, profilesRes, divisionsRes, productsRes, rulesRes, printJobsRes] =
    await Promise.all([
      admin
        .from("orders")
        .select(
          "id, order_number, user_id, pipeline_stage, subtotal_ex_vat, total_inc_vat, files_unlocked, is_archived, created_at, order_items(quantity, configuration_snapshot, product_id)",
        )
        .order("created_at", { ascending: false }),
      admin
        .from("profiles")
        .select("id, email, full_name, role, account_status, created_at")
        .order("created_at", { ascending: false }),
      admin.from("divisions").select("id, name"),
      admin.from("products").select("id, division_id, name, slug, is_active"),
      admin
        .from("pricing_rules")
        .select("product_id, base_setup_fee, rate_per_sq_cm"),
      admin
        .from("print_jobs")
        .select("order_id, output_directory, print_files(id)"),
    ]);

  const userMap = new Map(
    (profilesRes.data ?? []).map((u) => [u.id, u]),
  );
  const divisionMap = new Map(
    (divisionsRes.data ?? []).map((d) => [d.id, d.name]),
  );
  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, p]),
  );
  const ruleMap = new Map(
    (rulesRes.data ?? []).map((r) => [r.product_id, r]),
  );
  const printJobMap = new Map(
    (printJobsRes.data ?? []).map((pj) => [
      pj.order_id,
      {
        outputDirectory: pj.output_directory as string,
        fileCount: Array.isArray(pj.print_files) ? pj.print_files.length : 0,
      },
    ]),
  );

  const jobs: AdminJobRecord[] = (ordersRes.data ?? []).map((o) => {
    const customer = userMap.get(o.user_id);
    const items = Array.isArray(o.order_items) ? o.order_items : [];
    const first = items[0] as
      | {
          quantity?: number;
          configuration_snapshot?: Record<string, unknown>;
          product_id?: string;
        }
      | undefined;
    const snap = first?.configuration_snapshot ?? {};
    const product = first?.product_id ? productMap.get(first.product_id) : undefined;
    const divName =
      String(snap.divisionName ?? "") ||
      (product ? divisionMap.get(product.division_id) : undefined) ||
      "Print Division";
    const pj = printJobMap.get(o.id);

    return {
      id: o.id,
      orderNumber: o.order_number,
      customerEmail: customer?.email ?? "unknown",
      customerName: customer?.full_name ?? customer?.email ?? "Customer",
      divisionName: divName,
      productName: String(snap.productName ?? product?.name ?? "Custom Job"),
      pipelineStage: o.pipeline_stage as PipelineStage,
      filesUnlocked: Boolean(o.files_unlocked),
      isArchived: Boolean(o.is_archived),
      quantity: Number(first?.quantity ?? snap.quantity ?? 1),
      totalIncVat: Number(o.total_inc_vat),
      subtotalExVat: Number(o.subtotal_ex_vat),
      outputDirectory: pj?.outputDirectory ?? null,
      fileCount: pj?.fileCount ?? 0,
      createdAt: o.created_at,
    };
  });

  const users: AdminUserRecord[] = (profilesRes.data ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    role: u.role as "customer" | "admin",
    accountStatus: u.account_status as AdminUserRecord["accountStatus"],
    createdAt: u.created_at,
  }));

  const products: AdminProductRecord[] = (productsRes.data ?? []).map((p) => {
    const rule = ruleMap.get(p.id);
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      divisionName: divisionMap.get(p.division_id) ?? "Division",
      isActive: p.is_active,
      baseSetupFee: Number(rule?.base_setup_fee ?? 0),
      ratePerSqCm: Number(rule?.rate_per_sq_cm ?? 0),
    };
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#E05A2B]">
            Internal Production Dashboard
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Print Floor Console · {profile.fullName ?? profile.email}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-200 transition hover:border-zinc-500"
          >
            Storefront
          </Link>
          <SignOutButton className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-200 transition hover:border-zinc-500 disabled:opacity-60" />
        </div>
      </div>

      <AdminProductionConsole jobs={jobs} users={users} products={products} />
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <Suspense
        fallback={
          <div className="mx-auto max-w-7xl px-4 py-12">
            <div className="h-64 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900" />
          </div>
        }
      >
        <AdminDashboardContent />
      </Suspense>
    </main>
  );
}
