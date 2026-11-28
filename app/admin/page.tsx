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

export default async function AdminDashboardPage() {
  // Enforce admin role before returning any HTML so non-admins receive HTTP 307 redirect.
  const { profile } = await requireAdminUser();
  const admin = createSupabaseAdminClient();

  const [ordersRes, profilesRes, divisionsRes, productsRes, rulesRes, templatesRes, printJobsRes] =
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
        .from("product_templates")
        .select("id, product_id, name, dpi, bleed_mm"),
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
  const templateCountMap = new Map<string, number>();
  for (const tpl of templatesRes.data ?? []) {
    templateCountMap.set(
      tpl.product_id,
      (templateCountMap.get(tpl.product_id) ?? 0) + 1,
    );
  }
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
      templateCount: templateCountMap.get(p.id) ?? 0,
    };
  });

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 pb-6">
          <div>
            <p className="text-xs font-medium text-[#B85D3B]">Admin Console</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
              Production Pipeline · {profile.fullName ?? profile.email}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-md border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Storefront
            </Link>
            <SignOutButton />
          </div>
        </div>

        <AdminProductionConsole jobs={jobs} users={users} products={products} />
      </div>
    </main>
  );
}
