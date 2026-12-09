import { cache } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PipelineStage } from "@/types/domain";
import type { OrderPaymentStatus } from "@/components/ui/StatusBadge";

export interface AdminJobRecord {
  id: string;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  divisionName: string;
  productName: string;
  pipelineStage: PipelineStage;
  paymentStatus: OrderPaymentStatus;
  paymentProvider: string | null;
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

export interface AdminConsoleData {
  jobs: AdminJobRecord[];
  users: AdminUserRecord[];
  products: AdminProductRecord[];
}

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** One service-role client per request, shared by the loaders below. */
const getAdminClient = cache((): AdminClient => createSupabaseAdminClient());

/**
 * Orders & files dataset (overview + orders pages).
 * Callers MUST have passed `requireAdminUser()` first. Memoised per request.
 */
export const getAdminJobs = cache(async (): Promise<AdminJobRecord[]> => {
  const admin = getAdminClient();

  const [ordersRes, profilesRes, divisionsRes, productsRes, printJobsRes] = await Promise.all([
    admin
      .from("orders")
      .select(
        "id, order_number, user_id, pipeline_stage, subtotal_ex_vat, total_inc_vat, files_unlocked, is_archived, created_at, order_items(quantity, configuration_snapshot, product_id), payments(status, provider)",
      )
      .order("created_at", { ascending: false }),
    admin.from("profiles").select("id, email, full_name"),
    admin.from("divisions").select("id, name"),
    admin.from("products").select("id, division_id, name"),
    admin.from("print_jobs").select("order_id, output_directory, print_files(id)"),
  ]);

  const userMap = new Map((profilesRes.data ?? []).map((u) => [u.id, u]));
  const divisionMap = new Map((divisionsRes.data ?? []).map((d) => [d.id, d.name]));
  const productMap = new Map((productsRes.data ?? []).map((p) => [p.id, p]));
  const printJobMap = new Map(
    (printJobsRes.data ?? []).map((pj) => [
      pj.order_id,
      {
        outputDirectory: pj.output_directory as string,
        fileCount: Array.isArray(pj.print_files) ? pj.print_files.length : 0,
      },
    ]),
  );

  return (ordersRes.data ?? []).map((o) => {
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
    const payments = Array.isArray(o.payments)
      ? (o.payments as Array<{ status?: string; provider?: string }>)
      : [];
    const paidRow = payments.find((p) => p.status === "paid");
    const activePayment = paidRow ?? payments[0];
    const paymentStatus: OrderPaymentStatus =
      activePayment?.status === "paid" ||
      activePayment?.status === "pending" ||
      activePayment?.status === "failed"
        ? activePayment.status
        : "unknown";

    return {
      id: o.id,
      orderNumber: o.order_number,
      customerEmail: customer?.email ?? "unknown",
      customerName: customer?.full_name ?? customer?.email ?? "Customer",
      divisionName: divName,
      productName: String(snap.productName ?? product?.name ?? "Custom Job"),
      pipelineStage: o.pipeline_stage as PipelineStage,
      paymentStatus,
      paymentProvider: activePayment?.provider ?? null,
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
});

/** User accounts (overview + users pages). Callers MUST have passed `requireAdminUser()`. */
export const getAdminUsers = cache(async (): Promise<AdminUserRecord[]> => {
  const { data } = await getAdminClient()
    .from("profiles")
    .select("id, email, full_name, role, account_status, created_at")
    .order("created_at", { ascending: false });

  return (data ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    role: u.role as AdminUserRecord["role"],
    accountStatus: u.account_status as AdminUserRecord["accountStatus"],
    createdAt: u.created_at,
  }));
});

/** Products & pricing rules (products page). Callers MUST have passed `requireAdminUser()`. */
export const getAdminProducts = cache(async (): Promise<AdminProductRecord[]> => {
  const admin = getAdminClient();
  const [divisionsRes, productsRes, rulesRes, templatesRes] = await Promise.all([
    admin.from("divisions").select("id, name"),
    admin.from("products").select("id, division_id, name, slug, is_active"),
    admin.from("pricing_rules").select("product_id, base_setup_fee, rate_per_sq_cm"),
    admin.from("product_templates").select("product_id"),
  ]);

  const divisionMap = new Map((divisionsRes.data ?? []).map((d) => [d.id, d.name]));
  const ruleMap = new Map((rulesRes.data ?? []).map((r) => [r.product_id, r]));
  const templateCountMap = new Map<string, number>();
  for (const tpl of templatesRes.data ?? []) {
    templateCountMap.set(tpl.product_id, (templateCountMap.get(tpl.product_id) ?? 0) + 1);
  }

  return (productsRes.data ?? []).map((p) => {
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
});

/**
 * Number of open (non-archived, not completed) jobs for the sidebar badge.
 * A head-only count query, so the layout no longer downloads every order.
 */
export const getAdminOpenJobCount = cache(async (): Promise<number> => {
  const { count } = await getAdminClient()
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("is_archived", false)
    .neq("pipeline_stage", "COMPLETED");
  return count ?? 0;
});

/**
 * Loads the full production console dataset with the service-role client.
 * Prefer the narrower loaders above; kept for callers that need everything.
 * Callers MUST have passed `requireAdminUser()` first.
 */
export const getAdminConsoleData = cache(async (): Promise<AdminConsoleData> => {
  const [jobs, users, products] = await Promise.all([
    getAdminJobs(),
    getAdminUsers(),
    getAdminProducts(),
  ]);
  return { jobs, users, products };
});
