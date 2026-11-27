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
  const { data: invoices, error } = await admin
    .from("invoices")
    .select("xero_data_shape")
    .order("issued_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const payloads = (invoices ?? []).map(
    (inv) => inv.xero_data_shape as XeroInvoicePayload,
  );
  const csv = invoicesToXeroCsv(payloads);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="digital-heroes-xero-invoices.csv"`,
    },
  });
}
