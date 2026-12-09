import { NextResponse } from "next/server";
import { getAuthorizedApiSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { XeroInvoicePayload } from "@/lib/services/accounting";

/**
 * Downloadable Customer Invoice / Receipt & Xero-Ready JSON (PRD §05, §10).
 * Strictly verifies caller is active/verified and owns the order or is an admin.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const session = await getAuthorizedApiSession(["customer", "admin"]);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orderId } = await context.params;
  const format = new URL(request.url).searchParams.get("format");

  const admin = createSupabaseAdminClient();
  const { data: order, error: orderErr } = await admin
    .from("orders")
    .select(
      "id, order_number, user_id, subtotal_ex_vat, discount_total, vat_total, total_inc_vat, currency, shipping_address, created_at",
    )
    .eq("id", orderId)
    .single();

  if (orderErr || !order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (order.user_id !== session.userId && session.profile.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [{ data: invoice }, { data: paymentRows }] = await Promise.all([
    admin
      .from("invoices")
      .select("invoice_number, xero_data_shape, issued_at")
      .eq("order_id", order.id)
      .single(),
    admin
      .from("payments")
      .select("status")
      .eq("order_id", order.id),
  ]);

  const isPaid = (paymentRows ?? []).some((p) => p.status === "paid");
  if (!isPaid) {
    return NextResponse.json(
      {
        error:
          "Payment required: VAT invoice & receipt is only available after payment is confirmed.",
      },
      { status: 402 },
    );
  }

  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  if (format === "xero") {
    return NextResponse.json(invoice.xero_data_shape);
  }

  const xero = invoice.xero_data_shape as XeroInvoicePayload;
  const linesHtml = (xero.LineItems ?? [])
    .map(
      (line) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e4e4e7;">${line.Description}</td>
        <td style="padding:10px;border-bottom:1px solid #e4e4e7;text-align:right;">${line.Quantity}</td>
        <td style="padding:10px;border-bottom:1px solid #e4e4e7;text-align:right;">£${Number(line.UnitAmount).toFixed(2)}</td>
        <td style="padding:10px;border-bottom:1px solid #e4e4e7;text-align:right;">${Number(line.DiscountRate).toFixed(0)}%</td>
        <td style="padding:10px;border-bottom:1px solid #e4e4e7;text-align:right;">£${Number(line.LineAmount).toFixed(2)}</td>
      </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${invoice.invoice_number} — Digital Heroes Receipt</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f4f2ed;color:#18181b;padding:32px;">
  <div style="max-width:760px;margin:0 auto;background:#fff;border:1px solid #dcd7cc;border-radius:12px;padding:32px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #18181b;padding-bottom:16px;">
      <div>
        <div style="font-family:monospace;font-size:12px;color:#c84b1f;font-weight:700;">DIGITAL HEROES PRINT PLATFORM</div>
        <h1 style="margin:6px 0 0;font-size:24px;">Tax Invoice &amp; Receipt</h1>
      </div>
      <div style="text-align:right;font-family:monospace;font-size:12px;">
        <div><strong>Invoice:</strong> ${invoice.invoice_number}</div>
        <div><strong>Order:</strong> ${order.order_number}</div>
        <div><strong>Date:</strong> ${String(invoice.issued_at).slice(0, 10)}</div>
      </div>
    </div>

    <div style="margin:20px 0;font-size:14px;">
      <strong>Billed To:</strong> ${xero.Contact?.Name ?? ""} (${xero.Contact?.EmailAddress ?? ""})
    </div>

    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead>
        <tr style="background:#f4f2ed;text-align:left;font-family:monospace;font-size:11px;text-transform:uppercase;">
          <th style="padding:10px;">Description</th>
          <th style="padding:10px;text-align:right;">Qty</th>
          <th style="padding:10px;text-align:right;">Unit</th>
          <th style="padding:10px;text-align:right;">Discount</th>
          <th style="padding:10px;text-align:right;">Ex VAT</th>
        </tr>
      </thead>
      <tbody>${linesHtml}</tbody>
    </table>

    <div style="margin-top:20px;margin-left:auto;max-width:280px;font-family:monospace;font-size:13px;">
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Subtotal (ex VAT)</span><strong>£${Number(order.subtotal_ex_vat).toFixed(2)}</strong></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Volume Savings</span><strong>-£${Number(order.discount_total).toFixed(2)}</strong></div>
      <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>VAT (20%)</span><strong>£${Number(order.vat_total).toFixed(2)}</strong></div>
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:2px solid #18181b;font-size:16px;"><span>Total Paid</span><strong>£${Number(order.total_inc_vat).toFixed(2)}</strong></div>
    </div>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `inline; filename="${invoice.invoice_number}.html"`,
    },
  });
}
