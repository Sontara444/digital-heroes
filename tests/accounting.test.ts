import { describe, expect, it } from "vitest";
import { buildXeroInvoicePayload, invoicesToXeroCsv } from "../lib/services/accounting";

const BASE = {
  invoiceNumber: "INV-1",
  orderNumber: "DH-1",
  customerName: "Alex Morgan",
  customerEmail: "alex@example.com",
  currency: "GBP",
  itemDescription: "Race bibs",
  quantity: 100,
  unitPriceExVat: 1.2,
  discountPercent: 12,
  subtotalExVat: 120,
  vatAmount: 24,
  totalIncVat: 144,
  issuedAtIso: "2026-11-27T23:59:00Z",
};

describe("buildXeroInvoicePayload", () => {
  it("maps order data onto a Xero ACCREC invoice", () => {
    const p = buildXeroInvoicePayload(BASE);
    expect(p).toMatchObject({
      Type: "ACCREC",
      Status: "AUTHORISED",
      InvoiceNumber: "INV-1",
      Reference: "DH-1",
      Date: "2026-11-27",
      DueDate: "2026-11-27",
      CurrencyCode: "GBP",
      LineAmountTypes: "Exclusive",
      SubTotal: 120,
      TotalTax: 24,
      Total: 144,
    });
    expect(p.LineItems).toEqual([
      {
        Description: "Race bibs",
        Quantity: 100,
        UnitAmount: 1.2,
        DiscountRate: 12,
        AccountCode: "200",
        TaxType: "OUTPUT2",
        TaxAmount: 24,
        LineAmount: 120,
      },
    ]);
  });

  it("falls back to the email as contact name", () => {
    expect(buildXeroInvoicePayload({ ...BASE, customerName: "" }).Contact.Name).toBe("alex@example.com");
  });
});

describe("invoicesToXeroCsv", () => {
  it("emits only the header for no invoices", () => {
    const csv = invoicesToXeroCsv([]);
    expect(csv.split("\n")).toHaveLength(1);
    expect(csv.startsWith("*ContactName,EmailAddress,*InvoiceNumber")).toBe(true);
  });

  it("emits one row per line item with 2dp money", () => {
    const csv = invoicesToXeroCsv([
      buildXeroInvoicePayload(BASE),
      buildXeroInvoicePayload({ ...BASE, invoiceNumber: "INV-2" }),
    ]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(
      '"Alex Morgan","alex@example.com","INV-1","DH-1",2026-11-27,2026-11-27,"Race bibs",100,1.20,12.00,200,OUTPUT2,24.00,GBP',
    );
  });

  it("quotes fields containing commas so columns stay aligned", () => {
    const csv = invoicesToXeroCsv([buildXeroInvoicePayload({ ...BASE, customerName: "Morgan, Alex" })]);
    expect(csv.split("\n")[1].startsWith('"Morgan, Alex",')).toBe(true);
  });

  it("escapes embedded quotes RFC-4180 style (doubled, not backslashed)", () => {
    const csv = invoicesToXeroCsv([
      buildXeroInvoicePayload({ ...BASE, customerName: 'Tom "TJ" Smith', itemDescription: 'A5 "Elite" bibs' }),
    ]);
    const row = csv.split("\n")[1];
    expect(row.startsWith('"Tom ""TJ"" Smith",')).toBe(true);
    expect(row).toContain('"A5 ""Elite"" bibs"');
    expect(row).not.toContain("\\");
  });
});
