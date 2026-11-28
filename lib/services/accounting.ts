/**
 * Xero-Ready Accounting Data Shape & Export Adapter (PRD §05, §14).
 * Structures every order and invoice so it exports cleanly to Xero today
 * and can switch on live Xero API synchronization without schema changes.
 */

export interface XeroLineItem {
  Description: string;
  Quantity: number;
  UnitAmount: number;
  DiscountRate: number;
  AccountCode: string;
  TaxType: string;
  TaxAmount: number;
  LineAmount: number;
}

export interface XeroInvoicePayload {
  Type: "ACCREC";
  Status: "AUTHORISED";
  InvoiceNumber: string;
  Reference: string;
  Date: string;
  DueDate: string;
  CurrencyCode: string;
  LineAmountTypes: "Exclusive";
  Contact: {
    Name: string;
    EmailAddress: string;
  };
  LineItems: XeroLineItem[];
  SubTotal: number;
  TotalTax: number;
  Total: number;
}

export function buildXeroInvoicePayload(input: {
  invoiceNumber: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  currency: string;
  itemDescription: string;
  quantity: number;
  unitPriceExVat: number;
  discountPercent: number;
  subtotalExVat: number;
  vatAmount: number;
  totalIncVat: number;
  issuedAtIso: string;
}): XeroInvoicePayload {
  const dateOnly = input.issuedAtIso.slice(0, 10);

  return {
    Type: "ACCREC",
    Status: "AUTHORISED",
    InvoiceNumber: input.invoiceNumber,
    Reference: input.orderNumber,
    Date: dateOnly,
    DueDate: dateOnly,
    CurrencyCode: input.currency,
    LineAmountTypes: "Exclusive",
    Contact: {
      Name: input.customerName || input.customerEmail,
      EmailAddress: input.customerEmail,
    },
    LineItems: [
      {
        Description: input.itemDescription,
        Quantity: input.quantity,
        UnitAmount: input.unitPriceExVat,
        DiscountRate: input.discountPercent,
        AccountCode: "200", // Standard Xero Sales Revenue account
        TaxType: "OUTPUT2", // Standard 20% VAT on Income
        TaxAmount: input.vatAmount,
        LineAmount: input.subtotalExVat,
      },
    ],
    SubTotal: input.subtotalExVat,
    TotalTax: input.vatAmount,
    Total: input.totalIncVat,
  };
}

/** RFC 4180 field quoting: wrap in quotes and double any embedded quotes. */
function csvField(value: string): string {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

export function invoicesToXeroCsv(payloads: XeroInvoicePayload[]): string {
  const header = [
    "*ContactName",
    "EmailAddress",
    "*InvoiceNumber",
    "Reference",
    "*InvoiceDate",
    "*DueDate",
    "*Description",
    "*Quantity",
    "*UnitAmount",
    "Discount",
    "*AccountCode",
    "*TaxType",
    "TaxAmount",
    "Currency",
  ].join(",");

  const rows = payloads.flatMap((inv) =>
    inv.LineItems.map((line) =>
      [
        csvField(inv.Contact.Name),
        csvField(inv.Contact.EmailAddress),
        csvField(inv.InvoiceNumber),
        csvField(inv.Reference),
        inv.Date,
        inv.DueDate,
        csvField(line.Description),
        line.Quantity,
        line.UnitAmount.toFixed(2),
        line.DiscountRate.toFixed(2),
        line.AccountCode,
        line.TaxType,
        line.TaxAmount.toFixed(2),
        inv.CurrencyCode,
      ].join(","),
    ),
  );

  return [header, ...rows].join("\n");
}
