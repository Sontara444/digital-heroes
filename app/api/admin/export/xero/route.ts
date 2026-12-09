import { NextResponse } from "next/server";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  invoicesToXeroCsv,
  type XeroInvoicePayload,
} from "@/lib/services/accounting";

/**
 * Admin-only Xero Accounting Export Endpoint (PRD §05, §14).
 */
export async function GET() {
  const adminSession = await getAuthorizedApiSession(["admin"]);
  if (!adminSession) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const [invRes, paidRes] = await Promise.all([
    admin
      .from("invoices")
      .select("order_id, xero_data_shape")
      .order("issued_at", { ascending: false }),
    admin.from("payments").select("order_id").eq("status", "paid"),
  ]);

  if (invRes.error) {
    return NextResponse.json({ error: invRes.error.message }, { status: 400 });
  }
  if (paidRes.error) {
    return NextResponse.json({ error: paidRes.error.message }, { status: 400 });
  }

  const paidOrderIds = new Set((paidRes.data ?? []).map((p) => p.order_id));
  const payloads = (invRes.data ?? [])
    .filter((inv) => paidOrderIds.has(inv.order_id))
    .map((inv) => inv.xero_data_shape as XeroInvoicePayload);
  const csv = invoicesToXeroCsv(payloads);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="digital-heroes-xero-invoices.csv"`,
    },
  });
}
